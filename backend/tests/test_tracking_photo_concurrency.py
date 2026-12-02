"""Stale galleries must not erase another person's published photographs."""
from datetime import datetime

from db_config import db
from models.produccion import FotoSeguimiento, FotoSeguimientoOrigen
from services.drive_picker import capture_details
from test_drive_picker import PHOTO_JPG, PHOTO_PNG, _photo_drive


def test_append_and_retry_preserve_ids_authors_dates_and_other_selections(app, client, ids, login, monkeypatch, migrated_schema):
    _photo_drive(monkeypatch, [PHOTO_JPG, PHOTO_PNG])
    login('editor')
    url = f'/api/seguimiento/{ids["ot"]}/fotos'
    first = client.put(url, json={'mode': 'append', 'photos': [{'id': PHOTO_JPG['id']}]})
    assert first.status_code == 200, first.get_json()
    with app.app_context():
        row = FotoSeguimientoOrigen.query.filter_by(drive_file_id=PHOTO_JPG['id']).one()
        original = row.id, row.actualizado_por_id, row.fecha_actualizacion
        assert row.origen_captura == 'exif_plant'
        assert row.fecha_captura == datetime(2026, 9, 8, 15, 15)
    login('admin')
    for _ in range(2):
        response = client.put(url, json={'mode': 'append', 'photos': [{'id': PHOTO_PNG['id']}]})
        assert response.status_code == 200, response.get_json()
        assert len(response.get_json()['photos']) == 2
    with app.app_context():
        row = FotoSeguimientoOrigen.query.filter_by(drive_file_id=PHOTO_JPG['id']).one()
        assert (row.id, row.actualizado_por_id, row.fecha_actualizacion) == original
        assert FotoSeguimientoOrigen.query.filter_by(drive_file_id=PHOTO_PNG['id']).one().fecha_captura is None
    stale = client.put(url, json={'expected_photo_ids': [PHOTO_JPG['id']], 'photos': [{'id': PHOTO_JPG['id']}]})
    assert stale.status_code == 409
    for _ in range(2):
        removed = client.put(url, json={'mode': 'remove', 'photos': [{'id': PHOTO_JPG['id']}]})
        assert removed.status_code == 200, removed.get_json()
        assert [photo['drive_file_id'] for photo in removed.get_json()['photos']] == [PHOTO_PNG['id']]


def test_verified_exif_uses_capture_day_not_upload_day(app, client, ids, login, monkeypatch, migrated_schema):
    late = {**PHOTO_JPG, 'imageMediaMetadata': {'time': '2026:09:08 23:35:00'}, 'createdTime': '2026-09-15T18:00:00Z'}
    _photo_drive(monkeypatch, [late])
    login('editor')
    response = client.put(f'/api/seguimiento/{ids["ot"]}/fotos', json={'mode': 'append', 'photos': [{'id': late['id']}]})
    assert response.status_code == 200, response.get_json()
    photo = response.get_json()['photos'][0]
    assert photo['effective_date'] == '2026-09-09T04:35:00+00:00'
    assert photo['date_source'] == 'capture'


def test_capture_priority_and_creation_time_are_explicit():
    captured, origin = capture_details({**PHOTO_JPG, 'name': '1786980558188.jpg'})
    assert captured == datetime(2026, 9, 8, 15, 15)
    assert origin == 'exif_plant'
    captured, origin = capture_details(PHOTO_JPG)
    assert captured == datetime(2026, 9, 8, 15, 15)
    assert origin == 'exif_plant'
    assert capture_details(PHOTO_PNG) == (None, None)
    zoned = {**PHOTO_JPG, 'imageMediaMetadata': {'time': '2026:09:08 10:15:00+0200'}}
    assert capture_details(zoned) == (datetime(2026, 9, 8, 8, 15), 'exif_offset')


def test_photo_log_says_what_each_request_did_with_an_exact_instant(app, client, ids, login, monkeypatch, migrated_schema):
    """Retirar una foto no debe quedar registrado como «Publicó N» y la fecha no se lee como mes/día."""
    from models.produccion import BitacoraOT
    _photo_drive(monkeypatch, [PHOTO_JPG, PHOTO_PNG])
    login('admin')
    url = f'/api/seguimiento/{ids["ot"]}/fotos'
    for payload in ({'mode': 'append', 'photos': [{'id': PHOTO_JPG['id']}, {'id': PHOTO_PNG['id']}]},
                    {'mode': 'replace', 'photos': [{'id': PHOTO_PNG['id']}, {'id': PHOTO_JPG['id']}]},
                    {'mode': 'remove', 'photos': [{'id': PHOTO_JPG['id']}]},
                    {'mode': 'remove', 'photos': [{'id': PHOTO_PNG['id']}]}):
        assert client.put(url, json=payload).status_code == 200
    with app.app_context():
        events = BitacoraOT.query.filter_by(ot_id=ids['ot'], tipo='audit').order_by(BitacoraOT.id).all()
        assert [event.mensaje for event in events][-4:] == [
            'Publicó 2 fotografía(s) en Seguimiento. Total publicado: 2.',
            'Reordenó las fotografías de Seguimiento. Total publicado: 2.',
            'Retiró 1 fotografía(s) de Seguimiento. Quedan 1.',
            'Retiró 1 fotografía(s) de Seguimiento.',
        ]
        data = events[-1].to_dict()
        assert data['fecha_creacion'] == events[-1].fecha_creacion.isoformat() + 'Z'
