"""Move the same Drive file, recover lost replies and ignore uploaded backups."""
from unittest.mock import patch
from db_config import db
from models.photo_inbox import PhotoInbox
from models.photo_delivery import PhotoDelivery, PhotoDayBackup
from models.produccion import FotoSeguimientoOrigen
from test_photo_inbox import storage, INBOX
from test_photo_batches import identify, send
from test_photo_drive_sync import external_photo
from test_production_labor_intervals import plant, payload, create, BASE


def ready_photo(client, ids, plant, storage):
    create(client, payload(plant, ids, hora_inicio='10:00', hora_fin='12:00'))
    original, folder = external_photo(storage)
    client.post(INBOX+'/drive/sync',json={'fecha':'2026-09-21'})
    photo = client.get(INBOX+'?fecha=2026-09-21').get_json()['data']['fotos'][0]
    result, _ = identify(client, [photo], plant['person'])
    return original, folder, result.get_json()['data']['fotos']


def test_move_publishes_original_id_and_reuploaded_backup_is_never_sent(app, client, ids, plant, storage):
    original, folder, ready = ready_photo(client, ids, plant, storage)
    response, values = send(client, ready, tipo_envio='movimiento')
    result = response.get_json()['data']['fotos'][0]
    assert result['estado'] == 'PUBLICADA' and result['tipo_envio'] == 'movimiento'
    assert set(storage.files) == {original}
    assert storage.files[original]['parent'] != folder
    with app.app_context():
        assert FotoSeguimientoOrigen.query.one().drive_file_id == original
        assert PhotoDelivery.query.one().modo == 'movimiento'
    assert client.post(INBOX+'/send',json=values).status_code == 200
    storage.files['new-backup-id'] = {**storage.files[original], 'parent':folder}
    result = client.post(INBOX+'/drive/sync',json={'fecha':'2026-09-21'}).get_json()['data']
    assert result['backups'] == 1 and result['imported'] == 0 and not result['errors']
    with patch.object(storage, 'read_original', side_effect=AssertionError('Backup already verified')):
        result = client.post(INBOX+'/drive/sync',json={'fecha':'2026-09-21'}).get_json()['data']
    assert result['backups'] == 1 and not result['errors']
    with app.app_context():
        assert PhotoInbox.query.count() == 1 and PhotoDayBackup.query.count() == 1
        assert FotoSeguimientoOrigen.query.count() == 1


def test_lost_move_reply_then_changed_tareo_returns_original_to_day(app, client, ids, plant, storage):
    original, folder, ready = ready_photo(client, ids, plant, storage)
    storage.lose_move_reply = True
    response, _ = send(client, ready, tipo_envio='movimiento')
    assert response.get_json()['data']['fotos'][0]['estado'] == 'REINTENTAR'
    assert storage.files[original]['parent'] != folder
    with app.app_context():
        from models.production_labor_intervals import ProductionLaborInterval
        interval = ProductionLaborInterval.query.one()
        interval_id, version = interval.id, interval.version
    response = client.post(BASE+f'/intervals/{interval_id}/void',json={'version':version,'idempotency_key':__import__('uuid').uuid4().hex})
    assert response.status_code == 200
    assert storage.files[original]['parent'] == folder
    with app.app_context():
        assert not PhotoInbox.query.one().envio_autorizado
        assert FotoSeguimientoOrigen.query.count() == 0


def test_lost_move_reply_is_idempotent_on_explicit_retry(app, client, ids, plant, storage):
    original, folder, ready = ready_photo(client, ids, plant, storage)
    storage.lose_move_reply = True
    response, values = send(client, ready, tipo_envio='movimiento')
    assert response.get_json()['data']['fotos'][0]['estado'] == 'REINTENTAR'
    result = client.post(INBOX+'/send',json=values).get_json()['data']['fotos'][0]
    assert result['estado'] == 'PUBLICADA'
    assert len(storage.files) == 1
    with app.app_context():
        assert FotoSeguimientoOrigen.query.one().drive_file_id == original


def test_existing_copy_from_lost_reply_blocks_mode_switch(app, client, ids, plant, storage):
    original, folder, ready = ready_photo(client, ids, plant, storage)
    storage.lose_copy_reply = True
    response, _ = send(client, ready)
    pending = response.get_json()['data']['fotos']
    response, _ = send(client, pending, tipo_envio='movimiento')
    assert response.status_code == 409
    assert storage.files[original]['parent'] == folder and len(storage.files) == 2
