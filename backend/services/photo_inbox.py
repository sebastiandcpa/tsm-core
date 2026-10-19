"""Resolve worker-tagged captures against declared intervals, never totals."""
from datetime import datetime, timedelta, timezone
import hashlib
import io
import uuid

from flask import current_app
from PIL import Image, UnidentifiedImageError
from sqlalchemy import func

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.photo_inbox import (PhotoInbox, PhotoInboxChange, PhotoInboxPerson,
    PhotoMaterialDestination, material_destination, material_schema_available, drive_source,
    PhotoManualDestination, manual_destination, manual_schema_available)
from models.produccion import FotoSeguimientoOrigen, utc_now
from models.production_labor_intervals import ProductionLaborInterval
from services.labor_operations import begin_operation
from services.photo_dates import capture_from_filename
from services.photo_inbox_storage import get_storage
from services.production_labor_service import ProductionLaborError, ProductionLaborService as Labor, integer_input, work_date_input
from utils.plant_time import PLANT_UTC_OFFSET
from utils.schema_capabilities import get_schema_capabilities

MAX_BYTES = 12 * 1024 * 1024
MAX_PIXELS = 13000000


def available():
    return bool(getattr(get_schema_capabilities(), 'supports_photo_batches', False))


def require_schema():
    if not available():
        raise ProductionLaborError('La galería requiere la revisión 20260930_0079.', code='SCHEMA_REQUIRED')


def personnel_ids(raw):
    if not isinstance(raw, list) or not 1 <= len(raw) <= 12:
        raise ProductionLaborError('Selecciona entre 1 y 12 trabajadores de esta fotografía.')
    ids = [integer_input(value, 'personal_id') for value in raw]
    if len(set(ids)) != len(ids):
        raise ProductionLaborError('La identificación contiene trabajadores repetidos.')
    return sorted(ids)


def manual_capture(raw):
    if raw in (None, ''):
        return None
    if not isinstance(raw, str):
        raise ProductionLaborError('La fecha y hora de captura no son válidas.')
    try:
        value = datetime.fromisoformat(raw.replace('Z', '+00:00'))
    except ValueError as error:
        raise ProductionLaborError('Completa una fecha y hora de captura válidas.') from error
    if not 2000 <= value.year <= 2100 or 'T' not in raw:
        raise ProductionLaborError('Completa una fecha y hora de captura válidas.')
    return value.astimezone(timezone.utc).replace(tzinfo=None) if value.tzinfo else value - PLANT_UTC_OFFSET


def inspect_image(filename, content, override=None):
    if not content or len(content) > MAX_BYTES:
        raise ProductionLaborError('Sube una foto de hasta 12 MB.')
    try:
        with Image.open(io.BytesIO(content)) as image:
            mime = {'JPEG': 'image/jpeg', 'PNG': 'image/png', 'WEBP': 'image/webp'}.get(image.format)
            if mime is None or image.width * image.height > MAX_PIXELS:
                raise ProductionLaborError('Usa JPG, PNG o WEBP de hasta 13 megapíxeles.')
            exif = image.getexif()
            nested = exif.get_ifd(34665) if 34665 in exif else {}
            # DateTimeOriginal describes the shot; generic DateTime (306) can
            # describe an export/edit and must not become working-time evidence.
            clock = nested.get(36867) or exif.get(36867)
            offset = nested.get(36881) or exif.get(36881)
        with Image.open(io.BytesIO(content)) as verifier:
            verifier.verify()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as error:
        raise ProductionLaborError('El archivo no es una fotografía válida.') from error
    captured = manual_capture(override)
    if captured is not None:
        return mime, captured, 'manual'
    if clock:
        from services.drive_picker import capture_details
        moment, origin = capture_details({'imageMediaMetadata': {'time': str(clock) + str(offset or '')}})
        if moment:
            return mime, moment, origin
    named = capture_from_filename(filename)
    if named is not None:
        return mime, named, 'timestamp'
    return mime, None, 'unknown'


def snapshot(photo):
    return {key: value for key, value in photo.to_dict().items() if key != 'miniatura_url'}


def history(photo, event, before, actor_id=None):
    after = snapshot(photo)
    if before != after:
        db.session.add(PhotoInboxChange(foto_id=photo.id, actor_id=actor_id,
            evento=event, antes=before, despues=after))


def prepare_upload(filename, content, values, *, actor_id):
    require_schema()
    day = work_date_input(values['dia_carpeta'], 'dia_carpeta') if values.get('dia_carpeta') else None
    people = [] if day and values.get('personal_ids') == [] else personnel_ids(values.get('personal_ids'))
    for person_id in people:
        Labor._person(person_id, active_required=False, writable=True)
    filename = str(filename or '').replace('\\', '/').rsplit('/', 1)[-1].strip()
    if not filename or len(filename) > 255:
        raise ProductionLaborError('El nombre de la fotografía no es válido.')
    mime, capture, origin = inspect_image(filename, content, values.get('captura'))
    digest = hashlib.sha256(content).hexdigest()
    operation, replay = begin_operation({**values, 'filename': filename, 'sha256': digest},
        'photo-inbox-upload', actor_id=actor_id, required=True)
    if replay is not None:
        return db.session.get(PhotoInbox, replay['photo_id'])
    photo = PhotoInbox.query.filter_by(sha256=digest).with_for_update().first()
    if photo is not None:
        # Day uploads are collection only: a duplicate keeps its original
        # folder, identification, capture and publication without overwriting.
        collecting = day is not None and people == [] and not values.get('captura')
        from models.photo_delivery import delivery_mode
        if collecting and photo.foto_publicada_id and delivery_mode(photo, drive_source(photo)) == 'movimiento':
            raise ProductionLaborError('Esta foto ya está publicada en su OT. Sube el respaldo directamente a la carpeta del día en Drive y luego sincroniza.', code='PHOTO_BACKUP_IN_DRIVE')
        if not collecting and (photo.captura != capture or [row.personal_id for row in photo.participantes] != people):
            raise ProductionLaborError('Esta foto ya está en la bandeja. Corrige allí su hora o sus trabajadores.', code='PHOTO_EXISTS')
    else:
        photo = PhotoInbox(token=str(uuid.uuid4()), sha256=digest, nombre=filename,
            mime_type=mime, captura=capture, origen_captura=origin, estado='ALMACENAMIENTO',
            motivo='Pendiente de guardar el archivo.', version=1, almacenada=False,
            tramos=[], subido_por_id=actor_id, dia_carpeta=day, envio_autorizado=not bool(day))
        photo.participantes = [PhotoInboxPerson(personal_id=value) for value in people]
        db.session.add(photo)
        db.session.flush()
        history(photo, 'CAPTURA_REGISTRADA', None, actor_id)
    operation.resultado = {'photo_id': photo.id}
    return photo


def store_upload(photo_id, content):
    """Commit the reserved Drive ID before uploading any bytes."""
    photo = db.session.get(PhotoInbox, photo_id, with_for_update=True, populate_existing=True)
    if photo.almacenada:
        db.session.commit()
        return
    try:
        storage = get_storage()
        if not photo.drive_file_id:
            photo.drive_file_id = storage.allocate_id()
            copies = photo.dia_carpeta and getattr(get_schema_capabilities(), 'supports_photo_drive_sources', False)
            photo.carpeta_origen_id = storage.ensure_day(photo.dia_carpeta)['id'] if copies else storage.day_folder(photo.dia_carpeta) if photo.dia_carpeta else storage.folder_id
            photo.drive_parent_id = photo.carpeta_origen_id
            if copies:
                from models.photo_inbox import PhotoDriveSource
                db.session.add(PhotoDriveSource(foto_id=photo.id, importada=False, copia_drive_id=storage.allocate_id()))
        db.session.commit()
        photo = db.session.get(PhotoInbox, photo_id, with_for_update=True, populate_existing=True)
        storage.put(photo, content)
        before = snapshot(photo)
        photo.almacenada, photo.estado, photo.motivo = True, 'PENDIENTE', 'Buscando tramos de trabajo.'
        history(photo, 'ARCHIVO_ALMACENADO', before)
        db.session.commit()
    except Exception as error:
        db.session.rollback()
        current_app.logger.warning('photo_inbox_storage_pending id=%s error_type=%s', photo_id, type(error).__name__)
        photo = db.session.get(PhotoInbox, photo_id, with_for_update=True, populate_existing=True)
        if not photo.almacenada:
            photo.estado, photo.motivo = 'ALMACENAMIENTO', 'No se completó el almacenamiento. Reenvía el mismo archivo para reintentar.'
        db.session.commit()


def match(photo):
    material = material_destination(photo)
    if material:
        return (material.ot_id, None), [], 'LISTA', None
    manual = manual_destination(photo)
    if manual:
        return (manual.ot_id, manual.proceso_id), [], 'LISTA', None
    if not photo.participantes:
        return None, [], 'IDENTIFICAR', 'Selecciona la foto y asigna a las personas que aparecen.'
    if photo.captura is None:
        return None, [], 'REVISAR', 'Falta confirmar la fecha y hora de captura.'
    if photo.captura > utc_now() + timedelta(minutes=15):
        return None, [], 'REVISAR', 'La hora de captura está en el futuro. Revisa el reloj de la foto.'
    matches = []
    for participant in photo.participantes:
        rows = ProductionLaborInterval.query.filter(
            ProductionLaborInterval.personal_id == participant.personal_id,
            ProductionLaborInterval.activo.is_(True),
            ProductionLaborInterval.inicio <= photo.captura,
            ProductionLaborInterval.fin > photo.captura,
        ).all()
        if len(rows) != 1:
            return None, [], 'PENDIENTE' if not rows else 'REVISAR', 'Falta un tramo único para cada trabajador en la hora de la foto.'
        matches.append(rows[0])
    destinations = {(row.ot_id, row.proceso_id) for row in matches}
    if len(destinations) != 1 or not matches or matches[0].ot_id is None or matches[0].proceso_id is None:
        return None, [], 'REVISAR', 'Los trabajadores tienen destinos distintos o trabajan sin OT en esa hora.'
    from models.production_labor_intervals import interval_lot
    evidence = []
    for row in matches:
        lot = interval_lot(row.id)
        item = {'tramo_id': row.id, 'version': row.version, 'personal_id': row.personal_id,
                'packing_list_id': lot.id if lot else None}
        from services.production_labor_scope import interval_structures
        structures = interval_structures(row.id)
        if structures:
            item['estructuras'] = structures
        evidence.append(item)
    return next(iter(destinations)), evidence, 'LISTA', None


def reconcile_photo(photo_id, *, actor_id=None):
    """Revisa el destino de una foto; un fallo queda anotado para reintentar.

    Una revisión que termina bien borra el contador de fallos de la cola
    (``services/photo_queue.py``), venga del consumidor o de una persona.
    """
    photo = _reconcile_once(photo_id, actor_id=actor_id)
    if photo is not None and photo.estado != 'REINTENTAR':
        from services.photo_queue import clear_after_success
        clear_after_success(photo_id)
    return photo


def _reconcile_once(photo_id, *, actor_id=None):
    require_schema()
    initial = db.session.get(PhotoInbox, photo_id)
    if initial is None or initial.estado == 'RETIRADA' or not initial.almacenada:
        return initial
    people = [row.personal_id for row in initial.participantes]
    try:
        for person_id in people:
            Labor._person(person_id, active_required=False, writable=True)
        photo = db.session.get(PhotoInbox, photo_id, with_for_update=True, populate_existing=True)
        db.session.expire(photo, ['participantes'])
        if photo.estado == 'RETIRADA':
            db.session.commit()
            return photo
        if people != [row.personal_id for row in photo.participantes]:
            db.session.rollback()
            return photo
        destination, evidence, state, reason = match(photo)
        from models.photo_inbox import drive_source
        source = drive_source(photo)
        from models.photo_delivery import delivery_mode
        copying = source is not None and delivery_mode(photo, source) == 'copia'
        withdrawn_before = None
        withdrawn_order = None
        if photo.dia_carpeta and photo.envio_autorizado and destination != (photo.ot_id, photo.proceso_id):
            # A daily batch approval does not authorize a different OT/process.
            withdrawn_before, withdrawn_order = snapshot(photo), photo.ot_id
            if copying:
                get_storage().withdraw_copy(photo)
            else:
                storage = get_storage()
                origin = photo.carpeta_origen_id or storage.folder_id
                storage.move(photo, origin)
                photo.drive_parent_id = origin
            if photo.foto_publicada_id:
                db.session.get(CatalogoOT, withdrawn_order, with_for_update=True)
                published = db.session.get(FotoSeguimientoOrigen, photo.foto_publicada_id)
                storage = get_storage()
                origin = photo.carpeta_origen_id or storage.folder_id
                photo.foto_publicada_id = None
                if published:
                    db.session.delete(published)
                photo.drive_parent_id = origin
            photo.envio_autorizado = False
        # A proposed destination never moves bytes or publishes before approval.
        if not photo.envio_autorizado and photo.foto_publicada_id is None:
            before = withdrawn_before or snapshot(photo)
            photo.ot_id, photo.proceso_id = destination if destination else (None, None)
            photo.tramos, photo.estado = evidence, state
            photo.motivo = ('OT y proceso asignados manualmente; sin validar con tareo. Revisa y envía.'
                            if manual_destination(photo) else 'Destino listo para revisar y enviar.') if destination else reason
            photo.revisar_pendiente = False
            history(photo, 'DESTINO_PROPUESTO', before, actor_id)
            db.session.commit()
            if withdrawn_order:
                from controllers.reporte_fotografico_controller import invalidate_drive_listing_cache, invalidate_photo_count_cache
                order = db.session.get(CatalogoOT, withdrawn_order)
                invalidate_drive_listing_cache(order.ot)
                invalidate_photo_count_cache(withdrawn_order)
            return photo
        if (photo.estado == 'PUBLICADA' and destination == (photo.ot_id, photo.proceso_id)
                and evidence == photo.tramos and photo.foto_publicada_id is not None):
            photo.revisar_pendiente = False
            db.session.commit()
            return photo
        before = snapshot(photo)
        order_ids = sorted({photo.ot_id, destination[0] if destination else None} - {None})
        for order_id in order_ids:
            db.session.get(CatalogoOT, order_id, with_for_update=True, populate_existing=True)
        if destination:
            # Lifecycle validation remains identical to manual tareo.
            Labor._order(destination[0], writable=True)
        published = db.session.get(FotoSeguimientoOrigen, photo.foto_publicada_id) if photo.foto_publicada_id else None
        if destination:
            storage = get_storage()
            order = db.session.get(CatalogoOT, destination[0])
            target = storage.destination(order)
            if copying:
                published_file_id = storage.copy_to(photo, target)
            else:
                storage.move(photo, target)
                published_file_id = photo.drive_file_id
            if published is None:
                published = FotoSeguimientoOrigen(ot_id=order.item, drive_file_id=published_file_id,
                    nombre=photo.nombre, orden=(db.session.query(func.max(FotoSeguimientoOrigen.orden)).filter_by(ot_id=order.item).scalar() or 0) + 1,
                    actualizado_por_id=photo.subido_por_id, fecha_captura=photo.captura, origen_captura=photo.origen_captura)
                db.session.add(published)
                db.session.flush()
            else:
                if published.ot_id != order.item:
                    published.orden = (db.session.query(func.max(FotoSeguimientoOrigen.orden)).filter_by(ot_id=order.item).scalar() or 0) + 1
                published.ot_id = order.item
                published.fecha_captura, published.origen_captura = photo.captura, photo.origen_captura
            if not copying:
                photo.drive_parent_id = target
            photo.foto_publicada_id = published.id
            photo.ot_id, photo.proceso_id = destination
            photo.tramos, photo.estado, photo.motivo = evidence, 'PUBLICADA', (
                'Material publicado en la OT seleccionada.' if material_destination(photo)
                else 'Publicada con OT y proceso asignados manualmente; sin validar con tareo.' if manual_destination(photo)
                else 'Publicada tras validar el cruce con el tareo.')
        else:
            if published is not None:
                storage = get_storage()
                if copying:
                    storage.withdraw_copy(photo)
                else:
                    storage.move(photo, photo.carpeta_origen_id or storage.folder_id)
                photo.foto_publicada_id = None
                db.session.delete(published)
                photo.drive_parent_id = photo.carpeta_origen_id or storage.folder_id
            photo.ot_id, photo.proceso_id, photo.tramos = None, None, []
            photo.estado, photo.motivo = state, reason
        photo.revisar_pendiente = False
        history(photo, 'ASIGNACION_EVALUADA', before, actor_id)
        db.session.commit()
        from controllers.reporte_fotografico_controller import invalidate_drive_listing_cache, invalidate_photo_count_cache
        for order_id in order_ids:
            order = db.session.get(CatalogoOT, order_id)
            invalidate_drive_listing_cache(order.ot)
            invalidate_photo_count_cache(order_id)
        return photo
    except Exception as error:
        db.session.rollback()
        current_app.logger.warning('photo_inbox_publish_pending id=%s error_type=%s', photo_id, type(error).__name__)
        photo = db.session.get(PhotoInbox, photo_id, with_for_update=True, populate_existing=True)
        if photo.estado == 'RETIRADA':
            db.session.commit()
            return photo
        before = snapshot(photo)
        photo.estado, photo.motivo = 'REINTENTAR', 'La publicación o su corrección quedó pendiente. Reintenta la revisión.'
        photo.revisar_pendiente = True
        from services.photo_queue import record_failure
        record_failure(photo, error)
        from services.photo_inbox_storage import InboxStorageConfigurationError
        if isinstance(error, InboxStorageConfigurationError):
            photo.motivo = str(error)
            photo.revisar_pendiente = False
            from models.photo_inbox import PhotoQueueRetry
            retry = db.session.get(PhotoQueueRetry, photo.id) if get_schema_capabilities().supports_photo_queue else None
            if retry is not None:
                retry.detenida = True
        history(photo, 'PUBLICACION_PENDIENTE', before, actor_id)
        db.session.commit()
        return photo


def enqueue_person(person_id):
    """Written in the same transaction as the labor declaration."""
    if not available():
        return
    ids = db.session.query(PhotoInboxPerson.foto_id).filter_by(personal_id=person_id)
    PhotoInbox.query.filter(PhotoInbox.id.in_(ids), PhotoInbox.estado != 'RETIRADA').update(
        {PhotoInbox.revisar_pendiente: True}, synchronize_session=False)
    # El tareo cambió: una foto detenida por fallos merece otra serie de intentos.
    from services.photo_queue import forget
    forget(ids.scalar_subquery() if hasattr(ids, 'scalar_subquery') else ids)


def reconcile_person(person_id, *, actor_id=None):
    if not available():
        return
    ids = [row.id for row in PhotoInbox.query.join(PhotoInboxPerson).filter(
        PhotoInboxPerson.personal_id == person_id, PhotoInbox.almacenada.is_(True),
        PhotoInbox.estado != 'RETIRADA', PhotoInbox.revisar_pendiente.is_(True),
    ).limit(3).all()]
    db.session.commit()
    for photo_id in ids:
        reconcile_photo(photo_id, actor_id=actor_id)


def edit_photo(photo_id, values, *, actor_id):
    require_schema()
    photo = db.session.get(PhotoInbox, photo_id)
    if photo is None:
        raise ProductionLaborError('La fotografía no existe.')
    if 'es_material' in values and not isinstance(values['es_material'], bool):
        raise ProductionLaborError('Indica si la fotografía es de material.')
    is_material = values.get('es_material', material_destination(photo) is not None)
    if 'destino_manual' in values and not isinstance(values['destino_manual'], bool):
        raise ProductionLaborError('Indica si el destino se asigna manualmente.')
    is_manual = values.get('destino_manual', not is_material and manual_destination(photo) is not None)
    if is_manual and is_material:
        raise ProductionLaborError('Elige material o una OT y proceso manuales, no ambos.')
    if is_material and values.get('personal_ids', []) != []:
        raise ProductionLaborError('Una fotografía de material no requiere personas. Desmarca material para identificar trabajadores.')
    # Correct a clock before worker identification without inventing workers.
    clock_only_unidentified = ('captura' in values and values.get('personal_ids') == []
                               and not photo.participantes)
    people = [] if is_material or clock_only_unidentified or (is_manual and values.get('personal_ids') == []) else personnel_ids(values.get('personal_ids'))
    for person_id in sorted(set(people) | {row.personal_id for row in photo.participantes}):
        Labor._person(person_id, active_required=False, writable=True)
    photo = db.session.get(PhotoInbox, photo_id, with_for_update=True, populate_existing=True)
    operation, replay = begin_operation(values, f'photo-inbox-edit-{photo_id}', actor_id=actor_id, required=True)
    if replay is not None:
        return photo
    if integer_input(values.get('version'), 'version') != photo.version:
        raise ProductionLaborError('Otra persona cambió esta foto. Recarga la bandeja antes de corregir.', code='PHOTO_VERSION_CONFLICT')
    if photo.estado == 'RETIRADA':
        raise ProductionLaborError('Esta fotografía fue retirada manualmente de la OT.')
    before = snapshot(photo)
    current_material = material_destination(photo)
    if is_material:
        if not material_schema_available():
            raise ProductionLaborError('Las fotografías de material requieren la revisión 20261005_0089.', code='SCHEMA_REQUIRED')
        if not photo.dia_carpeta or not drive_source(photo) or not photo.almacenada:
            raise ProductionLaborError('Usa una fotografía almacenada en la carpeta diaria para conservar su original.')
        order_id = integer_input(values.get('ot_material_id', current_material.ot_id if current_material else None), 'ot_material_id')
        Labor._order(order_id, writable=True)
        if current_material:
            current_material.ot_id = order_id
        else:
            db.session.add(PhotoMaterialDestination(foto_id=photo.id, ot_id=order_id))
    elif current_material:
        db.session.delete(current_material)
    current_manual = manual_destination(photo)
    if is_manual:
        if not manual_schema_available():
            raise ProductionLaborError('La asignación manual requiere actualizar la base de datos a la revisión 20261019_0097.', code='SCHEMA_REQUIRED')
        order_id = integer_input(values.get('ot_manual_id', current_manual.ot_id if current_manual else None), 'ot_manual_id')
        process_id = integer_input(values.get('proceso_manual_id', current_manual.proceso_id if current_manual else None), 'proceso_manual_id')
        Labor._order(order_id, writable=True)
        Labor._process(process_id)
        if current_manual:
            current_manual.ot_id, current_manual.proceso_id = order_id, process_id
        else:
            db.session.add(PhotoManualDestination(foto_id=photo.id, ot_id=order_id, proceso_id=process_id))
    elif current_manual:
        db.session.delete(current_manual)
    if 'captura' in values:
        capture = manual_capture(values.get('captura'))
        if capture is None:
            raise ProductionLaborError('Completa la fecha y hora de captura para guardar la corrección.')
        photo.captura, photo.origen_captura = capture, 'manual'
    existing = {row.personal_id: row for row in photo.participantes}
    photo.participantes = [existing.get(value) or PhotoInboxPerson(personal_id=value) for value in people]
    photo.version += 1
    photo.revisar_pendiente = True
    from services.photo_queue import forget
    forget([photo.id])
    history(photo, 'IDENTIFICACION_CORREGIDA', before, actor_id)
    operation.resultado = {'photo_id': photo.id}
    return photo


def suspend_publications(rows, actor_id):
    if not available():
        return
    ids = [row.id for row in rows]
    for photo in PhotoInbox.query.filter(PhotoInbox.foto_publicada_id.in_(ids)).all():
        before = snapshot(photo)
        photo.foto_publicada_id, photo.estado = None, 'RETIRADA'
        photo.revisar_pendiente = False
        photo.motivo = 'Retirada manualmente de la OT; no se republicará por cambios del tareo.'
        history(photo, 'PUBLICACION_RETIRADA', before, actor_id)
