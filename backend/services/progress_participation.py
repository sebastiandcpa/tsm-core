"""Participación del personal por código del packing list.

Registra quién trabajó en un código un día y en cuántas piezas. Varias
personas pueden participar en el mismo código y cada una declara su cantidad
(hasta las piezas del código). No crea tareo, horas, sesiones ni avance.

Corregir no sobrescribe: el registro anterior queda anulado (con fecha y
autor) y se crea uno nuevo. El personal inactivo conserva lo ya registrado,
pero no puede agregarse de nuevo.
"""
from db_config import db
from models.packing_progress import ProgressParticipation
from models.produccion import ComponenteOT, PersonalProduccion, utc_now
from services import packing_progress_service as progress
from utils.plant_time import plant_day
from utils.schema_capabilities import get_schema_capabilities

MAX_PEOPLE = 40


def available():
    return bool(getattr(get_schema_capabilities(), 'supports_progress_participation', False))


def _require_schema():
    if not available():
        raise progress.ProgressError('La base todavía no admite registrar el personal por código.', 409)


def _day(raw):
    return progress.parse_date(raw) if raw not in (None, '') else plant_day()


def _active(pl_id, day, component_id=None):
    query = ProgressParticipation.query.filter_by(pl_id=pl_id, work_date=day, voided_at=None)
    if component_id is not None:
        query = query.filter_by(componente_id=component_id)
    return query.order_by(ProgressParticipation.id).all()


def _view(records):
    people = {person.id: person for person in PersonalProduccion.query.filter(
        PersonalProduccion.id.in_({record.personal_id for record in records}))} if records else {}
    rows = {}
    for record in records:
        person = people.get(record.personal_id)
        rows.setdefault(str(record.componente_id), []).append(dict(
            personnel_id=record.personal_id, name=person.nombre if person else 'Personal no disponible',
            active=bool(person and person.activo), quantity=record.quantity))
    return rows


def read(order_id, pl_id, raw_date=None):
    _require_schema()
    progress.context(order_id, pl_id)
    day = _day(raw_date)
    return dict(date=day.isoformat(), rows=_view(_active(pl_id, day)))


def replace(order_id, pl_id, payload, actor):
    """Deja para un código y un día exactamente las personas y cantidades indicadas."""
    _require_schema()
    if not isinstance(payload, dict):
        raise progress.ProgressError('Solicitud inválida.')
    order, packing = progress.context(order_id, pl_id, lock=True)
    if order.archivado or packing.archivado:
        raise progress.ProgressError('La OT o el packing list está archivado.', 409)
    day = _day(payload.get('date'))
    try:
        component_id = int(str(payload.get('row_id')))
    except (TypeError, ValueError):
        raise progress.ProgressError('Selecciona un código válido.') from None
    component = db.session.get(ComponenteOT, component_id)
    if component is None or component.pl_id != packing.id:
        raise progress.ProgressError('El código no pertenece a este packing list.', 404)
    people = payload.get('people')
    if not isinstance(people, list) or len(people) > MAX_PEOPLE:
        raise progress.ProgressError(f'Indica hasta {MAX_PEOPLE} personas.')

    wanted = {}
    for item in people:
        if not isinstance(item, dict) or type(item.get('personnel_id')) is not int or type(item.get('quantity')) is not int:
            raise progress.ProgressError('Cada persona necesita su cantidad en piezas.')
        if item['personnel_id'] in wanted:
            raise progress.ProgressError('Una persona aparece dos veces en el mismo código.')
        if not 1 <= item['quantity'] <= (component.cantidad or 0):
            raise progress.ProgressError(f'{component.marca}: la cantidad de cada persona va de 1 a {component.cantidad or 0} piezas.')
        wanted[item['personnel_id']] = item['quantity']

    current = {record.personal_id: record for record in _active(packing.id, day, component.id)}
    known = {person.id: person for person in PersonalProduccion.query.filter(
        PersonalProduccion.id.in_(set(wanted)))} if wanted else {}
    for personnel_id in wanted:
        person = known.get(personnel_id)
        if person is None:
            raise progress.ProgressError('Una de las personas no existe en Personal de producción.', 404)
        if not person.activo and personnel_id not in current:
            raise progress.ProgressError(f'{person.nombre} está inactivo y no puede agregarse.', 409)

    now = utc_now()
    for personnel_id, record in current.items():
        if wanted.get(personnel_id) != record.quantity:
            record.voided_at, record.voided_by = now, actor.id
    db.session.flush()
    for personnel_id, quantity in wanted.items():
        if personnel_id in current and current[personnel_id].quantity == quantity:
            continue
        db.session.add(ProgressParticipation(
            pl_id=packing.id, componente_id=component.id, personal_id=personnel_id, work_date=day,
            quantity=quantity, registered_at=now, registered_by=actor.id))
    db.session.flush()
    return dict(date=day.isoformat(), row_id=str(component.id),
                people=_view(_active(packing.id, day, component.id)).get(str(component.id), []))
