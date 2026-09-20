"""Multi-role capability union, verified end to end against real endpoints.

Roles are additive: a user holding administrador_sistema AND produccion_oficina
must receive the capabilities of BOTH simultaneously.  Neither role alone may
grant the other's surface.  These tests pin the server-side contract that the
React client consumes through /api/v1/auth/me.
"""

import pytest

from db_config import db
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema


# La matriz de acceso da a administrador_sistema los nueve módulos, así que
# ya contiene todo lo de produccion_oficina. Lo que sigue siendo exclusivo del
# administrador es la gestión de la instalación y los módulos que la oficina no
# ve.
ADMIN_ONLY = ('users.manage', 'roles.manage', 'permissions.manage',
              'settings.manage', 'audit.view', 'warehouse.view',
              'reports.view', 'requirements.delete',
              'production.personnel.rate.manage')
# Sin tareo: por decisión del proyecto las horas del personal se coordinan
# sólo entre Gerencia y el coordinador de planta, y la oficina no participa.
OFFICE = ('ot.create', 'ot.edit', 'ot.archive', 'ot.close',
          'production.view', 'production.edit', 'production.process.edit',
          'production.personnel.assign', 'production.complete',
          'production.order.view', 'requirements.create')

# Pareja realmente disjunta con la que comprobar exclusividad y unión: ambos
# roles comparten el seguimiento, pero Reportes es sólo de Comercial y
# Requerimientos sólo de Logística.
COMERCIAL_ONLY = ('reports.view', 'reports.generate', 'reports.export')
LOGISTICA_ONLY = ('requirements.view', 'requirements.edit',
                  'requirements.status', 'requirements.export',
                  'logistics.view', 'logistics.dispatch.create')


def _assign(app, ids, *role_keys):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [
            RolSistema.query.filter_by(clave=key).one() for key in role_keys
        ]
        db.session.commit()
        return {
            permission.clave
            for role in user.roles
            for permission in role.permisos
        }


def _me(client):
    response = client.get('/api/v1/auth/me')
    assert response.status_code == 200
    return response.get_json()['data']['user']


@pytest.mark.parametrize('roles,granted,denied', [
    (('comercial',), COMERCIAL_ONLY, LOGISTICA_ONLY),
    (('logistica',), LOGISTICA_ONLY, COMERCIAL_ONLY),
    (('produccion_oficina',), OFFICE, ADMIN_ONLY),
])
def test_single_role_grants_only_its_own_capabilities(
    app, client, ids, login, roles, granted, denied
):
    _assign(app, ids, *roles)
    login('admin')
    permissions = set(_me(client)['permissions'])
    assert set(granted) <= permissions
    assert not (set(denied) & permissions)


def test_auth_me_returns_the_union_of_both_roles(app, client, ids, login):
    expected = _assign(app, ids, 'comercial', 'logistica')
    login('admin')
    user = _me(client)

    assert sorted(user['roles']) == ['comercial', 'logistica']
    permissions = set(user['permissions'])
    # Every grant of either role is present simultaneously.
    assert set(COMERCIAL_ONLY) <= permissions
    assert set(LOGISTICA_ONLY) <= permissions
    # /auth/me advertises exactly what the union actually holds.
    assert permissions == expected
    # The union must not manufacture capabilities neither role has.
    assert 'warehouse.view' not in permissions
    assert 'users.manage' not in permissions
    assert 'production.order.view' not in permissions
    # Comercial cotiza, así que sí trae el costo de mano de obra; Logística no
    # aporta nada de tareo y la unión no se lo inventa por su cuenta.
    assert 'production.labor_cost.view' in permissions
    assert 'production.labor.manage' not in permissions


def test_admin_reaches_every_module_of_the_matrix(app, client, ids, login):
    """"Acceso a todo": el administrador ya no se queda fuera de producción."""
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    assert session.get(f"/api/produccion/packing_lists/{ids['ot']}").status_code == 200
    assert session.get('/api/v1/production/orders').status_code == 200
    assert session.get('/api/v1/dashboard').status_code == 200
    assert session.get('/api/v1/reports/orders').status_code == 200


def test_comercial_alone_cannot_reach_requirements(app, client, ids, login):
    _assign(app, ids, 'comercial')
    session = login('admin')
    assert session.get('/api/v1/requirements').status_code == 403
    # Ni el detalle editable de una OT, que la matriz le cierra.
    assert session.get(
        f"/api/v1/production/orders/{ids['ot']}"
    ).status_code == 403


def test_logistica_alone_cannot_reach_reports_or_warehouse(app, client, ids, login):
    _assign(app, ids, 'logistica')
    session = login('admin')
    assert session.get('/api/v1/reports/orders').status_code == 403
    assert session.get('/api/v1/warehouse/orders').status_code == 403
    # Requerimientos sí, que es su módulo.
    assert session.get('/api/v1/requirements').status_code == 200


def test_union_grants_work_orders_and_packing_list_together(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema', 'produccion_oficina')
    session = login('admin')

    # administrador_sistema half of the union.
    created = session.post('/catalogo-ot/guardar', json={
        'modo': 'create', 'ot': '2026-UNION-2', 'cliente': 'Cliente',
        'fecha_iniciado': '2026-07-30', 'fecha_termino': '2026-08-30',
        'descripcion': 'Creada por la unión de roles', 'estado': 'No Empezado',
    })
    assert created.status_code == 200, created.get_data(as_text=True)

    edited = session.post('/catalogo-ot/guardar', json={
        'modo': 'edit', 'ot': '2026-UNION-2', 'cliente': 'Cliente editado',
        'fecha_iniciado': '2026-07-30', 'fecha_termino': '2026-08-30',
        'descripcion': 'Editada por la unión de roles', 'estado': 'En Proceso',
        'expected_version': 1,
    })
    assert edited.status_code == 200, edited.get_data(as_text=True)

    # produccion_oficina half of the union, same session.
    assert session.get(f"/api/produccion/packing_lists/{ids['ot']}").status_code == 200
    packing = session.post('/api/produccion/packing_lists', json={
        'ot_id': ids['ot'], 'nombre': 'PL por unión de roles',
    })
    assert packing.status_code in (200, 201), packing.get_data(as_text=True)
    assert session.get('/api/v1/production/orders').status_code == 200


def test_personnel_administration_belongs_to_the_administrator(app, client, ids, login):
    _assign(app, ids, 'produccion_oficina')
    office = login('admin')
    # Personal de Producción es un módulo que la matriz cierra a la oficina.
    assert office.get('/api/v1/production/labor/personnel').status_code == 403
    assert office.get('/api/v1/production/labor/positions').status_code == 403
    # El tareo tampoco: las horas quedan entre Gerencia y planta.
    assert office.get('/api/v1/production/labor').status_code == 403

    _assign(app, ids, 'administrador_sistema')
    admin = login('admin')
    assert admin.get('/api/v1/production/labor/personnel').status_code == 200
    assert admin.get('/api/v1/production/labor/positions').status_code == 200


def test_union_reaches_personnel_and_tareo_at_once(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema', 'produccion_oficina')
    session = login('admin')
    assert session.get('/api/v1/production/labor/personnel').status_code == 200
    assert session.get('/api/v1/production/labor/positions').status_code == 200
    assert session.get('/api/v1/production/labor').status_code == 200
    # El costo lo aporta el administrador, que es quien registra las horas y
    # responde por lo que cuestan. Producción Oficina no aporta nada de tareo.
    assert 'production.labor_cost.view' in set(_me(session)['permissions'])


def test_auth_me_advertises_grants_outside_the_canonical_catalog(app, client, ids, login):
    """A permission created through permissions.manage is enforced AND advertised.

    Filtering the response by PERMISSION_SEED alone under-reported any grant an
    administrator added at runtime, so the client saw a narrower capability set
    than the API actually honours.
    """
    from models.usuario import PermisoSistema

    with app.app_context():
        ensure_production_storage_schema()
        custom = PermisoSistema(
            clave='custom.capability', nombre='Capacidad a medida'
        )
        db.session.add(custom)
        user = db.session.get(Usuario, ids['users']['admin'])
        office = RolSistema.query.filter_by(clave='produccion_oficina').one()
        office.permisos.append(custom)
        user.roles = [
            RolSistema.query.filter_by(clave='administrador_sistema').one(),
            office,
        ]
        db.session.commit()
        assert user.has_permission('custom.capability')

    login('admin')
    permissions = set(_me(client)['permissions'])
    assert 'custom.capability' in permissions
    # The union still carries both roles' catalog grants.
    assert set(ADMIN_ONLY) <= permissions
    assert set(OFFICE) <= permissions


def test_auth_me_never_advertises_inert_legacy_aliases(app, client, ids, login):
    """Legacy vocabulary is an alias, never an additional capability."""
    from models.usuario import PermisoSistema

    with app.app_context():
        ensure_production_storage_schema()
        legacy = PermisoSistema.query.filter_by(clave='produccion.ver').first()
        if legacy is None:
            legacy = PermisoSistema(clave='produccion.ver', nombre='Legacy')
            db.session.add(legacy)
        admin_role = RolSistema.query.filter_by(
            clave='administrador_sistema'
        ).one()
        admin_role.permisos.append(legacy)
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [admin_role]
        db.session.commit()

    login('admin')
    permissions = set(_me(client)['permissions'])
    # El alias heredado nunca se anuncia como capacidad propia.
    assert 'produccion.ver' not in permissions
    # Y no añade nada: `production.view` está porque el rol lo tiene en la
    # matriz, no porque el alias lo conceda.
    assert 'production.view' in permissions
