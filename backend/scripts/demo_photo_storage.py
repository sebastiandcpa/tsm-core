"""In-memory photo adapter for disposable local demos and isolated tests only."""
import uuid
from services.photo_inbox_storage import InboxStorageError


class DemoPhotoStorage:
    folder_id = 'DEMO-INBOX'

    def __init__(self):
        self.files = {}
        self.fail_move = False
        self.lose_upload_reply = False

    def allocate_id(self):
        return 'DEMO-' + uuid.uuid4().hex

    def day_folder(self, day):
        return f'DEMO-INBOX/{day:%Y-%m}/{day:%d-%m-%Y}'

    def metadata(self, photo):
        data = self.files.get(photo.drive_file_id)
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
        data = self.metadata(photo)
        if not data or data['parent'] not in {self.folder_id, photo.drive_parent_id, getattr(photo, 'carpeta_origen_id', None), target}:
            raise InboxStorageError('Carpeta inesperada.')
        data['parent'] = target

    def thumbnail(self, photo):
        data = self.metadata(photo)
        return data['content'], data['mime']
