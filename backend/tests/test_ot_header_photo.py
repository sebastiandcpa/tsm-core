"""Real persistence, role boundaries and image validation on disposable databases."""

import base64
import importlib.util
import io
from pathlib import Path

import pytest
from PIL import Image
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import inspect, text

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.ot_header_photo import OTHeaderPhoto
from models.produccion import BitacoraOT
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema
from utils.schema_capabilities import reset_schema_capabilities


@pytest.fixture()
def cover_roles(app, ids, migrated_schema):
    with app.app_context():
        ensure_production_storage_schema()
        for key, role in [('admin', 'administrador_sistema'), ('editor', 'produccion_oficina'), ('viewer', 'produccion_planta')]:
            db.session.get(Usuario, ids['users'][key]).roles = [RolSistema.query.filter_by(clave=role).one()]
        db.session.commit()
    return ids


def payload(**overrides):
    buffer = io.BytesIO()
    Image.new('RGB', (8, 6), '#33495d').save(buffer, format='PNG')
    return {'kind': 'photo', 'name': 'Cañete · fabricación.png', 'image_data': 'data:image/png;base64,' + base64.b64encode(buffer.getvalue()).decode(), 'x': 60, 'y': 40, 'zoom': 130, 'expected_version': 0, **overrides}


def endpoint(ids):
    return f"/api/v1/orders/{ids['ot']}/header-photo"


def test_save_read_crop_audit_and_remove(app, cover_roles, login):
    client = login('admin')
    url = endpoint(cover_roles)
    response = client.post(url, json=payload())
    assert response.status_code == 200, response.get_json()
    saved = response.get_json()['data']
    assert saved['version'] == 1 and saved['x'] == 60 and saved['zoom'] == 130
    assert saved['name'] == 'Cañete · fabricación.png'
    image = client.get(saved['image_url'])
    assert image.status_code == 200 and image.mimetype == 'image/png'
    assert image.data == base64.b64decode(payload()['image_data'].split(',')[1])
    assert image.headers['Cache-Control'] == 'private, no-cache'
    assert client.get(saved['image_url'], headers={'If-None-Match': image.headers['ETag']}).status_code == 304
    cropped = {key: value for key, value in payload(expected_version=1, x=20).items() if key != 'image_data'}
    assert client.post(url, json=cropped).get_json()['data']['version'] == 2
    with app.app_context():
        db.session.remove()
        cover = db.session.get(OTHeaderPhoto, cover_roles['ot'])
        assert cover.x == 20 and cover.content == image.data
        assert BitacoraOT.query.filter_by(ot_id=cover.ot_id, tipo='audit').count() == 2
        assert len(inspect(db.engine).get_columns('catalogo_ot')) == 14
    workspace = client.get(f"/api/v1/orders/{cover_roles['ot']}/workspace")
    assert workspace.status_code == 200, workspace.get_json()
    assert workspace.get_json()['data']['header_cover']['version'] == 2
    assert workspace.get_json()['data']['capabilities']['edit_header_photo'] is True
    removed = client.post(url, json=payload(kind='none', expected_version=2))
    assert removed.status_code == 200 and removed.get_json()['data']['image_url'] is None
    assert client.get(saved['image_url']).status_code == 404
    with app.app_context():
        cover = db.session.get(OTHeaderPhoto, cover_roles['ot'])
        assert cover.content is None and cover.kind == 'none'


def test_conflict_preserves_existing_photo_and_audit(app, cover_roles, login):
    client = login('admin')
    assert client.post(endpoint(cover_roles), json=payload()).status_code == 200
    conflict = client.post(endpoint(cover_roles), json=payload(kind='none'))
    assert conflict.status_code == 409
    with app.app_context():
        assert db.session.get(OTHeaderPhoto, cover_roles['ot']).version == 1
        assert BitacoraOT.query.filter_by(ot_id=cover_roles['ot'], tipo='audit').count() == 1


@pytest.mark.parametrize('role', ['viewer', 'editor'])
def test_non_admin_cannot_save(app, cover_roles, login, role):
    result = login(role).post(endpoint(cover_roles), json=payload())
    assert result.status_code == 403
    with app.app_context():
        assert db.session.get(OTHeaderPhoto, cover_roles['ot']) is None


def test_photo_view_permission_is_preserved(cover_roles, login):
    admin = login('admin')
    saved = admin.post(endpoint(cover_roles), json=payload()).get_json()['data']
    plant = login('viewer')
    assert plant.get(saved['image_url']).status_code == 403
    workspace = plant.get(f"/api/v1/orders/{cover_roles['ot']}/workspace").get_json()['data']
    assert workspace['header_cover'] is None and workspace['capabilities']['edit_header_photo'] is False
    assert login('editor').get(saved['image_url']).status_code == 200


def test_anonymous_cannot_save_or_read(client, cover_roles):
    assert client.post(endpoint(cover_roles), json=payload()).status_code == 401
    assert client.get(endpoint(cover_roles) + '/image').status_code == 401


@pytest.mark.parametrize('patch,code', [
    ({'x': -1}, 400), ({'y': 101}, 400), ({'zoom': 99}, 400), ({'x': True}, 400),
    ({'expected_version': '0'}, 400), ({'kind': 'remote'}, 400),
    ({'image_data': 'data:image/png;base64,dGV4dG8='}, 400),
    ({'image_data': 'https://example.com/photo.png'}, 400),
    ({'image_data': 'data:image/jpeg;base64,' + 'A' * (3 * 1024 * 1024)}, 413),
])
def test_invalid_payload_never_persists(app, cover_roles, login, patch, code):
    assert login('admin').post(endpoint(cover_roles), json=payload(**patch)).status_code == code
    with app.app_context():
        assert db.session.get(OTHeaderPhoto, cover_roles['ot']) is None
        assert BitacoraOT.query.filter_by(ot_id=cover_roles['ot'], tipo='audit').count() == 0


def test_missing_photo_and_order_are_rejected(cover_roles, login):
    client = login('admin')
    body = payload(); body.pop('image_data')
    assert client.post(endpoint(cover_roles), json=body).status_code == 400
    assert client.post('/api/v1/orders/987654/header-photo', json=payload()).status_code == 404


def test_illustration_is_distinct_from_real_photo(cover_roles, login):
    result = login('admin').post(endpoint(cover_roles), json=payload(kind='illustration')).get_json()['data']
    assert result['kind'] == 'illustration' and result['image_url'] is None


def test_pending_migration_degrades_reads_and_blocks_writes(app, cover_roles, login):
    with app.app_context():
        db.session.execute(text("UPDATE alembic_version SET version_num='20261002_0084'"))
        db.session.commit(); reset_schema_capabilities()
        OTHeaderPhoto.__table__.drop(db.engine)
    client = login('admin')
    assert client.post(endpoint(cover_roles), json=payload()).status_code == 503
    workspace = client.get(f"/api/v1/orders/{cover_roles['ot']}/workspace")
    assert workspace.status_code == 200, workspace.get_json()
    assert workspace.get_json()['data']['header_cover'] is None
    assert workspace.get_json()['data']['capabilities']['edit_header_photo'] is False


def test_additive_migration_round_trip_on_disposable_database(app):
    path = Path(__file__).resolve().parents[1] / 'migrations/versions/20261003_0085_ot_header_photo.py'
    spec = importlib.util.spec_from_file_location('cover_migration', path)
    migration = importlib.util.module_from_spec(spec); spec.loader.exec_module(migration)
    with app.app_context(), db.engine.begin() as connection:
        before = inspect(connection).get_columns('catalogo_ot')
        OTHeaderPhoto.__table__.drop(connection)
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade(); migration.upgrade()
            assert inspect(connection).has_table('ot_foto_cabecera')
            assert len(inspect(connection).get_columns('catalogo_ot')) == len(before) == 14
            migration.downgrade(); migration.downgrade()
            assert not inspect(connection).has_table('ot_foto_cabecera')
            migration.upgrade()
