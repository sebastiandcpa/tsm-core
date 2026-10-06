"""Camera clock beats renamed files; rereading proposes, never rewrites."""
import io
from datetime import datetime

from PIL import Image

from db_config import db
from models.photo_inbox import PhotoInbox, PhotoInboxChange
from services.photo_inbox import inspect_image
from services.photo_dates import effective_photo_date
from test_photo_inbox import plant, storage, upload, INBOX


def original_jpeg(*, capture=True):
    exif = Image.Exif()
    exif[306] = '2026:10:05 12:46:27'
    if capture:
        exif[36867] = '2026:10:05 08:15:30'
    stream = io.BytesIO()
    Image.new('RGB', (32, 32), 'white').save(stream, 'JPEG', exif=exif)
    return stream.getvalue()


def test_original_clock_beats_numeric_rename_but_manual_confirmation_wins():
    content = original_jpeg()
    assert inspect_image('1791222387790.jpg', content)[1:] == (
        datetime(2026, 10, 5, 13, 15, 30), 'exif_plant')
    assert inspect_image('1791222387790.jpg', content, '2026-10-05T09:30:00')[1:] == (
        datetime(2026, 10, 5, 14, 30), 'manual')
    # Generic DateTime is an export clock; it cannot prove time on an OT.
    assert inspect_image('ordinary.jpg', original_jpeg(capture=False))[1:] == (None, 'unknown')
    assert effective_photo_date('1791222387790.jpg', datetime(2026, 10, 6),
        datetime(2026, 10, 5, 13, 15, 30))[0] == '2026-10-05T13:15:30+00:00'


def test_reread_is_read_only_and_requires_confirmation_to_correct(app, client, ids, plant, storage):
    photo = upload(client, plant['person'], content=original_jpeg(), name='1791222387790.jpg')
    with app.app_context():
        changes = PhotoInboxChange.query.count()
        stored = db.session.get(PhotoInbox, photo['id'])
        capture, version, state = stored.captura, stored.version, stored.estado
    response = client.get(f"{INBOX}/{photo['id']}/capture-details")
    assert response.status_code == 200
    proposal = response.get_json()['data']
    assert proposal == {'foto_id': photo['id'], 'version': version,
        'captura': '2026-10-05T13:15:30+00:00', 'origen_captura': 'exif_plant'}
    with app.app_context():
        stored = db.session.get(PhotoInbox, photo['id'])
        assert (stored.captura, stored.version, stored.estado) == (capture, version, state)
        assert PhotoInboxChange.query.count() == changes
    file = storage.files[next(iter(storage.files))]
    file['content'] = b'different original'
    assert client.get(f"{INBOX}/{photo['id']}/capture-details").status_code == 409


def test_no_camera_clock_stays_unknown_and_clock_can_be_corrected_before_identifying(app, client, ids, plant, storage):
    from test_photo_batches import daily_upload
    import uuid
    photo = daily_upload(client, capture='')
    response = client.get(f"{INBOX}/{photo['id']}/capture-details")
    assert response.status_code == 200
    assert response.get_json()['data']['captura'] is None
    correction = client.patch(f"{INBOX}/{photo['id']}", json={
        'version': photo['version'], 'captura': '2026-09-21T08:15:00',
        'personal_ids': [], 'idempotency_key': uuid.uuid4().hex,
    })
    assert correction.status_code == 200, correction.get_json()
    assert correction.get_json()['data']['personal'] == []
    assert correction.get_json()['data']['captura'] == '2026-09-21T13:15:00+00:00'


def test_plant_role_cannot_download_original_clock(app, client, ids, plant):
    assert client.get(INBOX + '/1/capture-details').status_code == 403
