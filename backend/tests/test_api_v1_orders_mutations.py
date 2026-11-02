"""Versioned REST contract for OT mutations, as consumed by the React client.

The SPA calls POST /api/v1/orders and PATCH /api/v1/orders/<id> with the payload
shape declared in frontend/src/features/orders/api.ts, and reads
``data.version`` from GET /api/v1/orders/<id> to drive optimistic concurrency.
These tests pin that contract and the capability rules behind it.
"""

import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT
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


def _payload(code, **overrides):
    body = {
        'ot': code,
        'cliente': 'Cliente REST',
        'descripcion': 'Creada por el contrato REST versionado',
        'fecha_iniciado': '2026-07-30',
        'fecha_termino': '2026-08-30',
        'estado': 'No Empezado',
    }
    body.update(overrides)
    return body


def _error_code(response):
    body = response.get_json() or {}
    return (body.get('error') or {}).get('code')


@pytest.mark.parametrize('state', ['Despachado', 'Anulado'])
def test_catalog_states_can_be_saved_without_manufacturing_events(app, client, ids, login, state):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    created = session.post('/api/v1/orders', json=_payload('2026-NEWSTATE', estado=state))
    assert created.status_code == 201, created.get_data(as_text=True)
    order = created.get_json()['data']
    assert order['status'] == state
    assert order['fechas']['fecha_despacho_real'] is None
    edited = session.patch(f"/api/v1/orders/{ids['ot']}", json=_payload(
        '2026-TEST', estado=state, expected_version=1,
    ))
    assert edited.status_code == 200, edited.get_data(as_text=True)
    assert edited.get_json()['data']['status'] == state


def test_get_order_exposes_version_for_the_edit_form(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    response = session.get(f"/api/v1/orders/{ids['ot']}")
    assert response.status_code == 200
    order = response.get_json()['data']
    assert order['version'] == 1
    # Every field OrderFormPage populates must be present.
    assert order['number'] == '2026-TEST'
    assert order['client'] is not None
    assert 'description' in order
    assert order['dates']['start'] == '2026-07-30'
    assert order['dates']['end'] == '2026-09-30'
    assert order['status'] is not None
    # No internal leakage from the frozen table.
    for leaked in ('archivado_por_id', 'fecha_actualizacion', 'process_weights'):
        assert leaked not in order


def test_create_order_returns_201_and_the_order_resource(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    response = session.post('/api/v1/orders', json=_payload('2026-REST-1'))
    assert response.status_code == 201, response.get_data(as_text=True)
    order = response.get_json()['data']
    assert order['number'] == '2026-REST-1'
    assert order['client'] == 'Cliente REST'
    assert order['description'] == 'Creada por el contrato REST versionado'
    assert order['version'] == 1
    assert isinstance(order['id'], int)

    with app.app_context():
        stored = CatalogoOT.query.filter_by(ot='2026-REST-1').one()
        assert stored.cliente == 'Cliente REST'
        assert stored.version == 1


def test_create_order_allows_an_empty_fabrication_end(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')

    response = session.post(
        '/api/v1/orders', json=_payload('2026-REST-OPEN', fecha_termino=''),
    )

    assert response.status_code == 201, response.get_data(as_text=True)
    assert response.get_json()['data']['dates']['end'] is None


def test_create_order_rejects_a_duplicate_code(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    assert session.post('/api/v1/orders', json=_payload('2026-REST-2')).status_code == 201
    duplicate = session.post('/api/v1/orders', json=_payload('2026-REST-2'))
    assert duplicate.status_code == 409
    assert _error_code(duplicate) == 'ORDER_CODE_EXISTS'


def test_create_without_manufacturing_start_and_correct_dates_without_reason(app, client, ids, login, migrated_schema):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    response = session.post('/api/v1/orders', json=_payload('2026-SIN-INICIO', fecha_iniciado='', fecha_termino='', doc_fecha_inicio='2026-09-08', doc_fecha_termino='2026-09-11'))
    assert response.status_code == 201, response.get_json()
    order = response.get_json()['data']
    assert order['dates']['start'] is None
    assert order['dates']['doc_start'] == '2026-09-08'
    assert order['dates']['doc_commitment'] == '2026-09-11'
    response = session.patch(f"/api/v1/orders/{order['id']}", json=_payload('2026-SIN-INICIO', expected_version=1))
    assert response.status_code == 200, response.get_json()
    response = session.patch(f"/api/v1/orders/{order['id']}", json=_payload('2026-SIN-INICIO', fecha_termino='2026-09-01', expected_version=2))
    assert response.status_code == 200, response.get_json()
    updated = response.get_json()['data']
    assert updated['dates']['doc_commitment'] == '2026-09-11'
    assert updated['fechas']['fecha_fin_fabricacion_configurada'] == '2026-09-01'
    with app.app_context():
        from read_models.production_order_read_model import get_production_order_workspace
        assert get_production_order_workspace(order['id'])['order']['dates'] == {'start': '2026-09-08', 'end': '2026-09-11'}


@pytest.mark.parametrize('overrides,expected', [
    ({'ot': 'no'}, 'INVALID_ORDER'),
    ({'cliente': ''}, 'INVALID_ORDER'),
    ({'estado': 'Inventado'}, 'INVALID_ORDER'),
    ({'fecha_termino': '2026-07-01'}, 'INVALID_ORDER'),
    ({'fecha_iniciado': '30/07/2026'}, 'INVALID_ORDER'),
])
def test_create_order_validation_is_reported_as_400(
    app, client, ids, login, overrides, expected
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    response = session.post('/api/v1/orders', json=_payload('2026-REST-9', **overrides))
    assert response.status_code == 400
    assert _error_code(response) == expected


def test_update_order_applies_changes_and_increments_version(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    created = session.post('/api/v1/orders', json=_payload('2026-REST-3'))
    order_id = created.get_json()['data']['id']

    updated = session.patch(f'/api/v1/orders/{order_id}', json=_payload(
        '2026-REST-3', cliente='Cliente actualizado', estado='En Proceso',
        expected_version=1,
    ))
    assert updated.status_code == 200, updated.get_data(as_text=True)
    order = updated.get_json()['data']
    assert order['client'] == 'Cliente actualizado'
    assert order['status'] == 'En Proceso'
    assert order['version'] == 2

    # The resource read back agrees with the mutation response.
    reread = session.get(f'/api/v1/orders/{order_id}').get_json()['data']
    assert reread['version'] == 2
    assert reread['client'] == 'Cliente actualizado'


def test_update_order_404_for_a_missing_order(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    response = session.patch('/api/v1/orders/999999', json=_payload(
        '2026-REST-4', expected_version=1,
    ))
    assert response.status_code == 404
    assert _error_code(response) == 'ORDER_NOT_FOUND'


def test_update_order_refuses_to_rewrite_the_order_code(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    order_id = session.post(
        '/api/v1/orders', json=_payload('2026-REST-5')
    ).get_json()['data']['id']
    response = session.patch(f'/api/v1/orders/{order_id}', json=_payload(
        '2026-REST-5-RENAMED', expected_version=1,
    ))
    assert response.status_code == 409
    assert _error_code(response) == 'ORDER_CODE_IMMUTABLE'


def test_optimistic_concurrency_rejects_a_stale_version(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    order_id = session.post(
        '/api/v1/orders', json=_payload('2026-REST-6')
    ).get_json()['data']['id']

    # Read the current version, then update with it: success.
    version = session.get(f'/api/v1/orders/{order_id}').get_json()['data']['version']
    assert version == 1
    first = session.patch(f'/api/v1/orders/{order_id}', json=_payload(
        '2026-REST-6', cliente='Primera edición', expected_version=version,
    ))
    assert first.status_code == 200
    assert first.get_json()['data']['version'] == 2

    # A second update replaying the stale version must not overwrite it.
    stale = session.patch(f'/api/v1/orders/{order_id}', json=_payload(
        '2026-REST-6', cliente='Edición perdida', expected_version=version,
    ))
    assert stale.status_code == 409
    body = stale.get_json()
    assert body['error']['code'] == 'ORDER_VERSION_CONFLICT'
    # The client is told which version to reload.
    assert body['error']['current_version'] == 2

    # The concurrent edit survived untouched.
    current = session.get(f'/api/v1/orders/{order_id}').get_json()['data']
    assert current['client'] == 'Primera edición'
    assert current['version'] == 2


def test_update_order_requires_an_expected_version(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    order_id = session.post(
        '/api/v1/orders', json=_payload('2026-REST-7')
    ).get_json()['data']['id']
    response = session.patch(
        f'/api/v1/orders/{order_id}', json=_payload('2026-REST-7')
    )
    assert response.status_code == 400
    assert _error_code(response) == 'INVALID_ORDER'


def test_unauthenticated_requests_are_401(client):
    assert client.post('/api/v1/orders', json=_payload('2026-REST-8')).status_code == 401
    assert client.patch('/api/v1/orders/1', json=_payload('2026-REST-8')).status_code == 401


def test_production_office_creates_and_edits_orders(app, client, ids, login):
    """La matriz: Producción Oficina «puede hacer casi todo» con las órdenes."""
    _assign(app, ids, 'produccion_oficina')
    session = login('admin')
    created = session.post('/api/v1/orders', json=_payload('2026-REST-OFF'))
    assert created.status_code == 201, created.get_data(as_text=True)
    order_id = created.get_json()['data']['id']
    patched = session.patch(f'/api/v1/orders/{order_id}', json=_payload(
        '2026-REST-OFF', cliente='Editado por Producción Oficina', expected_version=1,
    ))
    assert patched.status_code == 200, patched.get_data(as_text=True)


def test_a_role_without_order_permissions_cannot_mutate_orders(app, client, ids, login):
    """Comercial consulta las OT pero no las crea ni las edita."""
    _assign(app, ids, 'comercial')
    session = login('admin')
    created = session.post('/api/v1/orders', json=_payload('2026-REST-COM'))
    assert created.status_code == 403
    assert _error_code(created) == 'PERMISSION_DENIED'
    patched = session.patch(f"/api/v1/orders/{ids['ot']}", json=_payload(
        '2026-TEST', expected_version=1,
    ))
    assert patched.status_code == 403


def test_role_union_creates_and_edits_orders(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema', 'produccion_oficina')
    session = login('admin')
    created = session.post('/api/v1/orders', json=_payload('2026-REST-UNION'))
    assert created.status_code == 201
    order_id = created.get_json()['data']['id']
    updated = session.patch(f'/api/v1/orders/{order_id}', json=_payload(
        '2026-REST-UNION', cliente='Editado por la unión', expected_version=1,
    ))
    assert updated.status_code == 200
    assert updated.get_json()['data']['client'] == 'Editado por la unión'


def test_legacy_endpoint_still_works_on_the_same_domain_service(app, client, ids, login):
    """The historical endpoint is preserved and shares one implementation."""
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    legacy = session.post('/catalogo-ot/guardar', json={
        'modo': 'create', **_payload('2026-LEGACY-1'),
    })
    assert legacy.status_code == 200, legacy.get_data(as_text=True)
    assert legacy.get_json()['version'] == 1

    # An OT created through the legacy endpoint is editable through REST.
    with app.app_context():
        order_id = CatalogoOT.query.filter_by(ot='2026-LEGACY-1').one().item
    updated = session.patch(f'/api/v1/orders/{order_id}', json=_payload(
        '2026-LEGACY-1', cliente='Editada por REST', expected_version=1,
    ))
    assert updated.status_code == 200
    assert updated.get_json()['data']['version'] == 2

    # ...and the legacy endpoint enforces the same stale-version rule.
    stale = session.post('/catalogo-ot/guardar', json={
        'modo': 'edit', **_payload('2026-LEGACY-1', expected_version=1),
    })
    assert stale.status_code == 409
    assert stale.get_json()['current_version'] == 2
