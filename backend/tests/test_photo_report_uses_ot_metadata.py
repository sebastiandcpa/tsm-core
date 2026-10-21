"""The photographic report resolves an OT's photos from stored Drive ids.

TSM Core is operational truth and Google Drive is file truth: the OT's photos
are already identified in ``fotos_seguimiento`` by Drive id.  Searching Drive
by folder name on every gallery load, count and report was both slow and
unnecessary, so the database answers first and Drive is only scanned for an OT
that has published nothing yet.
"""

import pytest

from controllers import reporte_fotografico_controller as report_controller
from db_config import db
from models.produccion import FotoSeguimiento
from models.usuario import PermisoSistema, RolSistema, Usuario
from utils.rbac_catalog import ROLE_SEED


def _grant_catalog_role(user_id, role_key):
    """Assign a canonical role from ROLE_SEED, creating its rows if needed.

    The suite builds its schema with ``create_all`` rather than Alembic, so the
    RBAC catalog tables are empty.  Reading the grants from ROLE_SEED keeps the
    test honest: it can only assert what the real catalog actually gives.
    """
    _, role_name, permission_keys = next(
        role for role in ROLE_SEED if role[0] == role_key
    )
    role = RolSistema.query.filter_by(clave=role_key).one_or_none()
    if role is None:
        role = RolSistema(clave=role_key, nombre=role_name)
        db.session.add(role)
    permissions = []
    for key in permission_keys:
        permission = PermisoSistema.query.filter_by(clave=key).one_or_none()
        if permission is None:
            permission = PermisoSistema(clave=key, nombre=key)
            db.session.add(permission)
        permissions.append(permission)
    role.permisos = permissions
    user = db.session.get(Usuario, user_id)
    user.roles = [role]
    db.session.commit()
    return role


@pytest.fixture()
def reporter(app, ids):
    """A canonical report generator from the production office."""
    with app.app_context():
        _grant_catalog_role(ids['users']['viewer'], 'produccion_oficina')
        return ids['users']['viewer']


@pytest.fixture()
def published_photos(app, ids):
    with app.app_context():
        db.session.add_all([
            FotoSeguimiento(
                ot_id=ids['ot'], drive_file_id='drive-photo-1',
                nombre='avance-01.jpg', orden=0,
            ),
            FotoSeguimiento(
                ot_id=ids['ot'], drive_file_id='drive-photo-2',
                nombre='avance-02.jpg', orden=1,
            ),
        ])
        db.session.commit()
    # El fixture recrea la base y reutiliza IDs; la caché del proceso sigue viva.
    # Este escenario debe contar sus fotos sembradas, no las de otra prueba.
    report_controller.invalidate_photo_count_cache(ids['ot'])


def _forbid_drive(monkeypatch):
    """Any Drive traffic at all fails the test loudly."""
    def explode(*_args, **_kwargs):
        raise AssertionError('El reporte no debe consultar Google Drive.')

    monkeypatch.setattr(report_controller, 'get_drive_service', explode)
    monkeypatch.setattr(report_controller, 'get_unique_images_for_ot', explode)
    monkeypatch.setattr(report_controller, 'get_ot_drive_folder', explode)


def _login(client, user_id):
    with client.session_transaction() as session:
        session['_user_id'] = str(user_id)
        session['_fresh'] = True


def test_the_gallery_lists_the_drive_folder_not_the_tracking(
    app, client, ids, reporter, published_photos, monkeypatch,
):
    """El reporte documenta la carpeta de Drive, no el seguimiento de la OT.

    Son dos cosas distintas: el seguimiento guarda lo que alguien publicó desde
    TSM Core, y en la carpeta hay además lo que planta sube directamente. El
    selector tiene que mostrar lo que hay en Drive.
    """
    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        report_controller, 'get_unique_images_for_ot',
        lambda *_args: (True, [
            {'id': 'drive-photo-1', 'name': 'avance-01.jpg',
             'thumbnailLink': 'https://drive/1=s220'},
            {'id': 'subida-a-mano', 'name': 'planta.jpg',
             'thumbnailLink': 'https://drive/9=s220'},
        ]),
    )
    _login(client, reporter)

    response = client.get(f'/reporte/api/fotos/{ids["ot"]}')

    assert response.status_code == 200
    photos = response.get_json()['fotos']
    # La subida directa a Drive aparece aunque no esté publicada.
    assert [photo['id'] for photo in photos] == ['drive-photo-1', 'subida-a-mano']
    # Miniatura y fuente del editor salen del mismo origen: la política de
    # seguridad bloquea el `thumbnailLink` de Google en el navegador.
    ot_id = ids['ot']
    assert photos[0]['thumbnail'] == f'/reporte/api/fotos/{ot_id}/drive/drive-photo-1'
    assert photos[0]['imagen'] == f'/reporte/api/fotos/{ot_id}/drive/drive-photo-1?uso=editar'


def test_photo_count_uses_stored_metadata_without_searching_drive(
    app, client, ids, reporter, published_photos, monkeypatch,
):
    _forbid_drive(monkeypatch)
    _login(client, reporter)

    response = client.get(f'/reporte/api/fotos/{ids["ot"]}/conteo')

    assert response.status_code == 200
    payload = response.get_json()
    assert payload['count'] == 2
    assert payload['folder_found'] is True


def test_report_rejects_one_photo_in_two_processes_before_contacting_drive(
    app, client, ids, reporter, monkeypatch,
):
    _forbid_drive(monkeypatch)
    _login(client, reporter)

    response = client.post(
        f'/api/v1/production/orders/{ids["ot"]}/photo-report',
        json={'selected_images': [
            {'process_name': 'HABILITADO', 'image_id': 'drive-photo-1', 'image_label': 'foto.jpg'},
            {'process_name': 'ARMADO', 'image_id': 'drive-photo-1', 'image_label': 'foto.jpg'},
        ]},
    )

    assert response.status_code == 400
    assert response.get_json()['error']['code'] == 'INVALID_IMAGE_SELECTION'
    assert 'más de un proceso' in response.get_json()['error']['message']


def test_report_only_accepts_photos_belonging_to_that_ot(
    app, client, ids, reporter, published_photos, monkeypatch,
):
    """A Drive id that is neither published nor in the OT's folder is refused.

    La carpeta se recorre una sola vez, y sólo porque el id no estaba entre las
    fotografías publicadas: un reporte normal sigue resolviéndose contra la
    base de datos. Que la carpeta tampoco lo contenga es lo que confirma que la
    imagen no es de esta OT.
    """
    scans = []
    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())

    def scan(_service, ot_code):
        scans.append(ot_code)
        return True, [{'id': 'drive-photo-1', 'name': 'avance-01.jpg',
                       'thumbnailLink': 'https://drive/1=s220'}]

    monkeypatch.setattr(report_controller, 'get_unique_images_for_ot', scan)
    _login(client, reporter)

    response = client.post(
        f'/api/v1/production/orders/{ids["ot"]}/photo-report',
        json={'selected_images': [{
            'process_name': 'AVANCE',
            'image_id': 'drive-photo-from-another-ot',
            'image_label': 'Foto ajena',
        }]},
    )

    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'IMAGE_NOT_OWNED'
    assert len(scans) == 1


def test_a_photo_only_in_the_drive_folder_can_be_reported(
    app, client, ids, reporter, published_photos, monkeypatch,
):
    """Lo que el selector ofreció tras recargar, el reporte debe aceptarlo."""
    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        report_controller, 'get_unique_images_for_ot',
        lambda *_args: (True, [{'id': 'drive-photo-nueva', 'name': 'subida.jpg',
                                'mimeType': 'image/jpeg', 'size': '2048',
                                'thumbnailLink': 'https://drive/9=s220'}]),
    )
    descargas = []

    def fake_download(_service, image_id, **_kwargs):
        descargas.append(image_id)
        import io as _io

        from PIL import Image
        buffer = _io.BytesIO()
        Image.new('RGB', (64, 48), (90, 110, 130)).save(buffer, format='JPEG')
        return buffer.getvalue(), 'image/jpeg'

    monkeypatch.setattr(report_controller, 'download_drive_image', fake_download)
    _login(client, reporter)

    response = client.post(
        f'/api/v1/production/orders/{ids["ot"]}/photo-report',
        json={'selected_images': [{
            'process_name': 'ARMADO',
            'image_id': 'drive-photo-nueva',
            'image_label': 'subida.jpg',
        }]},
    )

    assert response.status_code == 200, response.get_data(as_text=True)
    assert descargas == ['drive-photo-nueva']


def test_an_ot_without_published_photos_still_falls_back_to_drive(
    app, client, ids, reporter, monkeypatch,
):
    """The fallback is what makes the very first publication possible."""
    scans = []
    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())

    def scan(_service, ot_code):
        scans.append(ot_code)
        return True, [{'id': 'drive-photo-9', 'name': 'nueva.jpg',
                       'thumbnailLink': 'https://drive/thumb=s220'}]

    monkeypatch.setattr(report_controller, 'get_unique_images_for_ot', scan)
    _login(client, reporter)

    response = client.get(f'/reporte/api/fotos/{ids["ot"]}')

    assert response.status_code == 200
    assert scans == ['2026-TEST']
    assert response.get_json()['fotos'][0]['id'] == 'drive-photo-9'


def test_commercial_cannot_generate_reports(app, client, ids):
    """Commercial may consult reports but cannot access report generation."""
    with app.app_context():
        role = _grant_catalog_role(ids['users']['editor'], 'comercial')
        granted = {permission.clave for permission in role.permisos}
        editor_id = ids['users']['editor']
    assert 'reports.view' in granted
    assert 'reports.generate' not in granted

    _login(client, editor_id)
    assert client.get(f'/reporte/api/fotos/{ids["ot"]}').status_code == 403


def _drive_folder(monkeypatch, *file_ids):
    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        report_controller, 'get_unique_images_for_ot',
        lambda *_args: (True, [{'id': file_id, 'name': f'{file_id}.jpg'} for file_id in file_ids]),
    )


def _drive_bytes(monkeypatch):
    from services import drive_media

    calls = []

    def thumbnail(_service, file_id, size, **_kwargs):
        calls.append(('miniatura', file_id, size))
        return b'jpeg-bytes', 'image/jpeg'

    def rendition(_service, file_id, size, **_kwargs):
        calls.append(('grande', file_id, size))
        return b'jpeg-grande', 'image/jpeg'

    monkeypatch.setattr(drive_media, 'fetch_thumbnail', thumbnail)
    monkeypatch.setattr(drive_media, 'fetch_rendition', rendition)
    return calls


def test_the_gallery_photo_is_served_from_the_same_origin(app, client, ids, reporter, monkeypatch):
    """El navegador ya no pide la miniatura a Google: se la entrega TSM Core."""
    _drive_folder(monkeypatch, 'drive-photo-1')
    calls = _drive_bytes(monkeypatch)
    _login(client, reporter)

    response = client.get(f'/reporte/api/fotos/{ids["ot"]}/drive/drive-photo-1')

    assert response.status_code == 200
    assert response.mimetype == 'image/jpeg'
    assert response.data == b'jpeg-bytes'
    assert response.headers['Cache-Control'].startswith('private')
    assert calls == [('miniatura', 'drive-photo-1', report_controller.GALLERY_PREVIEW_SIZE)]

    again = client.get(
        f'/reporte/api/fotos/{ids["ot"]}/drive/drive-photo-1',
        headers={'If-None-Match': response.headers['ETag']},
    )
    assert again.status_code == 304
    assert len(calls) == 1


def test_the_editor_gets_the_large_rendition(app, client, ids, reporter, monkeypatch):
    _drive_folder(monkeypatch, 'drive-photo-1')
    calls = _drive_bytes(monkeypatch)
    _login(client, reporter)

    response = client.get(f'/reporte/api/fotos/{ids["ot"]}/drive/drive-photo-1?uso=editar')

    assert response.status_code == 200
    assert response.data == b'jpeg-grande'
    assert calls == [('grande', 'drive-photo-1', report_controller.EDITABLE_PREVIEW_SIZE)]


def test_a_drive_file_outside_the_ot_folder_is_not_served(app, client, ids, reporter, monkeypatch):
    """No es un intermediario para cualquier archivo que la cuenta pueda leer."""
    _drive_folder(monkeypatch, 'drive-photo-1')
    calls = _drive_bytes(monkeypatch)
    _login(client, reporter)

    assert client.get(f'/reporte/api/fotos/{ids["ot"]}/drive/otro-archivo').status_code == 404
    assert client.get(f'/reporte/api/fotos/{ids["ot"]}/drive/..%2Fsecreto').status_code == 404
    assert calls == []


def test_the_drive_photo_requires_report_generation(app, client, ids, monkeypatch):
    with app.app_context():
        _grant_catalog_role(ids['users']['editor'], 'comercial')
        editor_id = ids['users']['editor']
    _drive_folder(monkeypatch, 'drive-photo-1')
    calls = _drive_bytes(monkeypatch)
    _login(client, editor_id)

    assert client.get(f'/reporte/api/fotos/{ids["ot"]}/drive/drive-photo-1').status_code == 403
    assert calls == []
