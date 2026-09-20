"""Regression coverage for the additive business-role matrix."""

from db_config import db
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema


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
        assert commercial.has_permission('reports.generate')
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
