"""Atomic batch identification and explicitly reviewed delivery authorizations."""
import uuid
from db_config import db
from models.photo_inbox import PhotoInbox, material_destination
from services.labor_operations import begin_operation
from services.photo_inbox import edit_photo, history, match, personnel_ids, reconcile_photo
from services.production_labor_service import ProductionLaborError, ProductionLaborService as Labor, integer_input
from utils.schema_capabilities import get_schema_capabilities
from models.photo_delivery import PhotoDelivery, movement_available
from models.photo_inbox import drive_source


def require_batches():
    if not get_schema_capabilities().supports_photo_batches:
        raise ProductionLaborError('La galería por día requiere la revisión 20260930_0079.', code='SCHEMA_REQUIRED')


def items_input(values):
    rows = values.get('fotos')
    if not isinstance(rows, list) or not 1 <= len(rows) <= 200 or not all(isinstance(row, dict) for row in rows):
        raise ProductionLaborError('Selecciona entre 1 y 200 fotografías.')
    ids = [integer_input(row.get('id'), 'foto_id') for row in rows]
    if len(set(ids)) != len(ids):
        raise ProductionLaborError('La selección repite fotografías.')
    return sorted(({**row, 'id': photo_id} for row, photo_id in zip(rows, ids)), key=lambda row: row['id'])


def batch_action(values, action, actor_id):
    require_batches()
    mode = values.get('tipo_envio', 'movimiento' if movement_available() else 'copia')
    if action == 'send' and mode not in ('movimiento', 'copia'):
        raise ProductionLaborError('El tipo de envío no es válido.')
    if action == 'send' and mode == 'movimiento' and not movement_available():
        raise ProductionLaborError('Los movimientos diarios requieren la revisión 20261006_0091.', code='SCHEMA_REQUIRED')
    rows = items_input(values)
    # Same lock order as tareo: workers, then photos, then orders.
    photos = [db.session.get(PhotoInbox, row['id']) for row in rows]
    if any(photo is None for photo in photos):
        raise ProductionLaborError('Una fotografía ya no está disponible.')
    new_people = (personnel_ids(values.get('personal_ids'))
                  if action == 'identify' and not (values.get('destino_manual') is True and values.get('personal_ids') == []) else [])
    people = sorted(set(new_people) | {link.personal_id for photo in photos for link in photo.participantes})
    for person in people:
        Labor._person(person, active_required=False, writable=True)
    operation, replay = begin_operation(values, f'photo-batch-{action}', actor_id=actor_id, required=True)
    if replay is not None:
        db.session.commit()
        return [reconcile_photo(photo_id, actor_id=actor_id) for photo_id in replay['photo_ids']]
    locked = []
    for row in rows:
        photo = db.session.get(PhotoInbox, row['id'], with_for_update=True, populate_existing=True)
        db.session.expire(photo, ['participantes'])
        if any(link.personal_id not in people for link in photo.participantes):
            raise ProductionLaborError('La identificación cambió. Actualiza la galería.', code='PHOTO_VERSION_CONFLICT')
        if integer_input(row.get('version'), 'version') != photo.version:
            raise ProductionLaborError('Una foto cambió. Actualiza la galería y revisa la selección.', code='PHOTO_VERSION_CONFLICT')
        if photo.estado == 'RETIRADA' or not photo.almacenada:
            raise ProductionLaborError('La selección contiene una foto retirada o sin archivo almacenado.')
        if action == 'identify' and photo.foto_publicada_id:
            raise ProductionLaborError('Corrige las fotos ya publicadas de forma individual.')
        if action == 'identify' and material_destination(photo):
            raise ProductionLaborError('Desmarca Fotografía de material y guarda la identificación individual antes de asignar personas en lote.')
        if action == 'send':
            destination, evidence, _state, _reason = match(photo)
            if photo.foto_publicada_id or destination is None or destination != (photo.ot_id, photo.proceso_id) or evidence != photo.tramos or evidence != row.get('tramos'):
                raise ProductionLaborError('El destino cambió o no está listo. Actualiza y revisa antes de enviar.', code='PHOTO_DESTINATION_CHANGED')
            source = drive_source(photo)
            delivery = db.session.get(PhotoDelivery, photo.id) if movement_available() else None
            if source and mode == 'movimiento' and (not delivery or delivery.modo != 'movimiento'):
                from services.photo_inbox_storage import get_storage
                if get_storage().has_copy(photo):
                    raise ProductionLaborError('Esta foto ya tiene una copia creada. Revisa ese envío antes de cambiar a movimiento.')
        locked.append(photo)
    if action == 'send':
        for order_id in sorted({photo.ot_id for photo in locked}):
            Labor._order(order_id, writable=True)
    for photo in locked:
        if action == 'identify':
            edit_photo(photo.id, {'personal_ids': new_people, 'version': photo.version,
                **{key: values[key] for key in ('destino_manual', 'ot_manual_id', 'proceso_manual_id') if key in values},
                'idempotency_key': uuid.uuid4().hex}, actor_id=actor_id)
        else:
            before = photo.to_dict()
            if movement_available():
                delivery = db.session.get(PhotoDelivery, photo.id)
                if delivery and delivery.modo == 'movimiento' and mode != 'movimiento':
                    raise ProductionLaborError('Este envío ya mueve el archivo original. Conserva el modo de movimiento.')
                if delivery:
                    delivery.modo = mode
                else:
                    db.session.add(PhotoDelivery(foto_id=photo.id, modo=mode))
            photo.envio_autorizado = True
            photo.version += 1
            photo.revisar_pendiente = True
            # Reenviar es pedir otra serie de intentos, también a una detenida.
            from services.photo_queue import forget
            forget([photo.id])
            history(photo, 'ENVIO_AUTORIZADO', before, actor_id)
    operation.resultado = {'photo_ids': [photo.id for photo in locked]}
    db.session.commit()
    # A partial storage failure keeps each authorization durable and retryable.
    return [reconcile_photo(photo.id, actor_id=actor_id) for photo in locked]
