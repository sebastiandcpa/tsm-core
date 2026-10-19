"""Simple OT commands. Caller owns commit; OT lock serializes all changes."""
import hashlib
import json
from datetime import date
from decimal import Decimal, InvalidOperation

from sqlalchemy import select
from db_config import db
from models.catalogo_ot import CatalogoOT, CatalogoOTV5
from models.produccion import PersonalProduccion, BitacoraOT
from models.simple_production import SimpleProduction, SimpleDeliverable, SimpleProductionEvent
from utils.plant_time import plant_day
from utils.schema_capabilities import get_schema_capabilities


class SimpleProductionError(ValueError):
    def __init__(self, message, code='INVALID_SIMPLE_PRODUCTION', status=422):
        super().__init__(message)
        self.code, self.status = code, status


def available():
    return getattr(get_schema_capabilities(), 'supports_simple_production', False)


def is_simple(order_id):
    return available() and db.session.get(SimpleProduction, order_id) is not None


def text(value, label, maximum=500, required=True):
    if not isinstance(value, str) or len(value.strip()) > maximum or (required and not value.strip()):
        raise SimpleProductionError(f'Revisa {label}.')
    return value.strip()


def quantity(value, *, positive=False):
    try:
        if isinstance(value, bool):
            raise ValueError()
        result = Decimal(str(value))
        if not result.is_finite() or result < 0 or result > 999999999 or result.as_tuple().exponent < -3 or (positive and result == 0):
            raise ValueError()
        return result
    except (InvalidOperation, ValueError, TypeError):
        raise SimpleProductionError('La cantidad debe ser válida, con hasta tres decimales y dentro del rango permitido.') from None


def real_date(value, label):
    if value in (None, ''):
        return None
    try:
        result = date.fromisoformat(value)
        if result > plant_day():
            raise ValueError()
        return result
    except (ValueError, TypeError):
        raise SimpleProductionError(f'{label}: usa una fecha real válida, hasta hoy.') from None


def _line_values(data):
    if not isinstance(data, dict):
        raise SimpleProductionError('Revisa los datos del entregable.')
    return dict(description=text(data.get('description'), 'la descripción'), unit=text(data.get('unit'), 'la unidad', 30), planned=quantity(data.get('planned'), positive=True))


def create_for_order(order, initial, actor):
    if not available():
        raise SimpleProductionError('Actualiza la base de datos para habilitar el seguimiento simple.', 'SCHEMA_REQUIRED', 409)
    values = _line_values(initial)
    db.session.add(SimpleProduction(ot_id=order.item))
    db.session.flush()
    db.session.add(SimpleDeliverable(ot_id=order.item, **values))
    order.estado = 'No Empezado'
    db.session.add(BitacoraOT(ot_id=order.item, usuario_id=getattr(actor, 'id', None), usuario_nombre=getattr(actor, 'nombre', 'Sistema'), tipo='audit', mensaje='Creó la OT con seguimiento simple.'))
    db.session.flush()


def summary_map(order_ids):
    """Two scoped queries for lists; never mix different units or physical kg."""
    if not order_ids or not available():
        return {}
    headers = db.session.execute(select(SimpleProduction).where(SimpleProduction.ot_id.in_(order_ids))).scalars().all()
    result = {h.ot_id: {'total': 0, 'done': 0, 'started_on': h.started_on.isoformat() if h.started_on else None, 'finished_on': h.finished_on.isoformat() if h.finished_on else None} for h in headers}
    if result:
        for row in db.session.execute(select(SimpleDeliverable).where(SimpleDeliverable.ot_id.in_(result), SimpleDeliverable.retired.is_(False))).scalars():
            result[row.ot_id]['total'] += 1
            result[row.ot_id]['done'] += int(row.completed == row.planned)
    return result


def summary(order_id):
    header = db.session.get(SimpleProduction, order_id) if available() else None
    if header is None:
        return None
    order = db.session.get(CatalogoOT, order_id)
    if order is None or order.archivado:
        raise SimpleProductionError('La OT no está disponible.', 'ORDER_NOT_FOUND', 404)
    lifecycle = db.session.get(CatalogoOTV5, order_id)
    locked = lifecycle is not None and lifecycle.estado_operacional in {'COMPLETADA', 'CERRADA', 'CANCELADA'}
    rows = SimpleDeliverable.query.filter_by(ot_id=order_id, retired=False).order_by(SimpleDeliverable.id).all()
    person = db.session.get(PersonalProduccion, header.responsible_id) if header.responsible_id else None
    reason = None
    if not rows or any(row.completed != row.planned for row in rows):
        reason = 'Completa las cantidades de todos los entregables antes de terminar fabricación.'
    elif not header.responsible_id or not header.started_on:
        reason = 'Registra el responsable y el inicio real del trabajo antes de terminar fabricación.'
    return {
        'mode': 'SIMPLE', 'version': int(order.version or 1), 'locked': locked,
        'status': 'Terminado' if lifecycle and lifecycle.estado_operacional in {'COMPLETADA', 'CERRADA'} else 'Cancelado' if locked else 'En trabajo' if header.started_on else 'Pendiente',
        'responsible_id': header.responsible_id, 'responsible_name': person.nombre if person else None,
        'started_on': header.started_on.isoformat() if header.started_on else None,
        'finished_on': header.finished_on.isoformat() if header.finished_on else None,
        'items': [{'id': row.id, 'description': row.description, 'unit': row.unit, 'planned': str(row.planned), 'completed': str(row.completed)} for row in rows],
        'total': len(rows), 'done': sum(row.completed == row.planned for row in rows),
        'ready_to_complete': not locked and reason is None, 'blocking_reason': reason,
    }


def execute(order_id, command, data, actor):
    if not actor.has_permission('production.edit'):
        raise SimpleProductionError('No tienes permiso para registrar producción.', 'PERMISSION_DENIED', 403)
    if not available():
        raise SimpleProductionError('Actualiza la base de datos para habilitar el seguimiento simple.', 'SCHEMA_REQUIRED', 409)
    if command not in {'add-item', 'update-item', 'remove-item', 'record', 'details', 'note'} or not isinstance(data, dict):
        raise SimpleProductionError('La operación no es válida.')
    order = db.session.get(CatalogoOT, order_id, with_for_update=True, populate_existing=True)
    header = db.session.get(SimpleProduction, order_id, populate_existing=True)
    if order is None or order.archivado or header is None:
        raise SimpleProductionError('La OT simple no está disponible.', 'ORDER_NOT_FOUND', 404)
    key = text(data.get('idempotency_key'), 'la clave de reintento', 120)
    fingerprint = hashlib.sha256(json.dumps({'command': command, 'actor': actor.id, 'data': {k: v for k, v in data.items() if k not in {'expected_version', 'idempotency_key'}}}, sort_keys=True, ensure_ascii=True).encode()).hexdigest()
    existing = SimpleProductionEvent.query.filter_by(ot_id=order_id, retry_key=key).first()
    if existing:
        if existing.fingerprint != fingerprint:
            raise SimpleProductionError('El reintento no coincide con el registro original.', 'RETRY_CONFLICT', 409)
        return summary(order_id)
    from services.production_lifecycle import assert_production_writable
    assert_production_writable(order_id)
    if type(data.get('expected_version')) is not int or data['expected_version'] != int(order.version or 1):
        raise SimpleProductionError('Otra persona modificó esta OT. Recarga antes de guardar.', 'VERSION_CONFLICT', 409)
    before = summary(order_id)
    reason = text(data.get('reason', ''), 'el motivo', 2000, False)
    if command == 'note':
        if not reason:
            raise SimpleProductionError('Escribe la observación del trabajo.')
    elif command == 'details':
        person_id = data.get('responsible_id')
        if person_id != header.responsible_id:
            if not actor.has_permission('production.personnel.assign'):
                raise SimpleProductionError('No tienes permiso para asignar al responsable.', 'PERMISSION_DENIED', 403)
            person = db.session.get(PersonalProduccion, person_id) if type(person_id) is int else None
            if person is None or not person.activo:
                raise SimpleProductionError('Selecciona una persona activa como responsable.')
        start, end = real_date(data.get('started_on'), 'Inicio real'), real_date(data.get('finished_on'), 'Término real')
        if end and (not start or end < start):
            raise SimpleProductionError('El término real requiere un inicio igual o anterior.')
        if not start and any(Decimal(row['completed']) > 0 for row in before['items']):
            raise SimpleProductionError('El trabajo registrado requiere una fecha de inicio real.')
        if end and (not before['total'] or before['done'] != before['total']):
            raise SimpleProductionError('Completa las cantidades antes de declarar el término real.')
        if ((header.started_on and start != header.started_on) or (header.finished_on and end != header.finished_on)) and not reason:
            raise SimpleProductionError('Indica el motivo para corregir fechas reales.')
        header.responsible_id, header.started_on, header.finished_on = person_id, start, end
        order.estado = 'En Proceso' if start else 'No Empezado'
    elif command == 'add-item':
        if header.finished_on:
            raise SimpleProductionError('Corrige el término declarado antes de ampliar el trabajo.')
        if before['total'] >= 100:
            raise SimpleProductionError('Una OT simple admite hasta 100 entregables.')
        db.session.add(SimpleDeliverable(ot_id=order_id, **_line_values(data)))
    else:
        row = db.session.get(SimpleDeliverable, data.get('item_id')) if type(data.get('item_id')) is int else None
        if row is None or row.ot_id != order_id or row.retired:
            raise SimpleProductionError('El entregable no pertenece a esta OT.', 'ITEM_NOT_FOUND', 404)
        if command == 'remove-item':
            if row.completed > 0 or not reason or header.finished_on:
                raise SimpleProductionError('Solo puedes retirar entregables sin producción, indicando el motivo y sin término declarado.')
            row.retired = True
        elif command == 'update-item':
            values = _line_values(data)
            if values['planned'] < row.completed or not reason or header.finished_on:
                raise SimpleProductionError('Indica el motivo y conserva la cantidad ya fabricada; corrige primero el término declarado si existe.')
            for field, value in values.items():
                setattr(row, field, value)
        else:
            completed = quantity(data.get('completed'))
            if not header.started_on or not header.responsible_id:
                raise SimpleProductionError('Registra el responsable y el inicio real antes de registrar cantidades.')
            if completed > row.planned:
                raise SimpleProductionError('La cantidad terminada supera lo previsto.')
            if completed < row.completed and (not reason or header.finished_on):
                raise SimpleProductionError('Para reducir cantidades indica el motivo y corrige primero el término declarado si existe.')
            row.completed = completed
    order.incrementar_version()
    db.session.flush()
    after = summary(order_id)
    db.session.add(SimpleProductionEvent(ot_id=order_id, command=command, retry_key=key, fingerprint=fingerprint,
        actor_id=actor.id, actor_name=actor.nombre or actor.username, payload={'before': before, 'after': after, 'reason': reason}))
    db.session.add(BitacoraOT(ot_id=order_id, usuario_id=actor.id, usuario_nombre=actor.nombre, tipo='audit', mensaje=f'Producción simple: {command}. {reason}'.strip()))
    db.session.flush()
    return after
