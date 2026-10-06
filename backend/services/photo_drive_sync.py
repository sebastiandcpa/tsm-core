"""Import daily Drive references without renaming or modifying originals."""
import hashlib
import re
import uuid
from datetime import date

from db_config import db
from models.photo_inbox import PhotoInbox, PhotoDriveSource, PhotoInboxChange
from services.photo_inbox import inspect_image, history, snapshot, reconcile_photo
from services.photo_inbox_storage import get_storage, InboxStorageError
from services.production_labor_service import ProductionLaborError
from utils.schema_capabilities import get_schema_capabilities
from models.photo_delivery import PhotoDayBackup, movement_available, delivery_mode


def parse_folder_day(name):
    raw = str(name or '').strip()
    try:
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}', raw):
            return date.fromisoformat(raw)
        match = re.fullmatch(r'(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})', raw)
        if match:
            day, month, year = map(int, match.groups())
            return date(year + 2000 if year < 100 else year, month, day)
    except ValueError:
        pass
    return None


def require_drive_sources():
    if not getattr(get_schema_capabilities(), 'supports_photo_drive_sources', False):
        raise ProductionLaborError('La sincronización y las copias requieren la revisión 20261005_0088.', code='SCHEMA_REQUIRED')


def drive_status(month):
    supported = getattr(get_schema_capabilities(), 'supports_photo_drive_sources', False)
    if not supported:
        return {'enabled': False, 'supports_sync': False, 'reason': 'Pendiente de actualización de base de datos (0088).', 'folders': [], 'root_url': None}
    try:
        storage = get_storage()
        folders = storage.day_folders(month)
        return {'enabled': True, 'supports_sync': True, 'reason': None,
                'root_url': f'https://drive.google.com/drive/folders/{storage.folder_id}',
                'folders': [dict(id=f['id'], name=f['name'], fecha=f['fecha'],
                                 url=f"https://drive.google.com/drive/folders/{f['id']}") for f in folders]}
    except Exception as error:
        from flask import current_app
        current_app.logger.warning('photo_drive_folders_failed error_type=%s', type(error).__name__)
        return {'enabled': False, 'supports_sync': True, 'reason': 'Bandeja Drive no disponible. Revisa la conexión y PHOTO_INBOX_DRIVE_FOLDER_ID.', 'folders': [], 'root_url': None}


def refresh_original_clock(photo, storage, actor_id):
    """Verify old imports once; changed evidence always requires a new send."""
    from services.production_labor_service import ProductionLaborService as Labor
    if photo.origen_captura == 'manual' or photo.foto_publicada_id or photo.estado == 'RETIRADA':
        return False
    content = storage.read_original(photo.drive_file_id)
    if hashlib.sha256(content).hexdigest() != photo.sha256:
        raise InboxStorageError('El original cambió. Revisa el archivo antes de corregir la hora.')
    mime, capture, origin = inspect_image('', content)
    if mime != photo.mime_type:
        raise InboxStorageError('El formato del original cambió.')
    version = photo.version
    for link in photo.participantes:
        Labor._person(link.personal_id, active_required=False, writable=True)
    photo = db.session.get(PhotoInbox, photo.id, with_for_update=True, populate_existing=True)
    if photo.version != version or photo.origen_captura == 'manual' or photo.foto_publicada_id:
        raise InboxStorageError('La foto cambió durante la sincronización. Actualiza y reintenta.')
    before = snapshot(photo)
    corrected = capture is not None and (capture != photo.captura or origin != photo.origen_captura)
    if corrected:
        photo.captura, photo.origen_captura = capture, origin
        photo.version += 1
        photo.envio_autorizado = False
        photo.revisar_pendiente = True
    db.session.add(PhotoInboxChange(foto_id=photo.id, actor_id=actor_id,
        evento='HORA_ORIGINAL_VERIFICADA', antes=before, despues=snapshot(photo)))
    db.session.commit()
    if corrected:
        reconcile_photo(photo.id, actor_id=actor_id)
    return corrected


def sync_day(day, actor_id, limit=25):
    require_drive_sources()
    storage = get_storage()
    folders = [f for f in storage.day_folders(day.strftime('%Y-%m')) if f['fecha'] == day.isoformat()]
    imported, existing, corrected, backups, attempted, errors = 0, 0, 0, 0, 0, []
    more = False
    for folder in folders:
        for row in storage.children(folder['id']):
            if row.get('mimeType') not in ('image/jpeg', 'image/png', 'image/webp') or (row.get('appProperties') or {}).get('tsm_photo_copy'):
                continue
            backup = db.session.get(PhotoDayBackup, row['id']) if movement_available() else None
            if backup:
                if backup.carpeta_id != folder['id'] or backup.md5 != row.get('md5Checksum'):
                    errors.append({'name': row['name'], 'reason': 'El respaldo cambió de contenido o carpeta. Revisa el archivo.'})
                else:
                    backups += 1
                existing += 1
                continue
            photo = PhotoInbox.query.filter_by(drive_file_id=row['id']).first()
            if photo:
                source = db.session.get(PhotoDriveSource, photo.id)
                if (source is None and not photo.foto_publicada_id and photo.dia_carpeta == day
                        and photo.carpeta_origen_id == folder['id']):
                    props = row.get('appProperties') or {}
                    owned = props.get('tsm_photo') == photo.token and props.get('sha256') == photo.sha256
                    if row.get('md5Checksum'):
                        db.session.add(PhotoDriveSource(foto_id=photo.id, importada=not owned,
                            md5=row['md5Checksum'], copia_drive_id=storage.allocate_id()))
                        db.session.commit()
                if source and source.importada and row.get('md5Checksum') != source.md5:
                    errors.append({'name': row['name'], 'reason': 'El original cambió desde su importación. Conserva la captura e identificación registrada; revisa el archivo.'})
                elif (photo.origen_captura != 'manual' and not photo.foto_publicada_id
                        and photo.estado != 'RETIRADA'
                        and not PhotoInboxChange.query.filter_by(foto_id=photo.id, evento='HORA_ORIGINAL_VERIFICADA').first()):
                    if attempted >= limit:
                        more = True
                    else:
                        attempted += 1
                        try:
                            corrected += int(refresh_original_clock(photo, storage, actor_id))
                        except Exception as error:
                            db.session.rollback()
                            reason = str(error) if isinstance(error, (InboxStorageError, ProductionLaborError)) else 'No se pudo leer la hora del original. Reintenta.'
                            errors.append({'name': row['name'], 'reason': reason})
                existing += 1
                continue
            if attempted >= limit:
                more = True
                continue
            attempted += 1
            try:
                if not row.get('name') or len(row['name']) > 255:
                    raise InboxStorageError('El nombre de la foto debe tener entre 1 y 255 caracteres.')
                if not row.get('md5Checksum') or int(row.get('size', 0)) > 12 * 1024 * 1024:
                    raise InboxStorageError('La foto no tiene integridad verificable o supera 12 MB.')
                content = storage.read_original(row['id'])
                if hashlib.md5(content).hexdigest() != row['md5Checksum']:
                    raise InboxStorageError('El archivo cambió durante la lectura. Sincroniza nuevamente.')
                mime, capture, origin = inspect_image(row['name'], content)
                if mime != row['mimeType']:
                    raise InboxStorageError('El formato del archivo no coincide con sus metadatos.')
                digest = hashlib.sha256(content).hexdigest()
                duplicate = PhotoInbox.query.filter_by(sha256=digest).first()
                if duplicate:
                    source = db.session.get(PhotoDriveSource, duplicate.id)
                    if (movement_available() and duplicate.foto_publicada_id and duplicate.estado == 'PUBLICADA'
                            and duplicate.dia_carpeta == day and delivery_mode(duplicate, source) == 'movimiento'):
                        db.session.add(PhotoDayBackup(drive_file_id=row['id'], foto_id=duplicate.id,
                            carpeta_id=folder['id'], md5=row['md5Checksum']))
                        db.session.commit()
                        backups += 1
                        existing += 1
                    else:
                        errors.append({'name': row['name'], 'reason': 'Foto idéntica ya registrada; se conserva su día e identificación originales.'})
                    continue
                # Reserve the copy before any publication. Import does not write to Drive.
                copy_id = storage.allocate_id()
                photo = PhotoInbox(token=str(uuid.uuid4()), sha256=digest, nombre=row['name'],
                    mime_type=mime, captura=capture, origen_captura=origin, dia_carpeta=day,
                    carpeta_origen_id=folder['id'], drive_file_id=row['id'], drive_parent_id=folder['id'],
                    almacenada=True, envio_autorizado=False, revisar_pendiente=False,
                    estado='IDENTIFICAR', motivo='Sin identificar.', version=1, tramos=[], subido_por_id=actor_id)
                db.session.add(photo)
                db.session.flush()
                db.session.add(PhotoDriveSource(foto_id=photo.id, importada=True, md5=row['md5Checksum'], copia_drive_id=copy_id))
                history(photo, 'IMPORTADA_DESDE_DRIVE', None, actor_id)
                db.session.add(PhotoInboxChange(foto_id=photo.id, actor_id=actor_id,
                    evento='HORA_ORIGINAL_VERIFICADA', antes=None, despues=snapshot(photo)))
                db.session.commit()
                imported += 1
            except Exception as error:
                db.session.rollback()
                reason = str(error) if isinstance(error, (InboxStorageError, ProductionLaborError)) else 'No se pudo importar. Reintenta la sincronización.'
                errors.append({'name': row['name'], 'reason': reason})
    db.session.commit()
    return {'imported': imported, 'existing': existing, 'corrected': corrected, 'backups': backups, 'has_more': more, 'errors': errors, 'folder_count': len(folders)}
