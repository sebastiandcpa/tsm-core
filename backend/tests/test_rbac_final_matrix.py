"""Regression coverage for the additive business-role matrix."""

from db_config import db
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema


def test_comercial_no_accede_a_horas_ni_costos(app, client, ids, login):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['viewer'])
        user.roles = [_role('comercial')]
        db.session.commit()
        assert not user.has_permission('production.labor.view')
        assert not user.has_permission('production.labor.manage')
        assert not user.has_permission('production.labor.audit')
        assert not user.has_permission('production.labor_cost.view')

    login('viewer')
    for path in (
        '/api/v1/production/labor/roster',
        '/api/v1/production/labor/daily?fecha=2026-09-30',
        '/api/v1/production/labor/metrics',
        '/api/v1/production/labor/differences?fecha=2026-09-30',
        '/api/v1/production/photo-inbox?fecha=2026-09-30',
    ):
        assert client.get(path).status_code == 403, path
    response = client.get(f"/api/v1/production/labor/orders/{ids['ot']}/breakdown")
    assert response.status_code == 403
    permissions = client.get('/api/v1/auth/me').get_json()['data']['user']['permissions']
    assert 'production.labor.view' not in permissions


def test_migracion_retira_solo_tareo_comercial_y_es_idempotente():
    import importlib.util
    from pathlib import Path
    from unittest.mock import patch
    import sqlalchemy as sa

    path = Path(__file__).parents[1] / 'migrations/versions/20260930_0078_comercial_sin_tareo.py'
    spec = importlib.util.spec_from_file_location('comercial_sin_tareo', path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = sa.create_engine('sqlite:///:memory:')
    with engine.begin() as connection:
        connection.execute(sa.text('CREATE TABLE roles_sistema (id INTEGER PRIMARY KEY, clave TEXT)'))
        connection.execute(sa.text('CREATE TABLE permisos_sistema (id INTEGER PRIMARY KEY, clave TEXT)'))
        connection.execute(sa.text('CREATE TABLE rol_permisos (rol_id INTEGER, permiso_id INTEGER, PRIMARY KEY (rol_id, permiso_id))'))
        connection.execute(sa.text("INSERT INTO roles_sistema VALUES (1, 'comercial'), (2, 'produccion_planta')"))
        keys = (*migration.REVOKED, 'production.labor_cost.view', 'ot.view')
        for index, key in enumerate(keys, 1):
            connection.execute(sa.text('INSERT INTO permisos_sistema VALUES (:id, :key)'), {'id': index, 'key': key})
            for role in (1, 2):
                connection.execute(sa.text('INSERT INTO rol_permisos VALUES (:role, :id)'), {'role': role, 'id': index})
        with patch.object(migration.op, 'get_bind', return_value=connection):
            migration.upgrade()
            migration.upgrade()
            assert connection.execute(sa.text('SELECT permiso_id FROM rol_permisos WHERE rol_id = 1 ORDER BY permiso_id')).scalars().all() == [4, 5]
            assert connection.execute(sa.text('SELECT COUNT(*) FROM rol_permisos WHERE rol_id = 2')).scalar() == 5
            migration.downgrade()
            assert connection.execute(sa.text('SELECT permiso_id FROM rol_permisos WHERE rol_id = 1 ORDER BY permiso_id')).scalars().all() == [1, 3, 4, 5]


def _role(key):
    return RolSistema.query.filter_by(clave=key).one()


def test_final_role_matrix_and_additive_union(app, client, ids, login):
    with app.app_context():
        ensure_production_storage_schema()
        admin = db.session.get(Usuario, ids['users']['admin'])
        administrator_role = _role('administrador_sistema')
        office_role = _role('produccion_oficina')
        warehouse_role = _role('almacen')
        commercial_role = _role('comercial')
        management_role = _role('gerencia')
        admin.roles = [administrator_role]
        warehouse = Usuario(
            username='warehouse-only', nombre='Warehouse only', rol='viewer',
            activo=True, password_hash=admin.password_hash, roles=[warehouse_role],
        )
        commercial = Usuario(
            username='commercial-only', nombre='Commercial only', rol='viewer',
            activo=True, password_hash=admin.password_hash, roles=[commercial_role],
        )
        management = Usuario(
            username='management-only', nombre='Management only', rol='viewer',
            activo=True, password_hash=admin.password_hash, roles=[management_role],
        )
        db.session.add_all([warehouse, commercial, management])
        db.session.commit()
        # La matriz de acceso da los nueve módulos al administrador, así que
        # ya no se queda fuera de producción ni de reportes.
        assert admin.has_permission('ot.create')
        assert admin.has_permission('production.view')
        assert admin.has_permission('production.order.view')
        assert admin.has_permission('reports.generate')
        assert admin.has_permission('warehouse.view')
        # El administrador registra las horas en planta y responde por lo que
        # cuestan, así que también ve su costo.
        assert admin.has_permission('production.labor_cost.view')

        # La unión sigue siendo aditiva: añadir roles nunca quita nada.
        antes = {
            permiso.clave
            for rol in admin.roles for permiso in rol.permisos
        }
        admin.roles.append(office_role)
        admin.roles.append(commercial_role)
        db.session.commit()
        for clave in antes:
            assert admin.has_permission(clave)
        # Producción Oficina no aporta nada de tareo, y la unión no lo inventa.
        assert not office_role.permisos or not any(
            permiso.clave.startswith('production.labor')
            for permiso in office_role.permisos
        )

        # Cada rol por separado ve exactamente sus módulos.
        assert warehouse.has_permission('warehouse.view')
        assert warehouse.has_permission('ot.view')          # Órdenes: SÍ
        assert not warehouse.has_permission('reports.view')  # Reportes: NO
        assert not commercial.has_permission('reports.generate')
        assert office_role.permisos and any(p.clave == 'reports.generate' for p in office_role.permisos)
        assert commercial.has_permission('production.view')       # Seguimiento
        assert not commercial.has_permission('production.order.view')
        assert not commercial.has_permission('requirements.view')
        assert management.has_permission('production.labor_cost.view')
        assert not management.has_permission('production.edit')
        assert not management.has_permission('reports.view')

    login('admin')
    # The assigned roles above are unioned at request time, rather than an
    # administrator bypass being used by the controller.
    assert client.get('/api/v1/production/orders').status_code == 200
    assert client.get('/api/v1/orders/1/workspace').status_code == 200


def test_administrator_configures_rates_and_sees_labor_cost(app, client, ids, login):
    """Mantener el jornal y ver el costo son capacidades distintas.

    Siguen separadas: Gerencia ve el costo sin poder tocar los jornales. Lo
    que cambió es que el administrador tiene ambas, porque es quien carga las
    horas y quien responde por lo que cuestan.
    """
    with app.app_context():
        ensure_production_storage_schema()
        admin = db.session.get(Usuario, ids['users']['admin'])
        admin.roles = [_role('administrador_sistema')]
        management = db.session.get(Usuario, ids['users']['viewer'])
        management.roles = [_role('gerencia')]
        db.session.commit()

        # El administrador mantiene el jornal y las horas base, y ve el costo.
        assert admin.has_permission('production.personnel.rate.manage')
        assert admin.has_permission('production.labor_cost.view')

        # Gerencia ve el costo sin poder reconfigurar los jornales.
        assert management.has_permission('production.labor_cost.view')
        assert not management.has_permission('production.personnel.rate.manage')
        assert not management.has_permission('production.edit')


def test_administrator_can_set_and_read_personnel_rate(app, client, ids, login):
    with app.app_context():
        ensure_production_storage_schema()
        admin = db.session.get(Usuario, ids['users']['admin'])
        admin.roles = [_role('administrador_sistema')]
        db.session.commit()

    session = login('admin')
    created = session.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Operario de prueba',
        'jornal_actual': '120.00',
        'horas_base_jornal': '8.000',
    })
    assert created.status_code in (200, 201)
    payload = created.get_json()['data']
    # The rate is configuration and is returned to whoever may maintain it.
    assert payload['jornal_actual'] == '120.00'
    assert payload['horas_base_jornal'] == '8.000'

    listed = session.get('/api/v1/production/labor/personnel')
    assert listed.status_code == 200
    assert listed.get_json()['data'][0]['jornal_actual'] == '120.00'

    # El tareo entra en "Producción por OT", que la matriz concede al
    # administrador; el costo sigue fuera.
    assert session.get('/api/v1/production/labor').status_code == 200
