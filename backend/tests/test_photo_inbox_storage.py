"""Ownership and fixed IDs are checked before any Drive mutation."""
from types import SimpleNamespace
from unittest.mock import MagicMock
import pytest
from services.photo_inbox_storage import DriveInboxStorage, InboxStorageError


def adapter():
    storage = DriveInboxStorage.__new__(DriveInboxStorage)
    storage.folder_id = 'inbox'
    storage.service = MagicMock()
    photo = SimpleNamespace(drive_file_id='reserved-id', token='own-token', sha256='own-sha', mime_type='image/png', nombre='photo.png', drive_parent_id='inbox')
    return storage, photo, storage.service.files.return_value


def test_unowned_metadata_cannot_be_uploaded_or_moved():
    storage, photo, files = adapter()
    files.get.return_value.execute.return_value = {'id': 'reserved-id', 'mimeType': 'image/png', 'parents': ['inbox'], 'appProperties': {'tsm_photo': 'other-token', 'sha256': 'own-sha'}}
    with pytest.raises(InboxStorageError):
        storage.put(photo, b'bytes')
    with pytest.raises(InboxStorageError):
        storage.move(photo, 'ot-photos')
    files.create.assert_not_called()
    files.update.assert_not_called()


def test_owned_file_in_unknown_folder_is_not_moved():
    storage, photo, files = adapter()
    files.get.return_value.execute.return_value = {'id': 'reserved-id', 'mimeType': 'image/png', 'parents': ['unexpected'], 'appProperties': {'tsm_photo': photo.token, 'sha256': photo.sha256}}
    with pytest.raises(InboxStorageError, match='carpeta'):
        storage.move(photo, 'ot-photos')
    files.update.assert_not_called()


def test_create_uses_reserved_id_and_replay_does_not_upload_again():
    from googleapiclient.errors import HttpError
    storage, photo, files = adapter()
    missing = HttpError(SimpleNamespace(status=404, reason='missing'), b'{}')
    files.get.return_value.execute.side_effect = [missing, {'id': photo.drive_file_id, 'mimeType': photo.mime_type, 'parents': ['inbox'], 'appProperties': {'tsm_photo': photo.token, 'sha256': photo.sha256}}]
    storage.put(photo, b'bytes')
    storage.put(photo, b'bytes')
    assert files.create.call_count == 1
    assert files.create.call_args.kwargs['body']['id'] == 'reserved-id'


def test_daily_folder_is_scoped_to_root_and_upload_uses_reserved_day_parent(app):
    from datetime import date
    storage, photo, files = adapter()
    with app.app_context():
        files.list.return_value.execute.side_effect = [
            {'files': [{'id': 'month-folder'}]}, {'files': [{'id': 'day-folder'}]},
        ]
        assert storage.day_folder(date(2026, 9, 30)) == 'day-folder'
        calls = files.list.call_args_list
        assert "'inbox' in parents" in calls[0].kwargs['q']
        assert "name = '2026-09'" in calls[0].kwargs['q']
        assert "'month-folder' in parents" in calls[1].kwargs['q']
        assert "name = '30-09-2026'" in calls[1].kwargs['q']
        from googleapiclient.errors import HttpError
        files.get.return_value.execute.side_effect = HttpError(SimpleNamespace(status=404, reason='missing'), b'{}')
        photo.carpeta_origen_id = 'day-folder'
        storage.put(photo, b'bytes')
        assert files.create.call_args.kwargs['body']['parents'] == ['day-folder']
