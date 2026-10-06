"""Scoped Drive originals and exclusively owned publication copies.

Pre-generated IDs survive lost upload replies; bytes never overwrite a file.
"""
import io
import os
import re
import hashlib

from flask import current_app
from googleapiclient.errors import HttpError
from googleapiclient.http import MediaIoBaseUpload, MediaIoBaseDownload


class InboxStorageError(RuntimeError):
    pass


class InboxStorageConfigurationError(InboxStorageError):
    """A connection change is required; repeating the request cannot help."""


def publication_error(error):
    if isinstance(error, HttpError):
        import json
        try:
            reasons = {row.get('reason') for row in json.loads(error.content).get('error', {}).get('errors', [])}
        except (ValueError, TypeError, AttributeError):
            reasons = set()
        if 'storageQuotaExceeded' in reasons:
            return InboxStorageConfigurationError(
                'Drive no permite guardar la copia: la conexión no tiene almacenamiento disponible. '
                'En Mi unidad, conecta una cuenta de Google con espacio; una cuenta de servicio requiere una unidad compartida.')
    return error


class DriveInboxStorage:
    def __init__(self):
        from controllers.reporte_fotografico_controller import get_drive_service
        self.folder_id = os.environ.get('PHOTO_INBOX_DRIVE_FOLDER_ID', '').strip()
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,150}', self.folder_id):
            raise InboxStorageError('Falta configurar la carpeta de bandeja fotográfica.')
        self.service = get_drive_service()
        self._movement_service = None
        if self.service is None:
            raise InboxStorageError('No se pudo conectar con el almacenamiento fotográfico.')
        folder = self.service.files().get(fileId=self.folder_id, fields='id,mimeType,trashed', supportsAllDrives=True).execute()
        if folder.get('trashed') or folder.get('mimeType') != 'application/vnd.google-apps.folder':
            raise InboxStorageError('La carpeta de bandeja fotográfica no está disponible.')

    def allocate_id(self):
        return self.service.files().generateIds(count=1, space='drive', type='files').execute()['ids'][0]

    def children(self, parent, *, folders=False):
        """Complete bounded listings, scoped to one configured-root descendant."""
        kind = "mimeType = 'application/vnd.google-apps.folder'" if folders else "mimeType != 'application/vnd.google-apps.folder'"
        rows, token = [], None
        while True:
            result = self.service.files().list(q=f"'{parent}' in parents and trashed = false and {kind}",
                fields='nextPageToken,files(id,name,mimeType,size,md5Checksum,parents,appProperties,imageMediaMetadata)',
                pageSize=1000, pageToken=token, supportsAllDrives=True, includeItemsFromAllDrives=True).execute()
            rows.extend(result.get('files', []))
            token = result.get('nextPageToken')
            if len(rows) > 10000:
                raise InboxStorageError('La carpeta supera 10 000 elementos. Divide la colección antes de sincronizar.')
            if not token:
                return rows

    def day_folders(self, month):
        from services.photo_drive_sync import parse_folder_day
        roots = self.children(self.folder_id, folders=True)
        candidates = list(roots)
        for row in roots:
            if row['name'] == month:
                candidates.extend(self.children(row['id'], folders=True))
        return [dict(row, fecha=parsed.isoformat()) for row in candidates
                if (parsed := parse_folder_day(row['name'])) and parsed.strftime('%Y-%m') == month]

    def ensure_day(self, day):
        """Reuse manual d/m/yyyy folders as well as old month/day layouts."""
        self._day_lock(day)
        existing = [f for f in self.day_folders(day.strftime('%Y-%m')) if f['fecha'] == day.isoformat()]
        if existing:
            return sorted(existing, key=lambda f: f['id'])[0]
        created = self.service.files().create(body={'name': day.strftime('%d-%m-%Y'),
            'mimeType': 'application/vnd.google-apps.folder', 'parents': [self.folder_id]},
            fields='id,name', supportsAllDrives=True).execute()
        return dict(created, fecha=day.isoformat())

    def _day_lock(self, day):
        from db_config import db
        from sqlalchemy import text
        if db.engine.dialect.name == 'postgresql':
            lock = int.from_bytes(hashlib.sha256(f'{self.folder_id}:{day:%Y-%m}'.encode()).digest()[:8], 'big', signed=True)
            db.session.execute(text('SELECT pg_advisory_xact_lock(:key)'), {'key': lock})

    def read_original(self, file_id):
        from services.photo_inbox import MAX_BYTES
        stream = io.BytesIO()
        downloader = MediaIoBaseDownload(stream, self.service.files().get_media(fileId=file_id, supportsAllDrives=True), chunksize=512 * 1024)
        done = False
        while not done:
            _, done = downloader.next_chunk()
            if stream.tell() > MAX_BYTES:
                raise InboxStorageError('La foto supera 12 MB.')
        return stream.getvalue()

    def day_folder(self, day):
        # Serialize folder creation across plant users in PostgreSQL. The
        # caller commits the reservation before sending the actual file.
        from db_config import db
        from sqlalchemy import text
        import hashlib
        if db.engine.dialect.name == 'postgresql':
            lock = int.from_bytes(hashlib.sha256(f'{self.folder_id}:{day:%Y-%m}'.encode()).digest()[:8], 'big', signed=True)
            db.session.execute(text('SELECT pg_advisory_xact_lock(:key)'), {'key': lock})
        parent = self.folder_id
        # Names contain only date digits; folder ownership is scoped to our root.
        for name in (day.strftime('%Y-%m'), day.strftime('%d-%m-%Y')):
            rows = self.service.files().list(q=f"'{parent}' in parents and name = '{name}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
                fields='files(id)', supportsAllDrives=True, includeItemsFromAllDrives=True).execute().get('files', [])
            if rows:
                parent = sorted(row['id'] for row in rows)[0]
            else:
                parent = self.service.files().create(body={'name': name, 'mimeType': 'application/vnd.google-apps.folder', 'parents': [parent]},
                    fields='id', supportsAllDrives=True).execute()['id']
        return parent

    def metadata(self, photo, *, target=None):
        try:
            data = self.service.files().get(fileId=photo.drive_file_id,
                fields='id,parents,trashed,mimeType,appProperties,md5Checksum', supportsAllDrives=True).execute()
        except HttpError as error:
            if error.resp.status == 404:
                return None
            raise
        properties = data.get('appProperties') or {}
        from models.photo_inbox import drive_source
        source = drive_source(photo) if getattr(photo, 'id', None) else None
        if source and source.importada:
            from models.photo_delivery import delivery_mode
            allowed = {photo.carpeta_origen_id}
            if delivery_mode(photo, source) == 'movimiento':
                allowed.update({photo.drive_parent_id, target} - {None})
                if (properties.get('tsm_photo_move') == photo.token
                        and properties.get('sha256') == photo.sha256
                        and properties.get('tsm_move_origin') == photo.carpeta_origen_id):
                    allowed.add(properties.get('tsm_move_target'))
            if (data.get('trashed') or data.get('mimeType') != photo.mime_type
                    or data.get('md5Checksum') != source.md5
                    or len(data.get('parents') or []) != 1
                    or any(parent not in allowed for parent in data.get('parents') or [])):
                raise InboxStorageError('El original de Drive cambió. Revisa la foto en su carpeta del día.')
            return data
        if (data.get('trashed') or properties.get('tsm_photo') != photo.token
                or properties.get('sha256') != photo.sha256 or data.get('mimeType') != photo.mime_type):
            raise InboxStorageError('El archivo no coincide con esta fotografía de bandeja.')
        return data

    def has_copy(self, photo):
        from models.photo_inbox import drive_source
        source = drive_source(photo)
        return bool(source and self._copy_metadata(photo, source))

    def copy_to(self, photo, target):
        """Create identical bytes under a reserved id; never move the original."""
        from models.photo_inbox import drive_source
        source = drive_source(photo)
        if not source:
            raise InboxStorageError('Falta la reserva de copia de esta foto.')
        original = self.metadata(photo)
        if not original:
            raise InboxStorageError('El original ya no está disponible.')
        copy = self._copy_metadata(photo, source)
        if copy is None:
            content = self.read_original(photo.drive_file_id)
            if hashlib.sha256(content).hexdigest() != photo.sha256:
                raise InboxStorageError('El contenido del original cambió; no se enviará una copia distinta.')
            try:
                self.service.files().create(body={'id': source.copia_drive_id, 'name': photo.nombre,
                    'mimeType': photo.mime_type, 'parents': [target],
                    'appProperties': {'tsm_photo_copy': photo.token, 'sha256': photo.sha256, 'source': photo.drive_file_id, 'tsm_copy_target': target}},
                    media_body=MediaIoBaseUpload(io.BytesIO(content), mimetype=photo.mime_type, resumable=False),
                    fields='id', supportsAllDrives=True).execute()
            except HttpError as error:
                if error.resp.status != 409 or self._copy_metadata(photo, source) is None:
                    raise publication_error(error) from error
            copy = self._copy_metadata(photo, source)
        if copy is None:
            raise InboxStorageError('No se pudo confirmar la copia enviada.')
        self._move_copy(photo, source, copy, target)
        return source.copia_drive_id

    def _copy_metadata(self, photo, source):
        try:
            data = self.service.files().get(fileId=source.copia_drive_id,
                fields='id,parents,trashed,mimeType,appProperties', supportsAllDrives=True).execute()
        except HttpError as error:
            if error.resp.status == 404:
                return None
            raise
        props = data.get('appProperties') or {}
        if (data.get('trashed') or data.get('mimeType') != photo.mime_type or props.get('tsm_photo_copy') != photo.token
                or props.get('sha256') != photo.sha256 or props.get('source') != photo.drive_file_id):
            raise InboxStorageError('La copia no pertenece a esta fotografía.')
        return data

    def _move_copy(self, photo, source, data, target):
        parents = data.get('parents') or []
        allowed = {self.folder_id, source.copia_parent_id, target, (data.get('appProperties') or {}).get('tsm_copy_target')} - {None}
        if not parents or any(p not in allowed for p in parents):
            raise InboxStorageError('La copia cambió de carpeta. Revisa su almacenamiento.')
        if set(parents) != {target}:
            self.service.files().update(fileId=source.copia_drive_id, addParents=target,
                body={'appProperties': {**(data.get('appProperties') or {}), 'tsm_copy_target': target}},
                removeParents=','.join(p for p in parents if p != target), fields='id', supportsAllDrives=True).execute()
        source.copia_parent_id = target

    def withdraw_copy(self, photo):
        from models.photo_inbox import drive_source
        source = drive_source(photo)
        data = self._copy_metadata(photo, source)
        if data:
            self._move_copy(photo, source, data, self.folder_id)

    def put(self, photo, content):
        if self.metadata(photo) is not None:
            return
        try:
            self.service.files().create(body={
                'id': photo.drive_file_id, 'name': photo.nombre, 'mimeType': photo.mime_type,
                'parents': [getattr(photo, 'carpeta_origen_id', None) or self.folder_id],
                'appProperties': {'tsm_photo': photo.token, 'sha256': photo.sha256},
            }, media_body=MediaIoBaseUpload(io.BytesIO(content), mimetype=photo.mime_type, resumable=False),
                fields='id', supportsAllDrives=True).execute()
        except HttpError as error:
            # A prior request may have succeeded before its reply was lost.
            if error.resp.status != 409 or self.metadata(photo) is None:
                raise

    def destination(self, order):
        from controllers.reporte_fotografico_controller import ensure_ot_category_folder, DRIVE_PHOTOS_FOLDER_NAME
        return ensure_ot_category_folder(self.service, order.ot, DRIVE_PHOTOS_FOLDER_NAME)['category_folder_id']

    def move(self, photo, target):
        data = self.metadata(photo, target=target)
        if data is None:
            raise InboxStorageError('El archivo todavía no está almacenado.')
        parents = data.get('parents') or []
        if set(parents) == {target}:
            return
        props = data.get('appProperties') or {}
        allowed = {self.folder_id, photo.drive_parent_id, getattr(photo, 'carpeta_origen_id', None), target} - {None}
        if (props.get('tsm_photo_move') == photo.token and props.get('sha256') == photo.sha256
                and props.get('tsm_move_origin') == photo.carpeta_origen_id):
            allowed.add(props.get('tsm_move_target'))
        if not parents or any(parent not in allowed for parent in parents):
            raise InboxStorageError('El archivo cambió de carpeta. Revisa su almacenamiento antes de moverlo.')
        from models.photo_inbox import drive_source
        source = drive_source(photo) if getattr(photo, 'id', None) else None
        writer = self.service
        if source and source.importada:
            if self._movement_service is None:
                from controllers.reporte_fotografico_controller import get_drive_movement_service
                self._movement_service = get_drive_movement_service()
            if self._movement_service is None:
                raise InboxStorageConfigurationError('No se pudo habilitar la conexión para mover el original de Drive.')
            writer = self._movement_service
        writer.files().update(fileId=photo.drive_file_id, addParents=target,
            removeParents=','.join(parent for parent in parents if parent != target),
            body={'appProperties': {**props, 'tsm_photo_move': photo.token, 'sha256': photo.sha256,
                'tsm_move_origin': getattr(photo, 'carpeta_origen_id', None) or self.folder_id, 'tsm_move_target': target}},
            fields='id,parents', supportsAllDrives=True).execute()
        verified = self.metadata(photo, target=target)
        if not verified or set(verified.get('parents') or []) != {target}:
            raise InboxStorageError('No se pudo confirmar el movimiento a la carpeta de destino.')

    def thumbnail(self, photo, size=320):
        from services.drive_media import fetch_thumbnail
        return fetch_thumbnail(self.service, photo.drive_file_id, size)


def get_storage():
    return current_app.config.get('PHOTO_INBOX_STORAGE_ADAPTER') or DriveInboxStorage()
