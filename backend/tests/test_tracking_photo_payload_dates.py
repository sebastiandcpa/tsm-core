"""What the OT workspace actually sends the browser for each photograph.

The unit rules live in ``test_photo_dates``; this pins the contract the gallery
consumes, through the real endpoint, so a serializer change cannot quietly put
the naive strings back.
"""

from datetime import datetime, timedelta, timezone

from db_config import db
from models.produccion import FotoSeguimiento


LIMA = timezone(timedelta(hours=-5))

#: One photograph named by the Timestamp camera app, one by Drive. Both were
#: published in the same September minute.
PUBLISHED_AT = datetime(2026, 9, 8, 20, 26, 0)


def _publish(app, ids, names):
    with app.app_context():
        for order, name in enumerate(names):
            db.session.add(FotoSeguimiento(
                ot_id=ids['ot'],
                drive_file_id=f'drive-{order}',
                nombre=name,
                orden=order,
                actualizado_por_id=ids['users']['admin'],
                fecha_actualizacion=PUBLISHED_AT,
            ))
        db.session.commit()


def _grant_reader(app, ids):
    """El lector «viewer» con un rol de consulta que incluye ``photos.view``.

    El usuario heredado se sincroniza con Producción Planta, que sólo tiene
    ``ot.view``: abre la OT pero no lee fotografías. Gerencia consulta sin escribir.
    """
    from models.usuario import RolSistema, Usuario
    from utils.production_schema import ensure_production_storage_schema

    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['viewer'])
        user.roles = [RolSistema.query.filter_by(clave='gerencia').one()]
        db.session.commit()


def _photos(client, ids):
    response = client.get(f"/api/seguimiento/{ids['ot']}")
    assert response.status_code == 200, response.data[:300]
    return response.get_json()['photos']


def test_every_instant_carries_its_offset(app, client, login, ids):
    """Without the marker a browser read 20:26 UTC as 20:26 local: +5 hours."""
    _publish(app, ids, ['avance-armado.jpg'])
    _grant_reader(app, ids)
    login('viewer')

    photo = _photos(client, ids)[0]

    assert photo['updated_at'] == '2026-09-08T20:26:00+00:00'
    assert photo['effective_date'] == '2026-09-08T20:26:00+00:00'
    # Which is 3:26 p.m. on the plant's clock — the minute it was published.
    assert datetime.fromisoformat(photo['updated_at']).astimezone(LIMA).hour == 15


def test_a_timestamp_named_photograph_reports_its_capture_day(app, client, login, ids):
    """Published in September, taken in August: the gallery must say August."""
    _publish(app, ids, ['1786980558188.jpg', 'd3d7a188-663b-433e-8776-1a2b.jpg'])
    _grant_reader(app, ids)
    login('viewer')

    captured, plain = _photos(client, ids)

    assert captured['date_source'] == 'capture'
    assert captured['effective_date'] == '2026-08-17T15:29:18.188000+00:00'
    lima = datetime.fromisoformat(captured['effective_date']).astimezone(LIMA)
    assert (lima.day, lima.month, lima.hour, lima.minute) == (17, 8, 10, 29)

    # The Drive-named one has nothing to recover, so it is dated by its
    # publication rather than by an invented capture moment.
    assert plain['date_source'] == 'upload'
    assert plain['effective_date'] == plain['updated_at'] == '2026-09-08T20:26:00+00:00'


def test_the_photo_report_payload_is_unaffected(app, client, login, ids):
    """The report selector reads names and links, and no dates at all."""
    from controllers.reporte_fotografico_controller import tracking_photos_for_ot

    _publish(app, ids, ['1786980558188.jpg'])
    login('viewer')

    with app.test_request_context():
        entries = tracking_photos_for_ot(ids['ot'])

    assert len(entries) == 1
    assert entries[0]['name'] == '1786980558188.jpg'
    assert entries[0]['thumbnailLink'].endswith('/miniatura')
    assert entries[0]['source'] == 'tracking'
    assert 'capture_date' not in entries[0]
