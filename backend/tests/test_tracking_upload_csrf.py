"""The SPA's CSRF contract for the legacy tracking mutation endpoints.

/api/seguimiento/** stays CSRF-protected on purpose (see
tests/test_mvp_hardening.py); what was missing was any way for the React client
to obtain a token, so every plan, document and photo upload failed with
csrf_validation_failed.  These tests pin both halves of the fix: Flask
publishes the token on safe responses, and a request that echoes it back is
accepted while one that does not is still rejected.
"""

import io

import pytest

from controllers import documentos_seguimiento_controller as document_controller
from controllers import reporte_fotografico_controller as report_controller
from models.documento_seguimiento import DocumentoSeguimiento
from models.produccion import FotoSeguimiento


@pytest.fixture()
def csrf_app(app):
    """Run with CSRF actually enabled; the suite disables it by default."""
    previous = app.config['WTF_CSRF_ENABLED']
    app.config.update(WTF_CSRF_ENABLED=True)
    try:
        yield app
    finally:
        app.config.update(WTF_CSRF_ENABLED=previous)


def _token(client):
    """Read the token exactly the way the browser client does."""
    client.get('/api/v1/auth/me')
    return client.get_cookie('XSRF-TOKEN').value


def _fake_drive(monkeypatch, controller, *, uploaded):
    monkeypatch.setattr(controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        controller, 'ensure_ot_category_folder',
        lambda _service, _ot, folder: {
            'category_folder_id': 'category-folder',
            'category_folder_name': folder,
            'ot_folder_id': 'ot-folder',
            'ot_folder_name': 'OT_2026-TEST',
        },
    )

    def upload(_service, folder_id, filename, mime_type, content):
        uploaded.append({
            'folder_id': folder_id, 'filename': filename,
            'mime_type': mime_type, 'size': len(content),
        })
        return {
            'id': 'drive-file-1', 'name': filename, 'mimeType': mime_type,
            'size': str(len(content)), 'modifiedTime': '2026-09-06T18:00:00Z',
        }

    monkeypatch.setattr(controller, 'upload_drive_file', upload)


# --- the token contract -----------------------------------------------------

def test_a_safe_response_publishes_a_readable_csrf_token(csrf_app, client, login):
    login('editor')
    response = client.get('/api/v1/auth/me')

    assert response.status_code == 200
    cookie = client.get_cookie('XSRF-TOKEN')
    assert cookie is not None and cookie.value
    header = response.headers.get('Set-Cookie', '')
    # Readable by the SPA on purpose; the session cookie stays HttpOnly.
    assert 'HttpOnly' not in [
        part.strip() for part in header.split(';')
    ] or 'XSRF-TOKEN' not in header


def test_upload_without_the_token_is_still_rejected(csrf_app, client, login, ids):
    """The protection is not removed - it is simply satisfiable now."""
    login('editor')
    client.get('/api/v1/auth/me')

    refused = client.post(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes/subir',
        data={'file': (io.BytesIO(b'%PDF-1.4 test'), 'plano.pdf')},
        content_type='multipart/form-data',
    )
    assert refused.status_code == 400
    assert refused.get_json()['code'] == 'csrf_expired'


# --- the three upload flows -------------------------------------------------

def test_plan_upload_succeeds_with_the_token_and_reaches_drive(
    csrf_app, client, login, ids, monkeypatch,
):
    uploaded = []
    _fake_drive(monkeypatch, document_controller, uploaded=uploaded)
    login('editor')
    token = _token(client)

    response = client.post(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes/subir',
        data={'file': (io.BytesIO(b'%PDF-1.4 test'), 'plano.pdf')},
        content_type='multipart/form-data',
        headers={'X-CSRFToken': token},
    )

    assert response.status_code == 201
    assert response.get_json()['file']['id'] == 'drive-file-1'
    # The bytes went to Drive, never to the database or the local disk.
    assert uploaded == [{
        'folder_id': 'category-folder', 'filename': 'plano.pdf',
        'mime_type': 'application/pdf', 'size': 13,
    }]


def test_other_document_upload_succeeds_with_the_token(
    csrf_app, client, login, ids, monkeypatch,
):
    uploaded = []
    _fake_drive(monkeypatch, document_controller, uploaded=uploaded)
    login('editor')
    token = _token(client)

    response = client.post(
        f'/api/seguimiento/{ids["ot"]}/documentos/otros/subir',
        data={'file': (io.BytesIO(b'%PDF-1.4 memo'), 'memoria.pdf')},
        content_type='multipart/form-data',
        headers={'X-CSRFToken': token},
    )

    assert response.status_code == 201
    assert uploaded[0]['filename'] == 'memoria.pdf'


def test_photo_upload_succeeds_with_the_token(csrf_app, client, login, ids, monkeypatch):
    uploaded = []
    _fake_drive(monkeypatch, report_controller, uploaded=uploaded)
    monkeypatch.setattr(report_controller, 'invalidate_photo_count_cache', lambda _id: None)
    login('editor')
    token = _token(client)

    response = client.post(
        f'/api/seguimiento/{ids["ot"]}/fotos/subir',
        data={'file': (io.BytesIO(b'\xff\xd8\xff fake jpeg'), 'avance.jpg')},
        content_type='multipart/form-data',
        headers={'X-CSRFToken': token},
    )

    assert response.status_code == 201, response.get_json()
    assert uploaded[0]['filename'] == 'avance.jpg'
    assert uploaded[0]['mime_type'] == 'image/jpeg'


# --- publish / withdraw -----------------------------------------------------

def test_publishing_and_withdrawing_a_photo_persists_only_drive_metadata(
    csrf_app, client, login, ids, monkeypatch,
):
    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        report_controller, 'get_unique_images_for_ot',
        lambda _service, _ot: (True, [
            {'id': 'drive-photo-1', 'name': 'avance-01.jpg'},
            {'id': 'drive-photo-2', 'name': 'avance-02.jpg'},
        ]),
    )
    login('editor')
    token = _token(client)

    published = client.put(
        f'/api/seguimiento/{ids["ot"]}/fotos',
        json={'photos': [{'id': 'drive-photo-1', 'name': 'avance-01.jpg'}]},
        headers={'X-CSRFToken': token},
    )
    assert published.status_code == 200
    with csrf_app.app_context():
        stored = FotoSeguimiento.query.filter_by(ot_id=ids['ot']).all()
        assert [photo.drive_file_id for photo in stored] == ['drive-photo-1']
        # A pointer, never the bytes.
        assert not hasattr(stored[0], 'contenido')

    withdrawn = client.put(
        f'/api/seguimiento/{ids["ot"]}/fotos',
        json={'photos': []},
        headers={'X-CSRFToken': token},
    )
    assert withdrawn.status_code == 200
    with csrf_app.app_context():
        assert FotoSeguimiento.query.filter_by(ot_id=ids['ot']).count() == 0


def test_publishing_and_withdrawing_a_document_persists_only_drive_metadata(
    csrf_app, client, login, ids, monkeypatch,
):
    monkeypatch.setattr(document_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        document_controller, '_list_candidates_for_ot',
        lambda _service, _ot, _category: {
            'folder_found': True,
            'files': [{
                'id': 'drive-plan-1', 'name': 'plano.pdf',
                'mime_type': 'application/pdf', 'size': 13,
                'folder_id': 'plans-folder', 'folder_name': 'REPORTES',
            }],
        },
    )
    login('editor')
    token = _token(client)

    published = client.put(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes',
        json={'file_id': 'drive-plan-1'},
        headers={'X-CSRFToken': token},
    )
    assert published.status_code == 200, published.get_json()
    with csrf_app.app_context():
        document = DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], categoria='reportes',
        ).one()
        assert document.drive_file_id == 'drive-plan-1'
        assert document.mime_type == 'application/pdf'

    withdrawn = client.put(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes',
        json={'file_id': None},
        headers={'X-CSRFToken': token},
    )
    assert withdrawn.status_code == 200
    with csrf_app.app_context():
        assert DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], categoria='reportes',
        ).count() == 0


# --- authorization is unchanged --------------------------------------------

def test_a_valid_token_never_substitutes_for_the_capability(
    csrf_app, client, login, ids,
):
    """Holding a CSRF token is not authorization; production.edit still rules."""
    login('viewer')
    token = _token(client)

    refused = client.post(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes/subir',
        data={'file': (io.BytesIO(b'%PDF-1.4 test'), 'plano.pdf')},
        content_type='multipart/form-data',
        headers={'X-CSRFToken': token},
    )
    assert refused.status_code == 403


def test_the_flow_also_holds_under_the_production_ssl_strict_setting(
    csrf_app, client, login, ids, monkeypatch,
):
    """Azure Container Apps runs with WTF_CSRF_SSL_STRICT=True over HTTPS.

    Under that setting Flask-WTF additionally requires a same-origin Referer.
    A browser sends one for same-origin fetch under the app's own
    ``strict-origin-when-cross-origin`` policy, so the token alone is not what
    is being tested here - the whole production combination is.
    """
    previous = csrf_app.config['WTF_CSRF_SSL_STRICT']
    csrf_app.config.update(WTF_CSRF_SSL_STRICT=True)
    try:
        uploaded = []
        _fake_drive(monkeypatch, document_controller, uploaded=uploaded)
        login('editor')
        client.get('/api/v1/auth/me', base_url='https://localhost')
        token = client.get_cookie('XSRF-TOKEN').value

        without_referrer = client.post(
            f'/api/seguimiento/{ids["ot"]}/documentos/reportes/subir',
            data={'file': (io.BytesIO(b'%PDF-1.4 test'), 'plano.pdf')},
            content_type='multipart/form-data',
            headers={'X-CSRFToken': token},
            base_url='https://localhost',
        )
        assert without_referrer.status_code == 400

        accepted = client.post(
            f'/api/seguimiento/{ids["ot"]}/documentos/reportes/subir',
            data={'file': (io.BytesIO(b'%PDF-1.4 test'), 'plano.pdf')},
            content_type='multipart/form-data',
            headers={
                'X-CSRFToken': token,
                'Referer': 'https://localhost/orders/1',
            },
            base_url='https://localhost',
        )
        assert accepted.status_code == 201, accepted.get_json()
        assert uploaded[0]['filename'] == 'plano.pdf'
    finally:
        csrf_app.config.update(WTF_CSRF_SSL_STRICT=previous)
