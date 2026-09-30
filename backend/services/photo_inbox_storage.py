"""Drive storage exclusively for files created by this inbox.

Pre-generated IDs survive lost upload replies; bytes never overwrite a file.
"""
import io
import os
import re

from flask import current_app
from googleapiclient.errors import HttpError
from googleapiclient.http import MediaIoBaseUpload


class InboxStorageError(RuntimeError):
    pass


class DriveInboxStorage:
    def __init__(self):
        from controllers.reporte_fotografico_controller import get_drive_service
        self.folder_id = os.environ.get('PHOTO_INBOX_DRIVE_FOLDER_ID', '').strip()
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,150}', self.folder_id):
            raise InboxStorageError('Falta configurar la carpeta de bandeja fotográfica.')
        self.service = get_drive_service()
        if self.service is None:
            raise InboxStorageError('No se pudo conectar con el almacenamiento fotográfico.')
        folder = self.service.files().get(fileId=self.folder_id, fields='id,mimeType,trashed', supportsAllDrives=True).execute()
        if folder.get('trashed') or folder.get('mimeType') != 'application/vnd.google-apps.folder':
            raise InboxStorageError('La carpeta de bandeja fotográfica no está disponible.')

    def allocate_id(self):
        return self.service.files().generateIds(count=1, space='drive', type='files').execute()['ids'][0]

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

    def metadata(self, photo):
        try:
            data = self.service.files().get(fileId=photo.drive_file_id,
                fields='id,parents,trashed,mimeType,appProperties', supportsAllDrives=True).execute()
        except HttpError as error:
            if error.resp.status == 404:
                return None
            raise
        properties = data.get('appProperties') or {}
        if (data.get('trashed') or properties.get('tsm_photo') != photo.token
                or properties.get('sha256') != photo.sha256 or data.get('mimeType') != photo.mime_type):
            raise InboxStorageError('El archivo no coincide con esta fotografía de bandeja.')
        return data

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
        data = self.metadata(photo)
        if data is None:
            raise InboxStorageError('El archivo todavía no está almacenado.')
        parents = data.get('parents') or []
        if set(parents) == {target}:
            return
        allowed = {self.folder_id, photo.drive_parent_id, getattr(photo, 'carpeta_origen_id', None), target} - {None}
        if not parents or any(parent not in allowed for parent in parents):
            raise InboxStorageError('El archivo cambió de carpeta. Revisa su almacenamiento antes de moverlo.')
        self.service.files().update(fileId=photo.drive_file_id, addParents=target,
            removeParents=','.join(parent for parent in parents if parent != target),
            fields='id,parents', supportsAllDrives=True).execute()

    def thumbnail(self, photo):
        from services.drive_media import fetch_thumbnail
        return fetch_thumbnail(self.service, photo.drive_file_id, 320)


def get_storage():
    return current_app.config.get('PHOTO_INBOX_STORAGE_ADAPTER') or DriveInboxStorage()
