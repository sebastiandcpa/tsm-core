"""Ownership and fixed IDs are checked before any Drive mutation."""
from types import SimpleNamespace
from unittest.mock import MagicMock
import pytest
from services.photo_inbox_storage import DriveInboxStorage, InboxStorageError


def adapter():
    storage = DriveInboxStorage.__new__(DriveInboxStorage)
    storage.folder_id = 'inbox'
    storage.service = MagicMock()
    storage._movement_service = storage.service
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


def test_root_listing_paginates_and_uses_only_known_day_descendants():
    storage, _, files = adapter()
    files.list.return_value.execute.side_effect = [
        {'files': [{'id': 'manual', 'name': '5/10/2026'}], 'nextPageToken': 'page-2'},
        {'files': [{'id': 'month', 'name': '2026-10'}, {'id': 'other', 'name': '2026-09'}]},
        {'files': [{'id': 'nested', 'name': '06-10-2026'}, {'id': 'invalid', 'name': 'junk'}]},
    ]
    assert [f['id'] for f in storage.day_folders('2026-10')] == ['manual', 'nested']
    calls = files.list.call_args_list
    assert "'inbox' in parents" in calls[0].kwargs['q']
    assert calls[1].kwargs['pageToken'] == 'page-2'
    assert "'month' in parents" in calls[2].kwargs['q']
    assert files.list.call_count == 3


def test_foreign_reserved_copy_is_never_replaced_or_moved():
    storage, photo, files = adapter()
    source = SimpleNamespace(copia_drive_id='copy-reserved', copia_parent_id=None)
    files.get.return_value.execute.return_value = {'id': 'copy-reserved', 'parents': ['ot'], 'appProperties': {'tsm_photo_copy': 'foreign'}}
    with pytest.raises(InboxStorageError, match='pertenece'):
        storage._copy_metadata(photo, source)
    files.update.assert_not_called()
    files.create.assert_not_called()


def test_lost_copy_reply_reuses_owned_reserved_id_without_download_or_create(monkeypatch):
    storage, photo, files = adapter()
    source = SimpleNamespace(copia_drive_id='copy-reserved', copia_parent_id=None)
    monkeypatch.setattr('models.photo_inbox.drive_source', lambda p: source)
    storage.metadata = MagicMock(return_value={'parents': ['day-folder']})
    storage.read_original = MagicMock()
    files.get.return_value.execute.return_value = {'id': 'copy-reserved', 'mimeType': photo.mime_type, 'parents': ['ot'], 'appProperties': {'tsm_photo_copy': photo.token, 'sha256': photo.sha256, 'source': photo.drive_file_id, 'tsm_copy_target': 'ot'}}
    assert storage.copy_to(photo, 'ot') == 'copy-reserved'
    assert source.copia_parent_id == 'ot'
    storage.read_original.assert_not_called()
    files.create.assert_not_called()
    files.update.assert_not_called()


def test_quota_error_reports_connection_requirement_without_exposing_google_details():
    from googleapiclient.errors import HttpError
    from services.photo_inbox_storage import publication_error, InboxStorageConfigurationError
    error = HttpError(SimpleNamespace(status=403, reason='quota'),
        b'{"error":{"errors":[{"reason":"storageQuotaExceeded"}],"message":"private details"}}')
    result = publication_error(error)
    assert isinstance(result, InboxStorageConfigurationError)
    assert 'Mi unidad' in str(result) and 'private details' not in str(result)
    transient = HttpError(SimpleNamespace(status=503, reason='unavailable'), b'{}')
    assert publication_error(transient) is transient


def test_imported_movement_only_updates_parents_and_verifies_lost_reply_tags(app, monkeypatch):
    storage, photo, files = adapter()
    movement = MagicMock()
    movement_files = movement.files.return_value
    storage._movement_service = None
    monkeypatch.setattr('controllers.reporte_fotografico_controller.get_drive_movement_service', lambda: movement)
    photo.id = 7
    photo.carpeta_origen_id = 'day-folder'
    photo.drive_parent_id = 'day-folder'
    source = SimpleNamespace(importada=True, md5='md5-original')
    monkeypatch.setattr('models.photo_inbox.drive_source', lambda _p: source)
    monkeypatch.setattr('models.photo_delivery.delivery_mode', lambda *_: 'movimiento')
    original = {'id':photo.drive_file_id,'mimeType':photo.mime_type,'md5Checksum':source.md5,
        'parents':['day-folder'],'appProperties':{}}
    tagged = {**original,'parents':['ot-folder'],'appProperties':{'tsm_photo_move':photo.token,
        'sha256':photo.sha256,'tsm_move_origin':'day-folder','tsm_move_target':'ot-folder'}}
    with app.app_context():
        files.get.return_value.execute.side_effect = [original, tagged]
        storage.move(photo,'ot-folder')
        assert movement_files.update.call_args.kwargs['addParents'] == 'ot-folder'
        assert movement_files.update.call_args.kwargs['removeParents'] == 'day-folder'
        files.create.assert_not_called()
        files.update.assert_not_called()
        movement_files.create.assert_not_called()
        # Database still has the day parent after a lost external reply.
        files.get.return_value.execute.side_effect = [tagged, original]
        storage.move(photo,'day-folder')
        assert movement_files.update.call_args.kwargs['removeParents'] == 'ot-folder'
        unknown = {**tagged,'parents':['outside']}
        files.get.return_value.execute.side_effect = [unknown]
        with pytest.raises(InboxStorageError):
            storage.move(photo,'day-folder')
