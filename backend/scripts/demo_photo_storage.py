"""In-memory photo adapter for disposable local demos and isolated tests only."""
import uuid
from services.photo_inbox_storage import InboxStorageError


class DemoPhotoStorage:
    folder_id = 'DEMO-INBOX'

    def __init__(self):
        self.files = {}
        self.fail_move = False
        self.lose_upload_reply = False
        self.lose_copy_reply = False
        self.folders = {}

    def allocate_id(self):
        return 'DEMO-' + uuid.uuid4().hex

    def day_folder(self, day):
        folder = f'DEMO-INBOX/{day:%Y-%m}/{day:%d-%m-%Y}'
        self.folders[folder] = {'id': folder, 'name': day.strftime('%d-%m-%Y'), 'fecha': day.isoformat()}
        return folder

    def ensure_day(self, day):
        matches = [f for f in self.folders.values() if f['fecha'] == day.isoformat()]
        return matches[0] if matches else self.folders[self.day_folder(day)]

    def day_folders(self, month):
        return [f for f in self.folders.values() if f['fecha'].startswith(month)]

    def children(self, parent, folders=False):
        import hashlib
        return [{'id': id, 'name': row.get('name', id), 'mimeType': row['mime'],
                 'size': len(row['content']), 'md5Checksum': hashlib.md5(row['content']).hexdigest(),
                 'parents': [parent], 'appProperties': {'tsm_photo_copy': row['token']} if row.get('copy') else {}}
                for id, row in self.files.items() if row['parent'] == parent]

    def read_original(self, file_id):
        return self.files[file_id]['content']

    def metadata(self, photo, *, target=None):
        data = self.files.get(photo.drive_file_id)
        from models.photo_inbox import drive_source
        source = drive_source(photo)
        if source and source.importada:
            import hashlib
            from models.photo_delivery import delivery_mode
            allowed = {photo.carpeta_origen_id}
            if delivery_mode(photo, source) == 'movimiento':
                allowed.update({photo.drive_parent_id, target, data.get('move_target') if data else None})
            if data and data['parent'] in allowed and hashlib.md5(data['content']).hexdigest() == source.md5:
                return data
            raise InboxStorageError('Original distinto.')
        if data and (data['token'] != photo.token or data['sha256'] != photo.sha256):
            raise InboxStorageError('Archivo distinto.')
        return data

    def put(self, photo, content):
        if self.metadata(photo):
            return
        self.files[photo.drive_file_id] = {'token': photo.token, 'sha256': photo.sha256,
            'content': content, 'mime': photo.mime_type, 'parent': getattr(photo, 'carpeta_origen_id', None) or self.folder_id}
        if self.lose_upload_reply:
            self.lose_upload_reply = False
            raise TimeoutError('Simulated lost upload reply')

    def destination(self, order):
        return f'DEMO-OT-{order.item}-FOTOGRAFIAS'

    def move(self, photo, target):
        if self.fail_move:
            raise TimeoutError('Simulated storage outage')
        data = self.metadata(photo, target=target)
        if not data or data['parent'] not in {self.folder_id, photo.drive_parent_id, getattr(photo, 'carpeta_origen_id', None), target, data.get('move_target')}:
            raise InboxStorageError('Carpeta inesperada.')
        data['parent'] = target
        data['move_target'] = target
        if getattr(self, 'lose_move_reply', False):
            self.lose_move_reply = False
            raise TimeoutError('Simulated lost move reply')

    def has_copy(self, photo):
        from models.photo_inbox import drive_source
        source = drive_source(photo)
        return bool(source and source.copia_drive_id in self.files)

    def thumbnail(self, photo, size=320):
        data = self.metadata(photo)
        return data['content'], data['mime']

    def copy_to(self, photo, target):
        from models.photo_inbox import drive_source
        if self.fail_move:
            raise TimeoutError('Simulated storage outage')
        source = drive_source(photo)
        original = self.metadata(photo)
        if source.copia_drive_id not in self.files:
            self.files[source.copia_drive_id] = {**original, 'parent': target, 'copy': True, 'token': photo.token, 'sha256': photo.sha256}
        self.files[source.copia_drive_id]['parent'] = target
        if self.lose_copy_reply:
            self.lose_copy_reply = False
            raise TimeoutError('Simulated lost copy reply')
        source.copia_parent_id = target
        return source.copia_drive_id

    def withdraw_copy(self, photo):
        from models.photo_inbox import drive_source
        source = drive_source(photo)
        if source.copia_drive_id in self.files:
            if self.fail_move:
                raise TimeoutError('Simulated storage outage')
            self.files[source.copia_drive_id]['parent'] = self.folder_id
            source.copia_parent_id = self.folder_id
