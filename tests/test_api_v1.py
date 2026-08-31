from models.catalogo_ot import CatalogoOT


def test_auth_context_is_safe_when_unauthenticated(client):
    response = client.get('/api/v1/auth/me')

    assert response.status_code == 200
    assert response.get_json() == {
        'data': {'authenticated': False, 'user': None},
    }
    assert response.headers['Cache-Control'] == 'no-store'


def test_auth_context_exposes_only_frontend_context(client, login):
    login('viewer')
    response = client.get('/api/v1/auth/me')
    payload = response.get_json()['data']

    assert response.status_code == 200
    assert payload['authenticated'] is True
    assert payload['user']['display_name'] == 'Viewer'
    assert 'ot.view' in payload['user']['permissions']
    serialized = str(payload).lower()
    assert 'password' not in serialized
    assert 'password_hash' not in serialized


def test_orders_requires_authentication(client):
    response = client.get('/api/v1/orders')

    assert response.status_code == 401
    assert response.get_json()['error']['code'] == 'AUTHENTICATION_REQUIRED'


def test_orders_requires_permission(client, login):
    login('admin')
    response = client.get('/api/v1/orders')

    assert response.status_code == 403
    assert response.get_json()['error']['code'] == 'PERMISSION_DENIED'


def test_orders_returns_explicit_paginated_contract(client, login):
    login('viewer')
    response = client.get('/api/v1/orders?page=1&page_size=10')
    payload = response.get_json()

    assert response.status_code == 200
    assert payload['meta'] == {
        'page': 1,
        'page_size': 10,
        'total': 1,
        'total_pages': 1,
    }
    assert payload['data'][0] == {
        'id': payload['data'][0]['id'],
        'number': '2026-TEST',
        'client': 'Cliente de prueba',
        'description': 'OT para pruebas de seguridad',
        'status': 'En Proceso',
        'dates': {'start': '2026-07-30', 'end': '2026-09-30'},
        'progress': {'production': 0.0, 'warehouse': 0.0},
    }
    serialized = str(payload).lower()
    assert 'password' not in serialized
    assert 'process_weights' not in serialized


def test_orders_supports_real_search(client, login):
    login('viewer')
    response = client.get('/api/v1/orders?search=NO-EXISTE')

    assert response.status_code == 200
    assert response.get_json()['data'] == []
    assert response.get_json()['meta']['total'] == 0


def test_orders_rejects_invalid_pagination(client, login):
    login('viewer')
    response = client.get('/api/v1/orders?page_size=101')

    assert response.status_code == 400
    assert response.get_json()['error']['code'] == 'INVALID_PAGINATION'


def test_order_detail_returns_summary_from_real_read_models(client, login, app):
    login('viewer')
    with app.app_context():
        order_id = CatalogoOT.query.filter_by(ot='2026-TEST').one().item

    response = client.get(f'/api/v1/orders/{order_id}')
    payload = response.get_json()['data']

    assert response.status_code == 200
    assert payload['id'] == order_id
    assert payload['number'] == '2026-TEST'
    assert payload['site'] is None
    assert payload['summary']['packing_lists'] == 1
    assert payload['summary']['fabrication_items'] == 1
    assert payload['legacy_routes']['production'] == f'/produccion/{order_id}'
    assert 'warehouse' not in payload['legacy_routes']
    assert payload['dates']['start'] == '2026-07-30'


def test_order_detail_uses_versioned_json_404(client, login):
    login('viewer')
    response = client.get('/api/v1/orders/999999')

    assert response.status_code == 404
    assert response.get_json() == {
        'error': {
            'code': 'ORDER_NOT_FOUND',
            'message': 'La orden solicitada no existe.',
        },
    }
