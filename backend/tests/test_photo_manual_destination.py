"""Manual photo destinations coexist with labor matching without creating hours."""
import uuid
from dataclasses import replace

import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.photo_inbox import PhotoManualDestination
from models.produccion import FotoSeguimientoOrigen, RegistroTareoProduccion
from models.production_labor_intervals import ProductionLaborInterval
from test_photo_inbox import storage, INBOX
from test_production_labor_intervals import plant, payload, create
from test_photo_batches import daily_upload, identify, send


def assign(client, photo, ids, plant, **changes):
    values = {'destino_manual': True, 'ot_manual_id': ids['ot'], 'proceso_manual_id': plant['process'],
              'personal_ids': [], 'version': photo['version'], 'idempotency_key': uuid.uuid4().hex, **changes}
    return client.patch(f'{INBOX}/{photo["id"]}', json=values), values


def test_manual_without_tareo_only_publishes_after_review(app, client, ids, plant, storage):
    photo = daily_upload(client, capture='')
    result, values = assign(client, photo, ids, plant)
    assert result.status_code == 200, result.get_json()
    ready = result.get_json()['data']
    assert ready['supports_manual_destination'] and ready['destino_manual']
    assert ready['estado'] == 'LISTA' and ready['ot_id'] == ids['ot']
    assert ready['proceso_id'] == ready['proceso_manual_id'] == plant['process']
    assert ready['captura'] is None and not ready['envio_autorizado']
    assert ready['personal'] == ready['tramos'] == ready['tramos_detalle'] == []
    assert 'manualmente' in ready['motivo']
    assert client.patch(f'{INBOX}/{photo["id"]}', json=values).get_json()['data']['version'] == ready['version']
    with app.app_context():
        assert RegistroTareoProduccion.query.count() == ProductionLaborInterval.query.count() == FotoSeguimientoOrigen.query.count() == 0
    result, _ = send(client, [ready], tipo_envio='movimiento')
    assert result.status_code == 200, result.get_json()
    published = result.get_json()['data']['fotos'][0]
    assert published['estado'] == 'PUBLICADA' and published['destino_manual']
    with app.app_context():
        assert FotoSeguimientoOrigen.query.one().ot_id == ids['ot']
        assert RegistroTareoProduccion.query.count() == ProductionLaborInterval.query.count() == 0


def test_batch_manual_assignment_and_explicit_return_to_tareo(app, client, ids, plant, storage):
    photos = [daily_upload(client, color=color) for color in ('red', 'blue')]
    result, values = identify(client, photos, plant['person'], personal_ids=[],
        destino_manual=True, ot_manual_id=ids['ot'], proceso_manual_id=plant['process'])
    assert result.status_code == 200, result.get_json()
    ready = result.get_json()['data']['fotos']
    assert all(photo['destino_manual'] and photo['estado'] == 'LISTA' and not photo['tramos'] for photo in ready)
    assert [photo['version'] for photo in client.post(INBOX + '/identify', json=values).get_json()['data']['fotos']] == [2, 2]
    # Labor arrival never overwrites an explicit manual choice.
    create(client, payload(plant, ids))
    current = client.get(INBOX + '?fecha=2026-09-21').get_json()['data']['fotos']
    assert all(photo['destino_manual'] and not photo['tramos'] for photo in current)
    result, _ = identify(client, current, plant['person'], destino_manual=False)
    assert result.status_code == 200, result.get_json()
    automatic = result.get_json()['data']['fotos']
    assert all(not photo['destino_manual'] and photo['tramos'] and photo['estado'] == 'LISTA' for photo in automatic)
    with app.app_context():
        assert PhotoManualDestination.query.count() == 0
        assert ProductionLaborInterval.query.count() == 1


@pytest.mark.parametrize('changes', [
    {'ot_manual_id': None}, {'ot_manual_id': 999999},
    {'proceso_manual_id': None}, {'proceso_manual_id': 999999},
    {'destino_manual': 'true'}, {'es_material': True},
])
def test_invalid_manual_destination_is_rejected(app, client, ids, plant, storage, changes):
    result, _ = assign(client, daily_upload(client), ids, plant, **changes)
    assert result.status_code == 409, result.get_json()
    with app.app_context():
        assert PhotoManualDestination.query.count() == 0


def test_stale_manual_correction_is_rejected(app, client, ids, plant, storage):
    photo = daily_upload(client)
    assert assign(client, photo, ids, plant)[0].status_code == 200
    result, _ = assign(client, photo, ids, plant)
    assert result.status_code == 409
    assert result.get_json()['error']['code'] == 'PHOTO_VERSION_CONFLICT'


def test_changed_manual_ot_requires_another_review(app, client, ids, plant, storage):
    with app.app_context():
        order = CatalogoOT(ot='2026-MANUAL-2', descripcion='Otra OT', cliente='Cliente ficticio', estado='En Proceso')
        db.session.add(order)
        db.session.commit()
        other = order.item
    ready = assign(client, daily_upload(client), ids, plant)[0].get_json()['data']
    published = send(client, [ready])[0].get_json()['data']['fotos'][0]
    result, _ = assign(client, published, ids, plant, ot_manual_id=other)
    assert result.status_code == 200, result.get_json()
    changed = result.get_json()['data']
    assert changed['estado'] == 'LISTA' and changed['ot_id'] == other
    assert not changed['envio_autorizado'] and changed['foto_publicada_id'] is None
    with app.app_context():
        assert FotoSeguimientoOrigen.query.count() == 0
    result, _ = send(client, [changed])
    assert result.get_json()['data']['fotos'][0]['estado'] == 'PUBLICADA'


def test_older_schema_keeps_automatic_matching_available(app, client, ids, plant, storage, monkeypatch):
    from utils import schema_capabilities
    photo = daily_upload(client)
    with app.app_context():
        capabilities = schema_capabilities.get_schema_capabilities()
        db.session.execute(db.text('DROP TABLE destino_manual_fotografia_bandeja'))
        db.session.commit()
    monkeypatch.setattr(schema_capabilities, 'get_schema_capabilities', lambda: replace(capabilities, supports_photo_manual_destinations=False))
    response = client.get(INBOX + '?fecha=2026-09-21')
    assert response.status_code == 200
    assert response.get_json()['data']['fotos'][0]['supports_manual_destination'] is False
    result, _ = assign(client, photo, ids, plant)
    assert result.status_code == 409 and result.get_json()['error']['code'] == 'SCHEMA_REQUIRED'
    create(client, payload(plant, ids))
    result, _ = identify(client, [photo], plant['person'], destino_manual=False)
    assert result.status_code == 200
    assert result.get_json()['data']['fotos'][0]['estado'] == 'LISTA'
