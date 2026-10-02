"""Continuous declarations whose shares explain, never duplicate, tareo."""
from datetime import datetime, time, timedelta
from decimal import Decimal, ROUND_HALF_UP
import re

from db_config import db
from models.produccion import RegistroTareoProduccion, utc_now
from models.production_labor_intervals import ProductionLaborAllocation, ProductionLaborInterval, ProductionLaborIntervalChange, ProductionLaborLot, interval_lot
from services.labor_operations import begin_operation, finish_operation, require_intervals
from services.production_labor_service import (
    HOURS, MONEY, ProductionLaborError, ProductionLaborService as Labor, decimal_input,
    hour_type_input, integer_input, split_day_hours, work_date_input,
)
from utils.plant_time import PLANT_UTC_OFFSET


def interval_times(values):
    day = work_date_input(values.get('fecha_trabajo'))
    clocks = []
    for field in ('hora_inicio', 'hora_fin'):
        raw = values.get(field)
        if not isinstance(raw, str) or not re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d', raw):
            raise ProductionLaborError('Completa desde y hasta con una hora válida (HH:MM).')
        clocks.append(time.fromisoformat(raw))
    overnight = values.get('fin_dia_siguiente', False)
    if not isinstance(overnight, bool):
        raise ProductionLaborError('Indica si el tramo termina al día siguiente.')
    start = datetime.combine(day, clocks[0]) - PLANT_UTC_OFFSET
    end = datetime.combine(day + timedelta(days=int(overnight)), clocks[1]) - PLANT_UTC_OFFSET
    if end <= start or end - start > timedelta(hours=16):
        raise ProductionLaborError('El tramo debe durar más de cero y como máximo 16 horas. Revisa desde, hasta y el día de término.')
    hours = (Decimal(int((end - start).total_seconds())) / Decimal(3600)).quantize(HOURS, rounding=ROUND_HALF_UP)
    if values.get('horas_trabajadas') is not None and decimal_input(values['horas_trabajadas'], 'horas_trabajadas', positive=True) != hours:
        raise ProductionLaborError('Las horas deben coincidir con desde y hasta. Separa los descansos en tramos diferentes.')
    return day, start, end, hours


def _apply(interval, values, *, actor_id, previous_rates=None):
    if values.get('avance_id') is not None:
        raise ProductionLaborError('El tramo identifica OT y proceso; no admite un avance de elemento.')
    day, start, end, hours = interval_times(values)
    overlapping = ProductionLaborInterval.query.filter(
        ProductionLaborInterval.personal_id == interval.personal_id,
        ProductionLaborInterval.activo.is_(True),
        ProductionLaborInterval.inicio < end, ProductionLaborInterval.fin > start,
    )
    if interval.id is not None:
        overlapping = overlapping.filter(ProductionLaborInterval.id != interval.id)
    if overlapping.first() is not None:
        raise ProductionLaborError('Ese trabajador ya tiene un tramo en ese horario. Corrige el existente o elige otro intervalo.', code='INTERVAL_OVERLAP')
    _, order_id, process_id, centre = Labor._destination(values)
    previous_lot = interval_lot(interval.id)
    lot_id = values.get('packing_list_id', previous_lot.id if previous_lot else None)
    if lot_id not in (None, ''):
        from utils.schema_capabilities import get_schema_capabilities
        from models.produccion import PackingList
        if not get_schema_capabilities().supports_labor_lots:
            raise ProductionLaborError('Vincular horas a un lote requiere la revisión 20261001_0081.', code='SCHEMA_REQUIRED')
        lot_id = integer_input(lot_id, 'packing_list_id')
        lot = db.session.get(PackingList, lot_id, with_for_update=True)
        if lot is None or lot.archivado or lot.ot_id != order_id:
            raise ProductionLaborError('Elige un lote activo de la misma OT del tramo.')
    if centre is not None and process_id is not None:
        raise ProductionLaborError('El centro de costo se registra sin proceso de fabricación.')
    from services.production_labor_scope import prepare_structure_context, save_structure_context
    structure_context = prepare_structure_context(values, interval, order_id, lot_id)
    requested = values.get('tipo_hora')
    split = [(hour_type_input(requested), hours)] if requested else split_day_hours(interval.personal_id, day, hours)
    existing_ids = {row.id for row in RegistroTareoProduccion.query.filter_by(
        personal_id=interval.personal_id, fecha_trabajo=day,
    ).all()} if previous_rates else set()
    records = Labor._register_day_hours({
        **values, 'personal_id': interval.personal_id, 'horas_trabajadas': format(hours, '.3f'),
    }, actor_id=actor_id, _interval=True)
    db.session.flush()
    # A same-day correction must not take today's changed pay merely because
    # releasing the sole share voided its old row. Existing destination rows
    # retain their own historical snapshot under the ordinary tareo policy.
    if previous_rates:
        for record in records:
            if record.id in existing_ids:
                continue
            rate = previous_rates.get(record.tipo_hora) or next(iter(previous_rates.values()))
            for field, amount in rate.items():
                setattr(record, field, amount)
            record.costo_mano_obra_snapshot = (
                (Decimal(record.costo_hora_snapshot) * Decimal(record.horas_trabajadas)).quantize(MONEY, rounding=ROUND_HALF_UP)
                if record.costo_hora_snapshot is not None else None
            )
    interval.fecha_trabajo, interval.inicio, interval.fin, interval.horas = day, start, end, hours
    interval.ot_id, interval.proceso_id, interval.centro_costo = order_id, process_id, centre
    interval.tipo_hora = hour_type_input(requested) if requested else None
    interval.nota = Labor._note(values.get('nota'))
    interval.modificado_por_id = actor_id
    db.session.add(interval)
    db.session.flush()
    save_structure_context(interval.id, structure_context)
    from utils.schema_capabilities import get_schema_capabilities
    if get_schema_capabilities().supports_labor_lots:
        link = db.session.get(ProductionLaborLot, interval.id)
        if lot_id not in (None, ''):
            if link is None:
                db.session.add(ProductionLaborLot(tramo_id=interval.id, packing_list_id=lot_id))
            else:
                link.packing_list_id = lot_id
        elif link is not None:
            db.session.delete(link)
    portions = dict(split)
    for record in records:
        interval.imputaciones.append(ProductionLaborAllocation(registro_id=record.id, horas=portions[record.tipo_hora], activo=True))
    db.session.flush()
    return records


def _release(interval, *, actor_id):
    for portion in interval.imputaciones:
        if not portion.activo:
            continue
        record = db.session.get(RegistroTareoProduccion, portion.registro_id)
        if record is None or not record.activo or Decimal(record.horas_trabajadas) < Decimal(portion.horas):
            raise ProductionLaborError('Las horas del tramo no coinciden con el tareo. Revisa el historial antes de corregir.', code='INTERVAL_ACCOUNTING_CONFLICT')
        remaining = Decimal(record.horas_trabajadas) - Decimal(portion.horas)
        portion.activo = False
        if remaining:
            Labor.update(record.id, {'horas_trabajadas': remaining}, actor_id=actor_id, _interval_change=True)
        else:
            Labor.void(record.id, actor_id=actor_id, _interval_change=True)
    db.session.flush()


def register_interval(values, *, actor_id):
    require_intervals()
    person_id = integer_input(values.get('personal_id'), 'personal_id')
    Labor._person(person_id, active_required=False, writable=True)
    operation, replay = begin_operation(values, 'interval-create', actor_id=actor_id, required=True)
    if replay is not None:
        return db.session.get(ProductionLaborInterval, replay['interval_id'])
    Labor._person(person_id)
    interval = ProductionLaborInterval(personal_id=person_id, creado_por_id=actor_id, version=1, activo=True)
    records = _apply(interval, values, actor_id=actor_id)
    db.session.add(ProductionLaborIntervalChange(tramo_id=interval.id, actor_id=actor_id, antes=None, despues=interval.to_dict()))
    finish_operation(operation, records, interval_id=interval.id)
    return interval


def change_interval(interval_id, values, *, actor_id, void=False):
    require_intervals()
    interval = db.session.get(ProductionLaborInterval, interval_id)
    if interval is None:
        raise ProductionLaborError('El tramo no existe.')
    Labor._person(interval.personal_id, active_required=False, writable=True)
    db.session.refresh(interval)
    operation, replay = begin_operation(values, f'interval-{interval_id}-' + ('void' if void else 'update'), actor_id=actor_id, required=True)
    if replay is not None:
        return interval
    if not void:
        Labor._person(interval.personal_id)
    if not interval.activo or integer_input(values.get('version'), 'version') != interval.version:
        raise ProductionLaborError('Otra persona cambió este tramo. Recarga el día antes de corregirlo.', code='INTERVAL_VERSION_CONFLICT')
    if 'personal_id' in values and values['personal_id'] != interval.personal_id:
        raise ProductionLaborError('La corrección conserva al trabajador. Quita el tramo y registra uno nuevo si corresponde a otra persona.')
    before = interval.to_dict()
    previous_rates = {}
    if not void and work_date_input(values.get('fecha_trabajo')) == interval.fecha_trabajo:
        for share in interval.imputaciones:
            if share.activo:
                record = db.session.get(RegistroTareoProduccion, share.registro_id)
                previous_rates[record.tipo_hora] = {field: getattr(record, field) for field in (
                    'jornal_snapshot', 'horas_base_snapshot', 'costo_hora_snapshot', 'factor_recargo',
                )}
    orders = {interval.ot_id} - {None}
    if not void and values.get('ot_id') is not None:
        orders.add(integer_input(values['ot_id'], 'ot_id'))
    for order_id in sorted(orders):
        Labor._order(order_id, writable=True)
    _release(interval, actor_id=actor_id)
    records = []
    if void:
        interval.activo = False
    else:
        records = _apply(interval, values, actor_id=actor_id, previous_rates=previous_rates)
    interval.version += 1
    interval.modificado_por_id, interval.fecha_actualizacion = actor_id, utc_now()
    db.session.flush()
    db.session.add(ProductionLaborIntervalChange(tramo_id=interval.id, actor_id=actor_id, antes=before, despues=interval.to_dict()))
    finish_operation(operation, records, interval_id=interval.id)
    return interval


def daily_intervals(work_date):
    from services.labor_operations import intervals_available
    if not intervals_available():
        return []
    return ProductionLaborInterval.query.filter_by(fecha_trabajo=work_date, activo=True).order_by(ProductionLaborInterval.inicio, ProductionLaborInterval.id).all()


def remove_unallocated(record_id, values, *, actor_id):
    """Remove only the displayed legacy balance, preserving interval shares."""
    require_intervals()
    record = db.session.get(RegistroTareoProduccion, record_id)
    if record is None:
        raise ProductionLaborError('El registro no existe.')
    person_id = record.personal_id
    Labor._person(person_id, active_required=False, writable=True)
    db.session.refresh(record)
    operation, replay = begin_operation(values, f'unallocated-{record_id}-void', actor_id=actor_id, required=True)
    if replay is not None:
        return record
    allocated = sum((Decimal(share.horas) for share in ProductionLaborAllocation.query.filter_by(
        registro_id=record_id, activo=True,
    ).all()), Decimal(0))
    expected = decimal_input(values.get('horas_totales'), 'horas_totales', positive=True)
    balance = decimal_input(values.get('horas_sin_tramo'), 'horas_sin_tramo', positive=True)
    if (not record.activo or record.personal_id != person_id
            or Decimal(record.horas_trabajadas) != expected or expected - allocated != balance):
        raise ProductionLaborError('Las horas cambiaron. Recarga el día antes de quitar el saldo.', code='INTERVAL_ACCOUNTING_CONFLICT')
    if allocated:
        Labor.update(record_id, {'horas_trabajadas': allocated}, actor_id=actor_id, _interval_change=True)
    else:
        Labor.void(record_id, actor_id=actor_id, _interval_change=True)
    finish_operation(operation, [record])
    return record
