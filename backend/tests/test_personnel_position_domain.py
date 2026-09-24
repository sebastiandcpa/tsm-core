"""Personal de Producción domain and the end-to-end 0027 flow.

Positions are normalized catalog data, never free text: a worker has zero or one
active principal position (a foreign key) and zero-to-many secondary positions
through ``personal_puestos_produccion``.  There is no second worker model.

The integration test walks the real persistence path the SPA drives: positions,
worker, OT, packing list, normalized import, reload.
"""

import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import ComponenteOT, PackingList, PersonalProduccion
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema


def _assign(app, ids, *role_keys):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [
            RolSistema.query.filter_by(clave=key).one() for key in role_keys
        ]
        db.session.commit()


def _position(session, code, name):
    response = session.post('/api/v1/production/labor/positions', json={
        'codigo': code, 'nombre': name,
    })
    assert response.status_code == 201, response.get_data(as_text=True)
    return response.get_json()['data']['id']


# --------------------------------------------------------------------------
# Task 4 / 9 - capability matrix
# --------------------------------------------------------------------------

def test_administrator_alone_administers_personnel(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    assert session.get('/api/v1/production/labor/positions').status_code == 200
    assert session.get('/api/v1/production/labor/personnel').status_code == 200
    assert _position(session, 'HAB', 'Habilitador')


def test_production_office_alone_cannot_administer_personnel(app, client, ids, login):
    _assign(app, ids, 'produccion_oficina')
    session = login('admin')
    assert session.get('/api/v1/production/labor/positions').status_code == 403
    assert session.get('/api/v1/production/labor/personnel').status_code == 403
    assert session.post('/api/v1/production/labor/positions', json={
        'codigo': 'HAB', 'nombre': 'Habilitador',
    }).status_code == 403
    assert session.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Alguien',
    }).status_code == 403


def test_union_administers_personnel_and_runs_production(app, client, ids, login):
    """The union must not be gated on Producción Oficina, nor lose it."""
    _assign(app, ids, 'administrador_sistema', 'produccion_oficina')
    session = login('admin')
    assert session.get('/api/v1/production/labor/positions').status_code == 200
    assert session.get('/api/v1/production/labor/personnel').status_code == 200
    assert session.get('/api/v1/production/labor').status_code == 200
    assert session.get('/api/v1/production/orders').status_code == 200
    assert session.get(
        f"/api/produccion/packing_lists/{ids['ot']}"
    ).status_code == 200


# --------------------------------------------------------------------------
# Task 5 - position domain rules
# --------------------------------------------------------------------------

def test_worker_keeps_one_principal_and_many_secondary_positions(
    app, client, ids, login
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    principal = _position(session, 'HAB', 'Habilitador')
    second = _position(session, 'SOL', 'Soldador')
    third = _position(session, 'PIN', 'Pintor')

    created = session.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Rosa Medina',
        'puesto_principal_id': principal,
        'puestos_secundarios_ids': [second, third],
    })
    assert created.status_code == 201, created.get_data(as_text=True)
    worker = created.get_json()['data']
    assert worker['puesto_principal']['id'] == principal
    assert {p['id'] for p in worker['puestos_secundarios']} == {second, third}

    # Reload through the API: the normalized relation persisted.
    listed = session.get('/api/v1/production/labor/personnel').get_json()['data']
    stored = next(item for item in listed if item['id'] == worker['id'])
    assert stored['puesto_principal']['id'] == principal
    assert {p['id'] for p in stored['puestos_secundarios']} == {second, third}

    # ...and through the real persistence layer, not just the serializer.
    with app.app_context():
        person = db.session.get(PersonalProduccion, worker['id'])
        assert person.puesto_principal_id == principal
        assert {p.id for p in person.puestos_secundarios} == {second, third}


def test_principal_cannot_also_be_a_secondary_position(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    principal = _position(session, 'HAB', 'Habilitador')
    response = session.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Duplicado de puesto',
        'puesto_principal_id': principal,
        'puestos_secundarios_ids': [principal],
    })
    assert response.status_code == 400
    assert 'principal' in response.get_json()['error']['message'].lower()


def test_worker_may_have_no_principal_position(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    created = session.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Sin puesto asignado',
    })
    assert created.status_code == 201
    assert created.get_json()['data']['puesto_principal'] is None
    assert created.get_json()['data']['puestos_secundarios'] == []


def test_positions_are_a_catalog_reference_not_free_text(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    unknown = session.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Puesto inexistente', 'puesto_principal_id': 999999,
    })
    assert unknown.status_code == 400

    principal = _position(session, 'HAB', 'Habilitador')
    session.patch(f'/api/v1/production/labor/positions/{principal}', json={
        'activo': False,
    })
    inactive = session.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Puesto inactivo', 'puesto_principal_id': principal,
    })
    assert inactive.status_code == 400


def test_secondary_positions_reject_duplicates_and_can_be_replaced(
    app, client, ids, login
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    first = _position(session, 'HAB', 'Habilitador')
    second = _position(session, 'SOL', 'Soldador')

    # A repeated id is rejected outright rather than silently collapsed.
    duplicated = session.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Duplicado', 'puestos_secundarios_ids': [first, first, second],
    })
    assert duplicated.status_code == 400
    assert 'duplicados' in duplicated.get_json()['error']['message'].lower()

    worker_id = session.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Reasignable', 'puestos_secundarios_ids': [first, second],
    }).get_json()['data']['id']
    with app.app_context():
        person = db.session.get(PersonalProduccion, worker_id)
        assert sorted(p.id for p in person.puestos_secundarios) == sorted([first, second])

    # Replacing the set removes the ones no longer selected.
    updated = session.patch(f'/api/v1/production/labor/personnel/{worker_id}', json={
        'puestos_secundarios_ids': [second],
    })
    assert updated.status_code == 200
    assert {p['id'] for p in updated.get_json()['data']['puestos_secundarios']} == {second}
    with app.app_context():
        person = db.session.get(PersonalProduccion, worker_id)
        assert [p.id for p in person.puestos_secundarios] == [second]


# --------------------------------------------------------------------------
# Task 9 - end to end on a real 0027 schema
# --------------------------------------------------------------------------

def test_full_0027_flow_positions_worker_order_packing_list_import(
    app, client, ids, login
):
    """positions -> worker -> OT -> packing list -> import -> reload."""
    _assign(app, ids, 'administrador_sistema', 'produccion_oficina')
    session = login('admin')

    # 1-2. Two positions and a worker with principal + secondary.
    principal = _position(session, 'HAB', 'Habilitador')
    secondary = _position(session, 'SOL', 'Soldador')
    worker_id = session.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Operario Integración',
        'puesto_principal_id': principal,
        'puestos_secundarios_ids': [secondary],
    }).get_json()['data']['id']

    # 3-4. Reload and verify persistence.
    with app.app_context():
        person = db.session.get(PersonalProduccion, worker_id)
        assert person.nombre == 'Operario Integración'
        assert person.puesto_principal_id == principal
        assert [p.id for p in person.puestos_secundarios] == [secondary]

    # 5. Create an OT through the versioned REST contract.
    created_order = session.post('/api/v1/orders', json={
        'ot': '2026-INT-1', 'cliente': 'Cliente integración',
        'descripcion': 'Flujo completo 0027',
        'fecha_iniciado': '2026-07-01', 'fecha_termino': '2026-09-01',
        'estado': 'No Empezado',
    })
    assert created_order.status_code == 201, created_order.get_data(as_text=True)
    order_id = created_order.get_json()['data']['id']

    # 6. Packing List on that OT.
    packing = session.post('/api/produccion/packing_lists', json={
        'ot_id': order_id, 'nombre': 'PL integración',
    })
    assert packing.status_code == 201, packing.get_data(as_text=True)
    packing_list_id = packing.get_json()['pl']['id']

    # 7. Import the normalized component payload the SPA builds.
    with app.app_context():
        version = db.session.get(PackingList, packing_list_id).version
    imported = session.post('/api/produccion/importar', json={
        'pl_id': packing_list_id,
        'expected_version': version,
        'componentes': [{
            'marca': 'INT-001', 'cantidad': 4,
            'descripcion': 'Elemento de integración', 'tipo': 'fabricacion',
            'categoria': 'FABRICACION', 'unidad': 'UND',
            'estado_suministro': 'No requerido',
            'peso_unitario_kg': '10.0', 'alerta': False,
        }],
        'import_meta': {
            'schema_version': 1, 'archivo': 'integracion.xlsx', 'hoja': 'Hoja1',
            'site': 'Planta 1', 'ruta_codigo': 'GALVANIZADO',
            'ot_detectadas': ['2026-INT-1'], 'ot_diferencia_confirmada': False,
            'advertencias': [],
        },
    })
    assert imported.status_code == 200, imported.get_data(as_text=True)
    assert imported.get_json()['version'] > version

    # 8. Reload everything and verify it survived.
    with app.app_context():
        order = db.session.get(CatalogoOT, order_id)
        assert order.ot == '2026-INT-1'
        components = ComponenteOT.query.filter_by(pl_id=packing_list_id).all()
        assert [component.marca for component in components] == ['INT-001']
        assert components[0].cantidad == 4
        assert db.session.get(PersonalProduccion, worker_id) is not None

    reread = session.get(f'/api/v1/orders/{order_id}').get_json()['data']
    assert reread['number'] == '2026-INT-1'
    assert reread['version'] == 1
    names = [
        item['nombre']
        for item in session.get(
            f'/api/produccion/packing_lists/{order_id}'
        ).get_json()
    ]
    assert 'PL INTEGRACIÓN' in names


# --------------------------------------------------------------------------
# Task 7 - the union advertised by /auth/me
# --------------------------------------------------------------------------

GRANTED_BY_UNION = (
    'ot.create', 'ot.edit', 'ot.archive', 'users.manage',
    'production.personnel.rate.manage', 'production.view', 'production.edit',
    'production.process.edit', 'production.personnel.assign',
    'production.labor.view', 'production.labor.manage',
    'production.complete', 'ot.close',
)
# Lo que la matriz deja fuera de Producción Oficina. La unión con el
# administrador ya no sirve para probarlo: desde el 11/09 él tiene todo.
DENIED_TO_PRODUCTION_OFFICE = (
    'warehouse.view', 'reports.generate', 'production.labor_cost.view',
    'production.labor.view', 'production.labor.manage',
)


@pytest.mark.parametrize('permission', GRANTED_BY_UNION)
def test_auth_me_union_grants(app, client, ids, login, permission):
    _assign(app, ids, 'administrador_sistema', 'produccion_oficina')
    login('admin')
    permissions = set(
        client.get('/api/v1/auth/me').get_json()['data']['user']['permissions']
    )
    assert permission in permissions


@pytest.mark.parametrize('permission', DENIED_TO_PRODUCTION_OFFICE)
def test_auth_me_production_office_denies(app, client, ids, login, permission):
    _assign(app, ids, 'produccion_oficina')
    login('admin')
    permissions = set(
        client.get('/api/v1/auth/me').get_json()['data']['user']['permissions']
    )
    assert permission not in permissions
