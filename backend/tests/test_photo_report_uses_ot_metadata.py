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
    """A user holding reports.generate, which only Comercial carries."""
    with app.app_context():
        _grant_catalog_role(ids['users']['viewer'], 'comercial')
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


def test_gallery_uses_stored_drive_ids_without_searching_drive(
    app, client, ids, reporter, published_photos, monkeypatch,
):
    _forbid_drive(monkeypatch)
    _login(client, reporter)

    response = client.get(f'/reporte/api/fotos/{ids["ot"]}')

    assert response.status_code == 200
    photos = response.get_json()['fotos']
    assert [photo['id'] for photo in photos] == ['drive-photo-1', 'drive-photo-2']
    assert [photo['nombre'] for photo in photos] == ['avance-01.jpg', 'avance-02.jpg']
    # The thumbnail resolves through the stored id, not a Drive folder listing,
    # and points at the preview route: opening the selector must not pull the
    # original bytes of every published photograph.
    assert photos[0]['thumbnail'].endswith('/miniatura')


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


def test_report_only_accepts_photos_belonging_to_that_ot(
    app, client, ids, reporter, published_photos, monkeypatch,
):
    """A Drive id that is not this OT's photo is refused, from DB metadata."""
    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        report_controller, 'get_unique_images_for_ot',
        lambda *_args: (_ for _ in ()).throw(
            AssertionError('No debe buscar carpetas cuando la OT ya tiene fotos.')
        ),
    )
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


def test_production_office_does_not_gain_report_generation(app, client, ids):
    """Managing photos is not generating reports; only Comercial holds that."""
    with app.app_context():
        role = _grant_catalog_role(ids['users']['editor'], 'produccion_oficina')
        granted = {permission.clave for permission in role.permisos}
        editor_id = ids['users']['editor']
    assert 'photos.publish' in granted
    assert 'reports.generate' not in granted

    _login(client, editor_id)
    assert client.get(f'/reporte/api/fotos/{ids["ot"]}').status_code == 403
