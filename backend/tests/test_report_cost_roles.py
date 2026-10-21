"""Report generation and the read-only Costs/Budgets role."""
import importlib.util
from pathlib import Path
from unittest.mock import patch

import pytest
import sqlalchemy as sa

from db_config import db
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema
from utils.rbac_catalog import PERMISSION_SEED, ROLE_SEED

GRANTS = {key: set(permissions) for key, _, permissions in ROLE_SEED}


def assign(app, ids, *roles):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave=key).one() for key in roles]
        db.session.commit()


@pytest.mark.parametrize('role', sorted(GRANTS))
def test_only_system_admin_and_production_office_generate(app, client, ids, login, role):
    assign(app, ids, role)
    login('admin')
    allowed = role in {'administrador_sistema', 'produccion_oficina'}
    permissions = client.get('/api/v1/auth/me').get_json()['data']['user']['permissions']
    assert ('reports.generate' in permissions) is allowed
    base = f'/api/v1/production/orders/{ids["ot"]}'
    response = client.post(f'{base}/production-report', json={'report': {'summary': 'Avance confirmado'}})
    assert response.status_code == (200 if allowed else 403)
    if not allowed:
        for suffix in ('photo-report', 'progress-report', 'report-preview'):
            assert client.post(f'{base}/{suffix}', json={}).status_code == 403
        assert client.get(f'/reporte/api/fotos/{ids["ot"]}').status_code == 403


def test_costs_is_commercial_plus_read_only_hours_and_costs(app, client, ids, login):
    assert GRANTS['costos_presupuestos'] == GRANTS['comercial'] | {
        'dashboard.labor.view', 'production.labor_cost.view',
    }
    assign(app, ids, 'costos_presupuestos')
    login('admin')
    response = client.get(f'/api/v1/production/labor/orders/{ids["ot"]}/breakdown')
    assert response.status_code == 200
    assert response.get_json()['data']['incluye_costo'] is True
    assert client.get('/api/v1/orders').status_code == 200
    assert client.get('/api/v1/reports/orders').status_code == 200
    for path in ('/api/v1/production/labor', '/api/v1/production/labor/personnel'):
        assert client.get(path).status_code == 403
        assert client.post(path, json={}).status_code == 403
    with app.app_context():
        user = db.session.get(Usuario, ids['users']['admin'])
        assert not user.has_permission('production.personnel.rate.manage')
        assert not user.has_permission('users.manage')
        assert not user.has_permission('production.labor.manage')
    # Adding Commercial never removes capabilities from an authorized role.
    assign(app, ids, 'comercial', 'produccion_oficina')
    response = client.get('/api/v1/auth/me').get_json()['data']['user']['permissions']
    assert 'reports.generate' in response
    assert 'production.labor_cost.view' not in response


def test_migration_updates_existing_roles_idempotently_and_protects_assignments():
    path = Path(__file__).parents[1] / 'migrations/versions/20261020_0098_report_cost_roles.py'
    spec = importlib.util.spec_from_file_location('report_cost_roles', path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = sa.create_engine('sqlite:///:memory:')
    with engine.begin() as connection:
        connection.execute(sa.text('CREATE TABLE roles_sistema (id INTEGER PRIMARY KEY, clave TEXT UNIQUE, nombre TEXT, activo BOOLEAN)'))
        connection.execute(sa.text('CREATE TABLE permisos_sistema (id INTEGER PRIMARY KEY, clave TEXT UNIQUE, nombre TEXT)'))
        connection.execute(sa.text('CREATE TABLE rol_permisos (rol_id INTEGER, permiso_id INTEGER, PRIMARY KEY (rol_id, permiso_id))'))
        connection.execute(sa.text('CREATE TABLE usuario_roles (usuario_id INTEGER, rol_id INTEGER)'))
        for key, name in PERMISSION_SEED:
            if key != 'dashboard.labor.view':
                connection.execute(sa.text('INSERT INTO permisos_sistema (clave,nombre) VALUES (:key,:name)'), {'key': key, 'name': name})
        for key, name, permissions in ROLE_SEED:
            if key == 'costos_presupuestos':
                continue
            connection.execute(sa.text('INSERT INTO roles_sistema (clave,nombre,activo) VALUES (:key,:name,true)'), {'key': key, 'name': name})
            previous = set(permissions) - {'dashboard.labor.view'}
            if key == 'produccion_oficina':
                previous -= {'reports.view', 'reports.generate', 'reports.export'}
            if key == 'comercial':
                previous |= {'reports.generate', 'production.labor_cost.view'}
            for permission in previous:
                migration._grant(connection, key, permission)

        def grants(role):
            return set(connection.execute(sa.text(
                'SELECT p.clave FROM rol_permisos rp JOIN roles_sistema r ON r.id=rp.rol_id '
                'JOIN permisos_sistema p ON p.id=rp.permiso_id WHERE r.clave=:role'
            ), {'role': role}).scalars())

        with patch.object(migration.op, 'get_bind', return_value=connection):
            migration.upgrade()
            migration.upgrade()
            for key in GRANTS:
                assert grants(key) == GRANTS[key], key
            connection.execute(sa.text(
                'INSERT INTO usuario_roles SELECT 9, id FROM roles_sistema WHERE clave=:role'
            ), {'role': migration.COST_ROLE})
            with pytest.raises(RuntimeError, match='Reasigna'):
                migration.downgrade()
            assert grants(migration.COST_ROLE) == GRANTS[migration.COST_ROLE]
            connection.execute(sa.text('DELETE FROM usuario_roles'))
            migration.downgrade()
            assert 'reports.generate' in grants('comercial')
            assert 'reports.generate' not in grants('produccion_oficina')
            migration.upgrade()
            assert grants(migration.COST_ROLE) == GRANTS[migration.COST_ROLE]
