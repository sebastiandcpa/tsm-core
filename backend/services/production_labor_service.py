"""Validated production labor domain; deliberately independent of execution sessions."""

from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from db_config import db
from models.catalogo_ot import CatalogoOT
from services.production_lifecycle import is_closed_state, lifecycle_state
from models.produccion import (
    AvanceElementoProceso, ComponenteOT, PackingList, PersonalProduccion,
    PuestoProduccion, RegistroTareoProduccion, utc_now,
)


MONEY = Decimal('0.01')
HOURS = Decimal('0.001')
HOURLY = Decimal('0.0001')


class ProductionLaborError(ValueError):
    pass


def decimal_input(value, field, *, positive=False, scale=HOURS):
    if isinstance(value, bool) or value is None:
        raise ProductionLaborError(f'{field} es obligatorio y debe ser decimal.')
    try:
        result = Decimal(str(value)).quantize(scale, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError):
        raise ProductionLaborError(f'{field} debe ser un decimal válido.') from None
    if not result.is_finite() or (positive and result <= 0):
        raise ProductionLaborError(f'{field} debe ser mayor que cero.')
    return result


def work_date_input(value, field='fecha_trabajo'):
    if not isinstance(value, str):
        raise ProductionLaborError(f'{field} debe tener formato YYYY-MM-DD.')
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise ProductionLaborError(f'{field} debe tener formato YYYY-MM-DD.') from None


def integer_input(value, field):
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise ProductionLaborError(f'{field} debe ser un entero positivo.')
    return value


class ProductionLaborService:
    @staticmethod
    def _context(progress_id, *, writable=False):
        progress = db.session.get(AvanceElementoProceso, progress_id)
        if progress is None:
            raise ProductionLaborError('El contexto componente-proceso no existe.')
        component = db.session.get(ComponenteOT, progress.componente_id)
        packing = db.session.get(PackingList, component.pl_id) if component else None
        order = db.session.get(
            CatalogoOT, packing.ot_id if packing else None,
            with_for_update=writable,
        )
        if component is None or packing is None or order is None or order.archivado or packing.archivado:
            raise ProductionLaborError('La OT o el contexto productivo no está disponible.')
        if not progress.aplica or str(component.categoria or 'FABRICACION').upper() != 'FABRICACION':
            raise ProductionLaborError('El tareo requiere un proceso de fabricación aplicable.')
        if writable and is_closed_state(lifecycle_state(order.item)):
            raise ProductionLaborError('La OT no admite modificaciones de tareo en su estado actual.')
        return progress, component, packing, order

    @staticmethod
    def _person(personnel_id, *, active_required=True):
        person = db.session.get(PersonalProduccion, personnel_id)
        if person is None:
            raise ProductionLaborError('El personal de producción no existe.')
        if active_required and not person.activo:
            raise ProductionLaborError('El personal de producción está inactivo.')
        return person

    @staticmethod
    def _position(person, position_id):
        position = db.session.get(PuestoProduccion, position_id)
        if position is None or not position.activo:
            raise ProductionLaborError('El puesto ejecutado no está disponible.')
        enabled_ids = {person.puesto_principal_id}
        enabled_ids.update(position.id for position in person.puestos_secundarios)
        if position.id not in enabled_ids:
            raise ProductionLaborError('El puesto ejecutado no está habilitado para este personal.')
        return position

    @staticmethod
    def _snapshots(person, worked_hours):
        jornal = decimal_input(person.jornal_actual, 'jornal actual', positive=True, scale=MONEY)
        base_hours = decimal_input(person.horas_base_jornal, 'horas base del jornal', positive=True)
        hourly_cost = (jornal / base_hours).quantize(HOURLY, rounding=ROUND_HALF_UP)
        labor_cost = (hourly_cost * worked_hours).quantize(MONEY, rounding=ROUND_HALF_UP)
        return jornal, base_hours, hourly_cost, labor_cost

    @classmethod
    def create(cls, values, *, actor_id):
        progress_id = integer_input(values.get('avance_id'), 'avance_id')
        personnel_id = integer_input(values.get('personal_id'), 'personal_id')
        position_id = integer_input(values.get('puesto_ejecutado_id'), 'puesto_ejecutado_id')
        work_date = work_date_input(values.get('fecha_trabajo'))
        worked_hours = decimal_input(values.get('horas_trabajadas'), 'horas_trabajadas', positive=True)
        note = cls._note(values.get('nota'))
        cls._context(progress_id, writable=True)
        person = cls._person(personnel_id)
        cls._position(person, position_id)
        jornal, base_hours, hourly_cost, labor_cost = cls._snapshots(person, worked_hours)
        record = RegistroTareoProduccion(
            avance_id=progress_id, personal_id=personnel_id,
            puesto_ejecutado_id=position_id, fecha_trabajo=work_date,
            horas_trabajadas=worked_hours, nota=note,
            origen='MANUAL_VALIDADO', jornal_snapshot=jornal,
            horas_base_snapshot=base_hours, costo_hora_snapshot=hourly_cost,
            costo_mano_obra_snapshot=labor_cost, creado_por_id=actor_id,
            modificado_por_id=actor_id,
        )
        db.session.add(record)
        return record

    @classmethod
    def update(cls, record_id, values, *, actor_id):
        record = db.session.get(RegistroTareoProduccion, record_id)
        if record is None or not record.activo:
            raise ProductionLaborError('El registro de tareo no está disponible.')
        new_progress_id = values.get('avance_id', record.avance_id)
        new_person_id = values.get('personal_id', record.personal_id)
        new_position_id = values.get('puesto_ejecutado_id', record.puesto_ejecutado_id)
        cls._context(integer_input(new_progress_id, 'avance_id'), writable=True)
        person = cls._person(integer_input(new_person_id, 'personal_id'))
        cls._position(person, integer_input(new_position_id, 'puesto_ejecutado_id'))
        worked_hours = (
            decimal_input(values['horas_trabajadas'], 'horas_trabajadas', positive=True)
            if 'horas_trabajadas' in values else Decimal(record.horas_trabajadas)
        )
        personnel_changed = new_person_id != record.personal_id
        record.avance_id = new_progress_id
        record.personal_id = new_person_id
        record.puesto_ejecutado_id = new_position_id
        record.horas_trabajadas = worked_hours
        if 'fecha_trabajo' in values:
            record.fecha_trabajo = work_date_input(values['fecha_trabajo'])
        if 'nota' in values:
            record.nota = cls._note(values['nota'])
        # Correcting the person is a material correction, so it snapshots that
        # person's current valid configuration. Ordinary later pay changes do not.
        if personnel_changed:
            jornal, base_hours, hourly_cost, labor_cost = cls._snapshots(person, worked_hours)
            record.jornal_snapshot = jornal
            record.horas_base_snapshot = base_hours
            record.costo_hora_snapshot = hourly_cost
            record.costo_mano_obra_snapshot = labor_cost
        else:
            record.costo_mano_obra_snapshot = (
                Decimal(record.costo_hora_snapshot) * worked_hours
            ).quantize(MONEY, rounding=ROUND_HALF_UP)
        record.modificado_por_id = actor_id
        record.fecha_actualizacion = utc_now()
        return record

    @staticmethod
    def _note(value):
        if value is None:
            return None
        if not isinstance(value, str) or len(value.strip()) > 2000:
            raise ProductionLaborError('nota es inválida (máximo 2000 caracteres).')
        return value.strip() or None

    @classmethod
    def void(cls, record_id, *, actor_id):
        record = db.session.get(RegistroTareoProduccion, record_id)
        if record is None or not record.activo:
            raise ProductionLaborError('El registro de tareo no está disponible.')
        cls._context(record.avance_id, writable=True)
        record.activo = False
        record.anulado_por_id = actor_id
        record.modificado_por_id = actor_id
        record.fecha_anulacion = utc_now()
        return record


def labor_metrics(*, progress_id=None, order_id=None):
    """Return distinct effective dates, worker-days, and validated man-hours."""
    query = RegistroTareoProduccion.query.filter_by(activo=True)
    if progress_id is not None:
        query = query.filter(RegistroTareoProduccion.avance_id == progress_id)
    if order_id is not None:
        query = (query.join(AvanceElementoProceso, RegistroTareoProduccion.avance_id == AvanceElementoProceso.id)
                 .join(ComponenteOT, AvanceElementoProceso.componente_id == ComponenteOT.id)
                 .join(PackingList, ComponenteOT.pl_id == PackingList.id)
                 .filter(PackingList.ot_id == order_id))
    records = query.all()
    dates = {record.fecha_trabajo for record in records}
    worker_dates = {(record.personal_id, record.fecha_trabajo) for record in records}
    man_hours = sum((Decimal(record.horas_trabajadas) for record in records), Decimal('0'))
    return {
        'effective_days': len(dates),
        'worker_days': len(worker_dates),
        'man_hours': man_hours.quantize(HOURS, rounding=ROUND_HALF_UP),
    }
