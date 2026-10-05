"""Photographs meet real intervals in either arrival order; Drive is a fake."""
import io
import uuid
from decimal import Decimal
from datetime import date
import pytest
from PIL import Image

from db_config import db
from models.photo_inbox import PhotoInbox, PhotoInboxChange
from models.produccion import FotoSeguimientoOrigen, PersonalProduccion
from models.catalogo_ot import CatalogoOT
from services.photo_inbox import suspend_publications
from services.production_labor_service import labor_metrics
from scripts.demo_photo_storage import DemoPhotoStorage
from test_production_labor_intervals import plant, payload, create, BASE

INBOX = '/api/v1/production/photo-inbox'


@pytest.fixture()
def storage(app, plant, ids):
    # Photo handling belongs to the administrator; the plant role keeps tareo.
    with app.app_context():
        from models.usuario import RolSistema, Usuario
        db.session.get(Usuario, ids['users']['editor']).roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        db.session.commit()
    adapter = DemoPhotoStorage()
    app.config['PHOTO_INBOX_STORAGE_ADAPTER'] = adapter
    yield adapter
    app.config.pop('PHOTO_INBOX_STORAGE_ADAPTER', None)


def test_plant_keeps_tareo_but_cannot_open_or_change_photo_inbox(app, client, ids, plant):
    assert client.get(BASE + '/roster').status_code == 200
    assert client.get(BASE + '/daily?fecha=2026-09-21').status_code == 200
    for path in ('?fecha=2026-09-21', '/calendar?mes=2026-09', '/1/thumbnail', '/queue', '/drive?mes=2026-09'):
        assert client.get(INBOX + path).status_code == 403
    for path in ('', '/identify', '/send', '/1/retry', '/drive/day', '/drive/sync'):
        assert client.post(INBOX + path, json={}).status_code == 403
    assert client.patch(INBOX + '/1', json={}).status_code == 403
    assert create(client, payload(plant, ids))['hora_inicio'] == '08:00'


def image_bytes(color='white'):
    stream = io.BytesIO()
    Image.new('RGB', (32, 32), color).save(stream, 'PNG')
    return stream.getvalue()


def upload(client, person, *, capture='2026-09-21T09:00:00', key=None, content=None, name='ejemplo.png'):
    import json
    response = client.post(INBOX, data={
        'file': (io.BytesIO(content or image_bytes()), name),
        'personal_ids': json.dumps(person if isinstance(person, list) else [person]),
        'captura': capture or '', 'idempotency_key': key or uuid.uuid4().hex,
    })
    assert response.status_code in (201, 202), response.get_json()
    return response.get_json()['data']


@pytest.mark.parametrize('photo_first', [True, False])
def test_either_arrival_order_publishes_once(app, client, ids, plant, storage, photo_first):
    if photo_first:
        photo = upload(client, plant['person'])
        assert photo['estado'] == 'PENDIENTE'
    create(client, payload(plant, ids))
    if not photo_first:
        photo = upload(client, plant['person'])
    current = client.get(INBOX + '?fecha=2026-09-21').get_json()['data']['fotos'][0]
    assert current['estado'] == 'PUBLICADA'
    assert current['ot_id'] == ids['ot']
    assert current['captura'] == '2026-09-21T14:00:00+00:00'
    assert 'costo' not in str(current) and 'jornal' not in str(current)
    duplicate = upload(client, plant['person'])
    assert duplicate['id'] == photo['id']
    client.post(INBOX + f'/{photo["id"]}/retry', json={})
    with app.app_context():
        assert PhotoInbox.query.count() == 1
        assert FotoSeguimientoOrigen.query.count() == 1
        assert labor_metrics(order_id=ids['ot'])['man_hours'] == Decimal('2.000')
    assert len(storage.files) == 1


def test_lost_upload_reply_recovers_reserved_file_id(app, client, ids, plant, storage):
    create(client, payload(plant, ids))
    storage.lose_upload_reply = True
    key = uuid.uuid4().hex
    pending = upload(client, plant['person'], key=key)
    assert pending['estado'] == 'ALMACENAMIENTO' and not pending['almacenada']
    recovered = upload(client, plant['person'], key=key)
    assert recovered['id'] == pending['id'] and recovered['estado'] == 'PUBLICADA'
    assert len(storage.files) == 1


def test_correction_retracts_publication_and_retry_does_not_duplicate(app, client, ids, plant, storage):
    interval = create(client, payload(plant, ids))
    photo = upload(client, plant['person'])
    storage.fail_move = True
    response = client.patch(BASE + f'/intervals/{interval["id"]}', json=payload(
        plant, ids, hora_inicio='10:00', hora_fin='12:00', version=1))
    assert response.status_code == 200
    with app.app_context():
        assert labor_metrics(order_id=ids['ot'])['man_hours'] == Decimal('2.000')
        pending = db.session.get(PhotoInbox, photo['id'])
        assert pending.estado == 'REINTENTAR' and pending.revisar_pendiente
        assert FotoSeguimientoOrigen.query.count() == 1
    storage.fail_move = False
    result = client.post(INBOX + f'/{photo["id"]}/retry', json={}).get_json()['data']
    assert result['estado'] == 'PENDIENTE' and result['ot_id'] is None
    with app.app_context():
        assert FotoSeguimientoOrigen.query.count() == 0
        assert PhotoInboxChange.query.filter_by(foto_id=photo['id']).count() >= 4


def test_edit_time_uses_manual_clock_and_version(app, client, ids, plant, storage):
    create(client, payload(plant, ids))
    photo = upload(client, plant['person'], capture=None)
    assert photo['estado'] == 'REVISAR'
    values = {'personal_ids': [plant['person']], 'captura': '2026-09-21T09:00:00',
        'version': 1, 'idempotency_key': uuid.uuid4().hex}
    response = client.patch(INBOX + f'/{photo["id"]}', json=values)
    assert response.status_code == 200, response.get_json()
    current = response.get_json()['data']
    assert current['estado'] == 'PUBLICADA' and current['version'] == 2
    assert current['origen_captura'] == 'manual'
    assert client.patch(INBOX + f'/{photo["id"]}', json=values).status_code == 200
    stale = client.patch(INBOX + f'/{photo["id"]}', json={**values, 'idempotency_key': uuid.uuid4().hex})
    assert stale.get_json()['error']['code'] == 'PHOTO_VERSION_CONFLICT'


def test_boundary_belongs_to_next_interval_and_void_retracts(app, client, ids, plant, storage):
    create(client, payload(plant, ids))
    second = create(client, payload(plant, ids, hora_inicio='10:00', hora_fin='12:00'))
    photo = upload(client, plant['person'], capture='2026-09-21T10:00:00')
    with app.app_context():
        assert db.session.get(PhotoInbox, photo['id']).tramos[0]['tramo_id'] == second['id']
    response = client.post(BASE + f'/intervals/{second["id"]}/void', json={
        'version': 1, 'idempotency_key': uuid.uuid4().hex})
    assert response.status_code == 200
    result = client.get(INBOX + '?fecha=2026-09-21').get_json()['data']['fotos'][0]
    assert result['estado'] == 'PENDIENTE'


def test_all_people_need_same_destination(app, client, ids, plant, storage):
    with app.app_context():
        second = PersonalProduccion(nombre='Otra persona', nombre_clave='otra persona',
            puesto_principal_id=plant['position'], jornal_actual=Decimal('80'), horas_base_jornal=Decimal('8'), activo=True)
        other = CatalogoOT(ot='DEMO-OT-2', cliente='Ficticio', descripcion='Ejemplo',
            fecha_iniciado=date(2026, 9, 1), fecha_termino=date(2026, 10, 1), estado='En Proceso')
        db.session.add_all([second, other]); db.session.commit()
        second_id, other_id = second.id, other.item
    create(client, payload(plant, ids))
    photo = upload(client, [plant['person'], second_id])
    assert photo['estado'] == 'PENDIENTE'
    interval = create(client, payload(plant, ids, personal_id=second_id, ot_id=other_id))
    result = client.get(INBOX + '?fecha=2026-09-21').get_json()['data']['fotos'][0]
    assert result['estado'] == 'REVISAR' and result['foto_publicada_id'] is None
    client.patch(BASE + f'/intervals/{interval["id"]}', json=payload(plant, ids, personal_id=second_id, version=1))
    result = client.get(INBOX + '?fecha=2026-09-21').get_json()['data']['fotos'][0]
    assert result['estado'] == 'PUBLICADA'
    with app.app_context():
        assert len(db.session.get(PhotoInbox, photo['id']).tramos) == 2
        assert FotoSeguimientoOrigen.query.count() == 1


def test_manual_withdrawal_stays_withdrawn(app, client, ids, plant, storage):
    interval = create(client, payload(plant, ids))
    photo = upload(client, plant['person'])
    with app.app_context():
        published = db.session.get(FotoSeguimientoOrigen, photo['foto_publicada_id'])
        suspend_publications([published], ids['users']['editor'])
        db.session.delete(published); db.session.commit()
    client.patch(BASE + f'/intervals/{interval["id"]}', json=payload(plant, ids, version=1, hora_fin='11:00', horas_trabajadas='3'))
    result = client.post(INBOX + f'/{photo["id"]}/retry', json={}).get_json()['data']
    assert result['estado'] == 'RETIRADA'
    with app.app_context():
        assert FotoSeguimientoOrigen.query.count() == 0


def test_invalid_bytes_and_permission_are_rejected(app, client, ids, plant, storage, login):
    response = client.post(INBOX, data={'file': (io.BytesIO(b'fake image'), 'a.png'),
        'personal_ids': f'[{plant["person"]}]', 'idempotency_key': uuid.uuid4().hex})
    assert response.status_code == 409
    with app.app_context():
        from models.usuario import RolSistema, Usuario
        denied = RolSistema(clave='sin-permisos-foto', nombre='Sin permisos de fotografía', activo=True)
        db.session.add(denied)
        db.session.get(Usuario, ids['users']['viewer']).roles = [denied]
        db.session.commit()
    login('viewer')
    assert client.get(INBOX + '?fecha=2026-09-21').status_code == 403
    assert client.post(INBOX + '/1/retry', json={}).status_code == 403
    assert not storage.files


def test_timestamp_name_recovers_capture_and_manual_overrides():
    from services.photo_inbox import inspect_image
    _, capture, source = inspect_image('1789995600000.png', image_bytes())
    assert source == 'timestamp' and capture is not None
    _, manual, source = inspect_image('1789995600000.png', image_bytes(), '2026-09-21T09:30:00')
    assert source == 'manual' and manual.isoformat() == '2026-09-21T14:30:00'


def test_queue_drains_photos_beyond_synchronous_batch(app, client, ids, plant, storage):
    for color in ('red', 'blue', 'green', 'yellow', 'white'):
        upload(client, plant['person'], content=image_bytes(color))
    create(client, payload(plant, ids))
    with app.app_context():
        assert PhotoInbox.query.filter_by(estado='PUBLICADA').count() == 3
        from scripts.reconcile_photo_inbox import drain_batch
        assert drain_batch() == 2
        assert PhotoInbox.query.filter_by(estado='PUBLICADA').count() == 5
        assert not PhotoInbox.query.filter_by(revisar_pendiente=True).count()


def test_overnight_capture_joins_previous_day_interval(app, client, ids, plant, storage):
    create(client, payload(plant, ids, hora_inicio='22:00', hora_fin='02:00',
        fin_dia_siguiente=True, horas_trabajadas='4'))
    photo = upload(client, plant['person'], capture='2026-09-22T01:00:00')
    assert photo['estado'] == 'PUBLICADA'
    rows = client.get(INBOX + '?fecha=2026-09-22').get_json()['data']['fotos']
    assert rows[0]['id'] == photo['id']


def test_photos_follow_explicit_interval_lots_without_creating_more_hours(app, client, ids, plant, storage):
    from models.produccion import PackingList
    with app.app_context():
        lot = PackingList(ot_id=ids['ot'], nombre='Mástil M02', orden=1)
        db.session.add(lot); db.session.commit(); lot_id = lot.id
    create(client, payload(plant, ids, packing_list_id=ids['packing_list']))
    create(client, payload(plant, ids, packing_list_id=lot_id, hora_inicio='10:00', hora_fin='12:00'))
    first = upload(client, plant['person'], capture='2026-09-21T09:00:00', content=image_bytes('red'))
    second = upload(client, plant['person'], capture='2026-09-21T10:00:00', content=image_bytes('blue'))
    assert first['packing_list_id'] == ids['packing_list']
    assert second['packing_list_id'] == lot_id
    assert first['packing_list_id'] != second['packing_list_id']
    with app.app_context():
        assert labor_metrics(order_id=ids['ot'])['man_hours'] == Decimal('4.000')


def test_a_photo_does_not_guess_a_lot_from_the_order(app, client, ids, plant, storage):
    create(client, payload(plant, ids))
    photo = upload(client, plant['person'])
    assert photo['ot_id'] == ids['ot'] and photo['estado'] == 'PUBLICADA'
    assert photo['packing_list_id'] is None
