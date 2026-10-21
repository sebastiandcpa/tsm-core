"""Imágenes temporales del reporte fotográfico.

El selector permite recortar o girar una fotografía de Drive y añadir
fotografías del equipo. Ninguna de las dos cosas se guarda: viajan como
`data_uri` dentro de la propia petición de generación, se decodifican en
memoria y mueren con la respuesta.

Este módulo fija ese contrato, que es del que depende el editor del frontend:
el original de Drive no se toca, no aparece ninguna fila nueva en la base de
datos y un formato no permitido se rechaza.
"""

import base64
import io

import pytest

from controllers import reporte_fotografico_controller as report_controller
from db_config import db
from models.produccion import FotoSeguimiento
from models.usuario import PermisoSistema, RolSistema, Usuario
from utils.rbac_catalog import ROLE_SEED

PIL_Image = pytest.importorskip('PIL.Image')


def _grant_catalog_role(user_id, role_key):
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
    db.session.get(Usuario, user_id).roles = [role]
    db.session.commit()
    return role


@pytest.fixture()
def reporter(app, ids):
    with app.app_context():
        _grant_catalog_role(ids['users']['viewer'], 'produccion_oficina')
        return ids['users']['viewer']


@pytest.fixture()
def published_photos(app, ids):
    with app.app_context():
        db.session.add(FotoSeguimiento(
            ot_id=ids['ot'], drive_file_id='drive-photo-1',
            nombre='avance-01.jpg', orden=0,
        ))
        db.session.commit()


def _login(client, user_id):
    with client.session_transaction() as session:
        session['_user_id'] = str(user_id)
        session['_fresh'] = True


def _jpeg_data_uri(size=(80, 60), colour=(120, 140, 160)):
    """Un JPEG real: Pillow lo abre y valida como lo hará el endpoint."""
    buffer = io.BytesIO()
    PIL_Image.new('RGB', size, colour).save(buffer, format='JPEG')
    encoded = base64.b64encode(buffer.getvalue()).decode('ascii')
    return f'data:image/jpeg;base64,{encoded}'


def _no_drive_downloads(monkeypatch):
    """Descargar de Drive una imagen que el cliente ya envió sería un error."""
    def explode(*_args, **_kwargs):
        raise AssertionError('No debe descargarse de Drive una imagen enviada por el cliente.')

    monkeypatch.setattr(report_controller, 'download_drive_image', explode)


def _prepare(monkeypatch, folder=None):
    """El reporte se resuelve contra la carpeta de Drive de la OT."""
    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        report_controller, 'get_unique_images_for_ot',
        lambda *_args: (True, folder if folder is not None else [
            {'id': 'drive-photo-1', 'name': 'avance-01.jpg',
             'mimeType': 'image/jpeg', 'size': '2048',
             'thumbnailLink': 'https://drive/1=s220'},
        ]),
    )


def _generate(client, ot_id, images):
    return client.post(
        f'/api/v1/production/orders/{ot_id}/photo-report',
        json={'selected_images': images},
    )


def test_a_photo_from_the_computer_reaches_the_report_without_being_stored(
    app, client, ids, reporter, published_photos, monkeypatch,
):
    _prepare(monkeypatch)
    _no_drive_downloads(monkeypatch)
    _login(client, reporter)

    with app.app_context():
        before = FotoSeguimiento.query.filter_by(ot_id=ids['ot']).count()

    response = _generate(client, ids['ot'], [{
        'process_name': 'ARMADO',
        'image_id': 'local_abc123',
        'image_label': 'foto-del-equipo.jpg',
        'data_uri': _jpeg_data_uri(),
    }])

    assert response.status_code == 200, response.get_data(as_text=True)
    payload = response.get_json()['data']
    assert payload['image_count'] == 1
    assert 'ARMADO' in payload['html_report']

    with app.app_context():
        # Ni un documento de la OT, ni una fotografía publicada: la imagen
        # existió sólo durante la petición.
        assert FotoSeguimiento.query.filter_by(ot_id=ids['ot']).count() == before


def test_an_edited_drive_photo_uses_the_client_bytes_and_leaves_the_original_alone(
    app, client, ids, reporter, published_photos, monkeypatch,
):
    _prepare(monkeypatch)
    _no_drive_downloads(monkeypatch)
    uploads = []
    monkeypatch.setattr(
        report_controller, 'upload_drive_file',
        lambda *args, **kwargs: uploads.append(args),
    )
    _login(client, reporter)

    response = _generate(client, ids['ot'], [{
        'process_name': 'SOLDADO',
        'image_id': 'drive-photo-1',
        'image_label': 'avance-01.jpg',
        'data_uri': _jpeg_data_uri(size=(64, 64)),
    }])

    assert response.status_code == 200, response.get_data(as_text=True)
    # El recorte no vuelve a Drive ni sobrescribe nada: sólo se imprimió.
    assert uploads == []

    with app.app_context():
        stored = FotoSeguimiento.query.filter_by(drive_file_id='drive-photo-1').one()
        assert stored.nombre == 'avance-01.jpg'


def test_a_local_image_without_data_is_refused(
    app, client, ids, reporter, published_photos, monkeypatch,
):
    _prepare(monkeypatch)
    _login(client, reporter)

    response = _generate(client, ids['ot'], [{
        'process_name': 'ARMADO',
        'image_id': 'local_sinbytes',
        'image_label': 'vacía.jpg',
    }])

    assert response.status_code == 400
    assert response.get_json()['error']['code'] == 'MISSING_LOCAL_IMAGE_DATA'


def test_a_format_outside_the_allowlist_is_refused(
    app, client, ids, reporter, published_photos, monkeypatch,
):
    """El tipo declarado se contrasta con la lista permitida del servidor."""
    _prepare(monkeypatch)
    _login(client, reporter)

    response = _generate(client, ids['ot'], [{
        'process_name': 'ARMADO',
        'image_id': 'local_gif',
        'image_label': 'animada.gif',
        'data_uri': 'data:image/gif;base64,' + base64.b64encode(b'GIF89a').decode('ascii'),
    }])

    assert response.status_code == 413
    assert 'formato' in response.get_json()['error']['message'].lower()


def test_corrupt_bytes_are_refused_even_with_a_valid_header(
    app, client, ids, reporter, published_photos, monkeypatch,
):
    _prepare(monkeypatch)
    _login(client, reporter)

    response = _generate(client, ids['ot'], [{
        'process_name': 'ARMADO',
        'image_id': 'local_rota',
        'image_label': 'rota.jpg',
        'data_uri': 'data:image/jpeg;base64,' + base64.b64encode(b'no-soy-un-jpeg').decode('ascii'),
    }])

    assert response.status_code == 413


def test_more_local_images_than_allowed_are_refused(
    app, client, ids, reporter, published_photos, monkeypatch,
):
    _prepare(monkeypatch)
    _login(client, reporter)
    data_uri = _jpeg_data_uri(size=(48, 48))

    images = [{
        'process_name': 'ARMADO',
        'image_id': f'local_n{index}',
        'image_label': f'foto-{index}.jpg',
        'data_uri': data_uri,
    } for index in range(report_controller.MAX_REPORT_LOCAL_IMAGES + 1)]

    response = _generate(client, ids['ot'], images)

    assert response.status_code == 413
    assert response.get_json()['error']['code'] == 'TOO_MANY_LOCAL_IMAGES'
