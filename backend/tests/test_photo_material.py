"""Material is a manual OT assignment, never invented labor evidence."""
import uuid
from dataclasses import replace

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.photo_inbox import PhotoInbox, PhotoMaterialDestination
from models.produccion import FotoSeguimientoOrigen
from models.production_labor_intervals import ProductionLaborInterval
from test_photo_inbox import storage, INBOX
from test_production_labor_intervals import plant, payload, create
from test_photo_batches import daily_upload, identify, send


def classify(client, photo, order_id, **changes):
    values = {'personal_ids': [], 'es_material': True, 'ot_material_id': order_id,
              'version': photo['version'], 'idempotency_key': uuid.uuid4().hex, **changes}
    return client.patch(INBOX + f'/{photo["id"]}', json=values), values


def test_material_without_people_clock_or_tareo_copies_only_after_approval(app, client, ids, plant, storage):
    photo = daily_upload(client, capture='')
    original = next(iter(storage.files))
    result, values = classify(client, photo, ids['ot'])
    assert result.status_code == 200, result.get_json()
    ready = result.get_json()['data']
    assert ready['es_material'] and ready['ot_material_id'] == ids['ot']
    assert ready['estado'] == 'LISTA' and ready['proceso'] is None
    assert ready['personal'] == ready['tramos'] == ready['tramos_detalle'] == []
    assert ready['captura'] is None and not ready['envio_autorizado']
    assert set(storage.files) == {original}
    assert client.patch(INBOX + f'/{photo["id"]}', json=values).get_json()['data']['version'] == ready['version']
    with app.app_context():
        assert ProductionLaborInterval.query.count() == FotoSeguimientoOrigen.query.count() == 0
    storage.lose_copy_reply = True
    result, approval = send(client, [ready])
    assert result.status_code == 200
    assert result.get_json()['data']['fotos'][0]['estado'] == 'REINTENTAR'
    copy_ids = set(storage.files) - {original}
    assert len(copy_ids) == 1
    result = client.post(INBOX + '/send', json=approval)
    published = result.get_json()['data']['fotos'][0]
    assert published['estado'] == 'PUBLICADA' and published['es_material']
    assert set(storage.files) - {original} == copy_ids
    assert 'FOTOGRAFIAS' not in storage.files[original]['parent']
    with app.app_context():
        assert FotoSeguimientoOrigen.query.one().drive_file_id == next(iter(copy_ids))
        assert ProductionLaborInterval.query.count() == 0


def test_material_validation_stale_version_and_worker_conversion(app, client, ids, plant, storage):
    photo = daily_upload(client)
    for changes in ({'ot_material_id': None}, {'ot_material_id': 999999},
                    {'es_material': 'true'}, {'personal_ids': [plant['person']]}):
        result, _ = classify(client, photo, ids['ot'], **changes)
        assert result.status_code == 409, result.get_json()
    result, _ = classify(client, photo, ids['ot'])
    ready = result.get_json()['data']
    stale, _ = classify(client, photo, ids['ot'])
    assert stale.status_code == 409
    assert identify(client, [ready], plant['person'])[0].status_code == 409
    create(client, payload(plant, ids))
    result = client.patch(INBOX + f'/{photo["id"]}', json={
        'es_material': False, 'personal_ids': [plant['person']], 'version': ready['version'],
        'idempotency_key': uuid.uuid4().hex})
    assert result.status_code == 200, result.get_json()
    normal = result.get_json()['data']
    assert not normal['es_material'] and normal['ot_material_id'] is None
    assert normal['estado'] == 'LISTA' and normal['tramos'] and normal['proceso']
    with app.app_context():
        assert PhotoMaterialDestination.query.count() == 0


def test_changing_material_ot_withdraws_old_copy_and_requires_new_send(app, client, ids, plant, storage):
    with app.app_context():
        order = CatalogoOT(ot='2026-MATERIAL-2', descripcion='Otra OT', cliente='Cliente ficticio', estado='En Proceso')
        db.session.add(order)
        db.session.commit()
        other = order.item
    photo = classify(client, daily_upload(client), ids['ot'])[0].get_json()['data']
    published = send(client, [photo])[0].get_json()['data']['fotos'][0]
    result, _ = classify(client, published, other)
    assert result.status_code == 200, result.get_json()
    ready = result.get_json()['data']
    assert ready['estado'] == 'LISTA' and ready['ot_id'] == other
    assert not ready['foto_publicada_id'] and not ready['envio_autorizado']
    with app.app_context():
        assert FotoSeguimientoOrigen.query.count() == 0
    assert send(client, [ready])[0].get_json()['data']['fotos'][0]['estado'] == 'PUBLICADA'
    with app.app_context():
        assert FotoSeguimientoOrigen.query.one().ot_id == other


def test_0088_does_not_query_optional_material_table(app, client, ids, plant, storage, monkeypatch):
    from utils import schema_capabilities
    photo = daily_upload(client)
    with app.app_context():
        capabilities = schema_capabilities.get_schema_capabilities()
        db.session.execute(db.text('DROP TABLE destino_material_fotografia_bandeja'))
        db.session.commit()
    monkeypatch.setattr(schema_capabilities, 'get_schema_capabilities', lambda: replace(capabilities, supports_photo_material_destinations=False))
    result = client.get(INBOX + '?fecha=2026-09-21')
    assert result.status_code == 200
    assert result.get_json()['data']['fotos'][0]['supports_material'] is False
    result, _ = classify(client, photo, ids['ot'])
    assert result.status_code == 409 and result.get_json()['error']['code'] == 'SCHEMA_REQUIRED'
