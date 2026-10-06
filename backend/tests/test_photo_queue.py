"""La cola de fotografías se consume sola, espera al reintentar y avisa.

Antes, una foto pendiente esperaba a que alguien abriera la galería; un fallo
permanente de Drive se reintentaba cada 30 s para siempre y nadie podía saber
si había consumidor. Drive es un doble en memoria.
"""

from datetime import timedelta

import pytest

from db_config import db
from models.photo_inbox import PhotoInbox, PhotoQueueRetry, QueueConsumer
from models.produccion import utc_now
from services import photo_queue
from test_photo_inbox import INBOX, image_bytes, storage, upload  # noqa: F401
from test_production_labor_intervals import BASE, create, payload, plant  # noqa: F401


def _photo(app, photo_id):
    with app.app_context():
        photo = db.session.get(PhotoInbox, photo_id)
        retry = db.session.get(PhotoQueueRetry, photo_id)
        return photo.estado, photo.revisar_pendiente, photo.motivo, (
            None if retry is None else (retry.intentos, retry.detenida, retry.ultimo_error, retry.proximo_intento)
        )


def _failing_photo(app, client, ids, plant, storage):
    """Una foto publicada cuyo tareo cambia mientras Drive no responde."""
    interval = create(client, payload(plant, ids))
    photo = upload(client, plant['person'])
    storage.fail_move = True
    response = client.patch(BASE + f'/intervals/{interval["id"]}', json=payload(
        plant, ids, hora_inicio='10:00', hora_fin='12:00', version=1))
    assert response.status_code == 200
    return photo['id']


def test_una_foto_pendiente_se_procesa_sin_que_nadie_abra_la_galeria(app, client, ids, plant, storage):
    for color in ('red', 'blue', 'green', 'yellow', 'white'):
        upload(client, plant['person'], content=image_bytes(color))
    create(client, payload(plant, ids))  # revisa 3 al momento; 2 quedan en la cola

    with app.app_context():
        assert PhotoInbox.query.filter_by(revisar_pendiente=True).count() == 2
        assert photo_queue.drain() == {'revisadas': 2, 'fallidas': 0}
        assert PhotoInbox.query.filter_by(estado='PUBLICADA').count() == 5
        consumer = db.session.get(QueueConsumer, photo_queue.QUEUE_NAME)
        assert consumer.procesadas == 2 and consumer.ultimo_error is None


def test_connection_error_stops_retries_but_keeps_authorized_send(app, client, ids, plant, storage, monkeypatch):
    from services.photo_inbox_storage import InboxStorageConfigurationError
    from test_photo_batches import daily_upload, identify, send
    create(client, payload(plant, ids))
    photo = daily_upload(client)
    ready, _ = identify(client, [photo], plant['person'])
    def blocked(*_args):
        raise InboxStorageConfigurationError('Drive requiere conectar una cuenta con almacenamiento.')
    monkeypatch.setattr(storage, 'copy_to', blocked)
    response, _ = send(client, ready.get_json()['data']['fotos'])
    result = response.get_json()['data']['fotos'][0]
    assert result['estado'] == 'REINTENTAR' and not result['revisar_pendiente']
    assert result['envio_autorizado'] and 'conectar una cuenta' in result['motivo']
    with app.app_context():
        assert photo_queue.due_photo_ids(now=utc_now() + timedelta(days=2)) == []
        assert db.session.get(PhotoQueueRetry, photo['id']).detenida


def test_un_fallo_espera_cada_vez_mas_y_no_se_reintenta_antes(app, client, ids, plant, storage):
    photo_id = _failing_photo(app, client, ids, plant, storage)
    estado, pendiente, _motivo, retry = _photo(app, photo_id)
    assert estado == 'REINTENTAR' and pendiente
    assert retry[:3] == (1, False, 'TimeoutError')

    with app.app_context():
        # Todavía no toca: la vuelta no la toma.
        assert photo_queue.due_photo_ids() == []
        later = retry[3] + timedelta(seconds=1)
        assert photo_queue.due_photo_ids(now=later) == [photo_id]
        photo_queue.drain(now=later)
    second = _photo(app, photo_id)[3]
    assert second[0] == 2
    # La espera se cuenta desde el fallo real: 30 s tras el primero, 60 s tras el segundo.
    assert second[3] - retry[3] >= photo_queue.retry_delay(2) - photo_queue.retry_delay(1)
    assert photo_queue.retry_delay(2) == 2 * photo_queue.retry_delay(1)
    assert photo_queue.retry_delay(20) == timedelta(seconds=photo_queue.MAX_DELAY_SECONDS)


def test_tras_el_ultimo_intento_queda_detenida_y_visible(app, client, ids, plant, storage, login):
    photo_id = _failing_photo(app, client, ids, plant, storage)
    with app.app_context():
        moment = utc_now()
        # El primer fallo fue el del cambio de tareo; faltan los demás.
        for _ in range(photo_queue.MAX_ATTEMPTS - 1):
            moment += timedelta(seconds=photo_queue.MAX_DELAY_SECONDS + 1)
            photo_queue.drain(now=moment)
        # Detenida: ninguna vuelta posterior la vuelve a tomar.
        assert photo_queue.due_photo_ids(now=moment + timedelta(days=1)) == []

    estado, pendiente, motivo, retry = _photo(app, photo_id)
    assert retry[0] == photo_queue.MAX_ATTEMPTS and retry[1] is True
    assert pendiente is False
    assert f'tras {photo_queue.MAX_ATTEMPTS} intentos automáticos' in motivo

    status = login('admin').get(INBOX + '/queue').get_json()['data']
    assert status['pendientes'] == 0
    assert [item['foto_id'] for item in status['detenidas']] == [photo_id]
    assert status['consumidor']['errores'] >= 1


def test_reenviar_la_foto_le_da_otra_serie_y_un_exito_borra_el_contador(app, client, ids, plant, storage):
    photo_id = _failing_photo(app, client, ids, plant, storage)
    assert _photo(app, photo_id)[3] is not None

    storage.fail_move = False
    result = client.post(INBOX + f'/{photo_id}/retry', json={}).get_json()['data']

    assert result['estado'] != 'REINTENTAR'
    assert _photo(app, photo_id)[3] is None


def test_un_cambio_de_tareo_reanuda_una_foto_detenida(app, client, ids, plant, storage):
    photo_id = _failing_photo(app, client, ids, plant, storage)
    with app.app_context():
        retry = db.session.get(PhotoQueueRetry, photo_id)
        retry.detenida = True
        photo = db.session.get(PhotoInbox, photo_id)
        photo.revisar_pendiente = False
        db.session.commit()
        from services.photo_inbox import enqueue_person
        enqueue_person(plant['person'])
        db.session.commit()
        assert db.session.get(PhotoQueueRetry, photo_id) is None
        assert photo_queue.due_photo_ids() == [photo_id]


def test_el_consumidor_en_hilo_arranca_una_vez_y_se_detiene(app, monkeypatch):
    calls = []
    monkeypatch.setattr(photo_queue, 'drain', lambda *a, **k: calls.append(1))
    first = photo_queue.start_background_worker(app, interval=0.01)
    try:
        assert photo_queue.start_background_worker(app, interval=0.01) is first
        for _ in range(200):
            if calls:
                break
            first.join(0.01)
        assert calls
    finally:
        photo_queue.stop_background_worker()
    assert not first.is_alive()


@pytest.mark.parametrize('environ, enabled', [
    ({'APP_ENV': 'production'}, True),
    ({'APP_ENV': 'production', 'PHOTO_QUEUE_WORKER': 'off'}, False),
    ({'APP_ENV': 'test'}, False),
    ({'APP_ENV': 'development', 'PHOTO_QUEUE_WORKER': 'thread'}, True),
])
def test_el_consumidor_corre_por_omision_solo_en_produccion(environ, enabled):
    assert photo_queue.worker_enabled(environ) is enabled
