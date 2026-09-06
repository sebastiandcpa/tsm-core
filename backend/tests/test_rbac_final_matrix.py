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
        assert admin.has_permission('ot.create')
        assert not admin.has_permission('production.view')
        assert not admin.has_permission('reports.generate')
        assert not admin.has_permission('production.labor_cost.view')
        admin.roles.append(office_role)
        db.session.commit()
        assert admin.has_permission('production.view')
        assert not admin.has_permission('reports.generate')
        admin.roles.append(commercial_role)
        db.session.commit()
        assert admin.has_permission('production.view')
        assert admin.has_permission('reports.generate')
        assert not admin.has_permission('warehouse.view')
        assert warehouse.has_permission('warehouse.view') and not warehouse.has_permission('ot.view')
        assert commercial.has_permission('reports.generate') and not commercial.has_permission('production.view')
        assert management.has_permission('production.labor_cost.view') and not management.has_permission('production.edit')

    login('admin')
    # The assigned roles above are unioned at request time, rather than an
    # administrator bypass being used by the controller.
    assert client.get('/api/v1/production/orders').status_code == 200
    assert client.get('/api/v1/orders/1/workspace').status_code == 200


def test_administrator_configures_rates_without_labor_cost_visibility(app, client, ids, login):
    """Personnel setup and confidential cost analytics are separate capabilities."""
    with app.app_context():
        ensure_production_storage_schema()
        admin = db.session.get(Usuario, ids['users']['admin'])
        admin.roles = [_role('administrador_sistema')]
        management = db.session.get(Usuario, ids['users']['viewer'])
        management.roles = [_role('gerencia')]
        db.session.commit()

        # Administrator maintains the CURRENT jornal/base hours...
        assert admin.has_permission('production.personnel.rate.manage')
        # ...but never sees historical OT labor cost.
        assert not admin.has_permission('production.labor_cost.view')
        assert not admin.has_permission('production.labor.view')

        # Gerencia is the only role with confidential labor-cost visibility and
        # cannot reconfigure personnel rates.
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

    # Tareo records remain gated by production.labor_cost.view, which the
    # Administrator does not hold.
    assert session.get('/api/v1/production/labor').status_code == 403
