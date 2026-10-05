"""Admin Drive day -> capture-time tareo -> durable copy, no original mutation."""
from datetime import datetime, date, timezone
import pytest
from db_config import db
from models.photo_inbox import PhotoInbox, PhotoDriveSource
from models.produccion import FotoSeguimientoOrigen
from services.photo_drive_sync import parse_folder_day
from test_photo_inbox import storage, image_bytes, INBOX
from test_photo_batches import identify, send
from test_production_labor_intervals import plant, payload, create, BASE


def external_photo(storage, *, day='2026-09-21', at=10, file_id='drive-original', color='red'):
    folder = 'manual-day-folder'
    storage.folders[folder] = {'id': folder, 'name': '21/9/2026', 'fecha': day}
    epoch = int(datetime(2026, 9, 21, at + 5, tzinfo=timezone.utc).timestamp() * 1000)
    storage.files[file_id] = {'name': f'{epoch}.png', 'content': image_bytes(color), 'mime': 'image/png', 'parent': folder}
    return file_id, folder


@pytest.mark.parametrize('name,expected', [('5/10/2026', date(2026, 10, 5)), ('5/10/26', date(2026, 10, 5)),
    ('05-10-2026', date(2026, 10, 5)), ('2026-10-05', date(2026, 10, 5)), ('31/2/2026', None), ('2026-10', None)])
def test_manual_folder_names(name, expected):
    assert parse_folder_day(name) == expected


def test_direct_drive_upload_identify_10am_then_copy_only_to_matching_ot(app, client, ids, plant, storage):
    create(client, payload(plant, ids, hora_inicio='10:00', hora_fin='12:00'))
    original, folder = external_photo(storage)
    status = client.get(INBOX + '/drive?mes=2026-09').get_json()['data']
    assert status['enabled'] and status['folders'][0]['name'] == '21/9/2026'
    result = client.post(INBOX + '/drive/sync', json={'fecha': '2026-09-21'})
    assert result.status_code == 200, result.get_json()
    assert result.get_json()['data']['imported'] == 1
    assert len(storage.files) == 1
    photo = client.get(INBOX + '?fecha=2026-09-21').get_json()['data']['fotos'][0]
    assert photo['captura'] == '2026-09-21T15:00:00+00:00'
    assert photo['tipo_envio'] == 'copia' and photo['estado'] == 'IDENTIFICAR'
    assert photo['original_url'].endswith('/drive-original/view')
    result, _ = identify(client, [photo], plant['person'])
    ready = result.get_json()['data']['fotos']
    assert ready[0]['ot_id'] == ids['ot'] and ready[0]['tramos_detalle'][0]['horas'] == '2.000'
    assert len(storage.files) == 1  # naming the worker never authorizes copying
    storage.lose_copy_reply = True
    result, values = send(client, ready)
    assert result.get_json()['data']['fotos'][0]['estado'] == 'REINTENTAR'
    copy_ids = set(storage.files) - {original}
    result = client.post(INBOX + '/send', json=values)
    assert result.get_json()['data']['fotos'][0]['estado'] == 'PUBLICADA'
    assert set(storage.files) - {original} == copy_ids
    assert storage.files[original]['parent'] == folder
    copy_id = next(iter(copy_ids))
    assert storage.files[copy_id]['content'] == storage.files[original]['content']
    assert 'FOTOGRAFIAS' in storage.files[copy_id]['parent']
    with app.app_context():
        assert FotoSeguimientoOrigen.query.one().drive_file_id == copy_id
    result = client.post(INBOX + '/drive/sync', json={'fecha': '2026-09-21'})
    assert result.get_json()['data']['imported'] == 0
    assert result.get_json()['data']['existing'] == 1


def test_changed_tareo_withdraws_copy_and_preserves_drive_original(app, client, ids, plant, storage):
    interval = create(client, payload(plant, ids, hora_inicio='10:00', hora_fin='12:00'))
    original, folder = external_photo(storage)
    client.post(INBOX + '/drive/sync', json={'fecha': '2026-09-21'})
    photo = client.get(INBOX + '?fecha=2026-09-21').get_json()['data']['fotos'][0]
    result, _ = identify(client, [photo], plant['person'])
    send(client, result.get_json()['data']['fotos'])
    result = client.post(BASE + f'/intervals/{interval["id"]}/void', json={'version': 1, 'idempotency_key': __import__('uuid').uuid4().hex})
    assert result.status_code == 200
    assert storage.files[original]['parent'] == folder
    assert all(row['parent'] == storage.folder_id for id, row in storage.files.items() if id != original)
    with app.app_context():
        assert FotoSeguimientoOrigen.query.count() == 0
        assert not PhotoInbox.query.one().envio_autorizado


def test_unknown_capture_is_not_inferred_from_folder_or_upload_time(app, client, ids, plant, storage):
    original, _ = external_photo(storage)
    storage.files[original]['name'] = 'Juan.png'
    client.post(INBOX + '/drive/sync', json={'fecha': '2026-09-21'})
    photo = client.get(INBOX + '?fecha=2026-09-21').get_json()['data']['fotos'][0]
    result, _ = identify(client, [photo], plant['person'])
    assert result.get_json()['data']['fotos'][0]['captura'] is None
    assert result.get_json()['data']['fotos'][0]['estado'] == 'REVISAR'
    assert len(storage.files) == 1


def test_create_day_reuses_manually_named_folder(app, client, ids, plant, storage):
    _, folder = external_photo(storage)
    result = client.post(INBOX + '/drive/day', json={'fecha': '2026-09-21'})
    assert result.status_code == 200 and result.get_json()['data']['id'] == folder
    assert len(storage.folders) == 1


def test_sync_is_bounded_and_does_not_reset_identification(app, client, ids, plant, storage):
    original, _ = external_photo(storage)
    client.post(INBOX + '/drive/sync', json={'fecha': '2026-09-21'})
    photo = client.get(INBOX + '?fecha=2026-09-21').get_json()['data']['fotos'][0]
    identify(client, [photo], plant['person'])
    storage.files[original]['content'] = image_bytes('blue')
    result = client.post(INBOX + '/drive/sync', json={'fecha': '2026-09-21'}).get_json()['data']
    assert result['imported'] == 0 and result['errors']
    with app.app_context():
        assert PhotoInbox.query.one().participantes[0].personal_id == plant['person']
        assert PhotoDriveSource.query.count() == 1


@pytest.mark.parametrize('endpoint', ['/drive/day', '/drive/sync'])
def test_drive_actions_reject_non_object_payload(client, ids, storage, endpoint):
    response = client.post(INBOX + endpoint, json=['invalid'])
    assert response.status_code == 409
    assert not storage.files and not storage.folders


def test_import_limit_continues_next_sync_without_duplicates(app, client, ids, plant, storage):
    for index in range(26):
        external_photo(storage, file_id=f'original-{index}', color=f'#{index:02x}0000')
    first = client.post(INBOX + '/drive/sync', json={'fecha': '2026-09-21'}).get_json()['data']
    assert first['imported'] == 25 and first['has_more']
    second = client.post(INBOX + '/drive/sync', json={'fecha': '2026-09-21'}).get_json()['data']
    assert second['imported'] == 1 and second['existing'] == 25 and not second['has_more']
    assert len(storage.files) == 26
    with app.app_context():
        assert PhotoInbox.query.count() == 26 and PhotoDriveSource.query.count() == 26
