"""Declared manufacturing dates and OT evidence; never creates hours or progress."""
from datetime import date, timedelta
from sqlalchemy import func
from sqlalchemy.orm import selectinload
from db_config import db
from models.produccion import RegistroTareoProduccion, PersonalProduccion, ComponenteOT
from services.production_execution_service import ProductionExecutionService as Execution, ProductionExecutionError
from utils.plant_time import plant_day
from utils.schema_capabilities import get_schema_capabilities


def calendar_date(value, label, optional=False):
    if optional and value in (None, ''):
        return None
    try:
        parsed = date.fromisoformat(value)
        if parsed.isoformat() != value:
            raise ValueError()
        return parsed
    except (ValueError, TypeError):
        raise ProductionExecutionError(f'{label} debe ser una fecha AAAA-MM-DD.')


def declare_dates(progress_id, start, end, key, actor_name, *, user_id=None, reason=''):
    start = calendar_date(start, 'El inicio real')
    end = calendar_date(end, 'El término real', optional=True)
    if start > plant_day() or (end and end > plant_day()):
        raise ProductionExecutionError('Las fechas reales no pueden estar en el futuro.')
    if end and end < start:
        raise ProductionExecutionError('El término real no puede preceder al inicio.')
    progress = Execution._progress(progress_id, lock=True)
    Execution._assert_operable(progress)
    after = {'real_start': start.isoformat(), 'real_end': end.isoformat() if end else None}
    existing = Execution._existing_event(key)
    if existing:
        payload = existing.payload_json or {}
        if (existing.avance_id != progress_id or payload.get('entry_mode') != 'MANUFACTURING_DATES'
                or payload.get('after') != after or (existing.motivo or '') != reason):
            raise ProductionExecutionError('La clave de reintento pertenece a otro registro.')
        return existing
    if end and progress.cantidad_completada < db.session.get(ComponenteOT, progress.componente_id).cantidad:
        raise ProductionExecutionError('Registra el término cuando la cantidad del proceso esté completa.')
    before = {'real_start': progress.fecha_inicio.isoformat() if progress.fecha_inicio else None,
              'real_end': progress.fecha_fin.isoformat() if progress.fecha_fin else None}
    progress.fecha_inicio, progress.fecha_fin = start, end
    progress.origen_fecha = 'DECLARADA'
    return Execution._create_event(progress, 'PRODUCTION_ADJUSTED', key, actor_name,
        user_id=user_id, reason=reason, payload={'entry_mode': 'MANUFACTURING_DATES',
            'before': before, 'after': after, 'hours_created': 0, 'quantity_changed': False})


def personnel_evidence(progress, packing, since, until, *, include_hours=False, include_photos=False):
    since = calendar_date(since, 'Desde')
    until = calendar_date(until, 'Hasta')
    if until < since or (until - since).days > 366:
        raise ProductionExecutionError('Elige un periodo ordenado de hasta 367 días.')
    # The official tareo is the sole hour source; interval shares are not added.
    rows = db.session.query(PersonalProduccion.id, PersonalProduccion.nombre,
        func.sum(RegistroTareoProduccion.horas_trabajadas),
        func.min(RegistroTareoProduccion.fecha_trabajo), func.max(RegistroTareoProduccion.fecha_trabajo)
    ).join(RegistroTareoProduccion, RegistroTareoProduccion.personal_id == PersonalProduccion.id
    ).filter(PersonalProduccion.activo.is_(True), RegistroTareoProduccion.activo.is_(True),
        RegistroTareoProduccion.ot_id == packing.ot_id,
        RegistroTareoProduccion.proceso_id == progress.proceso_id,
        RegistroTareoProduccion.fecha_trabajo.between(since, until)
    ).group_by(PersonalProduccion.id, PersonalProduccion.nombre
    ).order_by(PersonalProduccion.nombre, PersonalProduccion.id).limit(201).all()
    people = {row[0]: {'id': row[0], 'name': row[1], 'hours_in_order': str(row[2]) if include_hours else None,
        'first_day': row[3].isoformat(), 'last_day': row[4].isoformat(), 'photos': [],
        'outside_manufacturing_dates': bool(progress.fecha_inicio and row[3] < progress.fecha_inicio
            or progress.fecha_fin and row[4] > progress.fecha_fin)} for row in rows[:200]}
    photos_truncated = False
    if include_photos and people and get_schema_capabilities().supports_photo_batches:
        from models.photo_inbox import PhotoInbox, PhotoInboxPerson
        from utils.plant_time import PLANT_UTC_OFFSET
        from datetime import datetime, time
        start_utc = datetime.combine(since, time.min) - PLANT_UTC_OFFSET
        end_utc = datetime.combine(until + timedelta(days=1), time.min) - PLANT_UTC_OFFSET
        photos = PhotoInbox.query.options(selectinload(PhotoInbox.participantes)).filter(
            PhotoInbox.ot_id == packing.ot_id, PhotoInbox.proceso_id == progress.proceso_id,
            PhotoInbox.almacenada.is_(True), PhotoInbox.estado.in_(['LISTA', 'PUBLICADA']),
            PhotoInbox.revisar_pendiente.is_(False),
            PhotoInbox.captura >= start_utc, PhotoInbox.captura < end_utc,
            PhotoInbox.participantes.any(PhotoInboxPerson.personal_id.in_(list(people)))
        ).order_by(PhotoInbox.captura, PhotoInbox.id).limit(501).all()
        photos_truncated = len(photos) > 500
        from services.production_labor_scope import common_photo_structures
        from models.alcance_ot import PLCoberturaEstructura
        coverage = {row.estructura_id for row in PLCoberturaEstructura.query.filter_by(pl_id=packing.id)} if get_schema_capabilities().supports_structure_batches else set()
        for photo in photos[:500]:
            lot_ids = {row.get('packing_list_id') for row in (photo.tramos or [])}
            if len(lot_ids) == 1 and None not in lot_ids and packing.id not in lot_ids:
                continue
            structures = common_photo_structures(photo.tramos or [])
            if structures and not coverage.intersection(row['id'] for row in structures):
                continue
            for participant in photo.participantes:
                person = people.get(participant.personal_id)
                if person:
                    if len(person['photos']) < 12:
                        person['photos'].append({'id': photo.id, 'name': photo.nombre,
                            'packing_list_id': packing.id if lot_ids == {packing.id} else None,
                            'capture': (photo.captura + PLANT_UTC_OFFSET).isoformat(),
                            'thumbnail_url': f'/api/v1/production/progress/{progress.id}/personnel-evidence/photos/{photo.id}'})
                    else:
                        photos_truncated = True
    return {'order_id': packing.ot_id, 'packing_list_id': packing.id,
        'progress_id': progress.id, 'since': since.isoformat(), 'until': until.isoformat(),
        'people': list(people.values()), 'truncated': len(rows) > 200 or photos_truncated,
        'scope': 'ORDER_PROCESS', 'hours_allocated_to_packing_list': False}
