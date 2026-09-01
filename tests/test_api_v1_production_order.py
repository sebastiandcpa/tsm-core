from models.catalogo_ot import CatalogoOT


def _order_id(app):
    with app.app_context():
        return CatalogoOT.query.filter_by(ot='2026-TEST').one().item


def test_production_order_requires_authentication(client, app):
    response = client.get(f'/api/v1/production/orders/{_order_id(app)}')

    assert response.status_code == 401
    assert response.get_json()['error']['code'] == 'AUTHENTICATION_REQUIRED'


def test_production_order_returns_explicit_real_read_contract(
    client, login, app, ids,
):
    login('viewer')
    response = client.get(f'/api/v1/production/orders/{ids["ot"]}')
    payload = response.get_json()['data']

    assert response.status_code == 200
    assert payload['order'] == {
        'id': ids['ot'],
        'number': '2026-TEST',
        'client': 'Cliente de prueba',
        'description': 'OT para pruebas de seguridad',
        'status': 'En Proceso',
        'dates': {'start': '2026-07-30', 'end': '2026-09-30'},
        'site': None,
    }
    assert payload['selected_packing_list']['id'] == ids['packing_list']
    assert payload['components'][0]['id'] == ids['component']
    assert payload['components'][0]['code'] == 'TEST-001'
    assert payload['components'][0]['progress'] == 0.0
    assert payload['summary']['fabrication_items'] == 1
    assert payload['summary']['packing_lists'] == 1
    assert payload['legacy_routes']['workspace'] == f'/produccion/{ids["ot"]}'
    assert payload['legacy_routes']['tracking'] == '/seguimiento/ot/2026-TEST'
    assert payload['capabilities']['view'] is True
    serialized = str(payload).lower()
    assert 'password' not in serialized
    assert 'process_weights' not in serialized


def test_production_order_can_select_real_packing_list(client, login, ids):
    login('viewer')
    response = client.get(
        f'/api/v1/production/orders/{ids["ot"]}'
        f'?packing_list_id={ids["packing_list"]}'
    )

    assert response.status_code == 200
    assert response.get_json()['data']['selected_packing_list']['name'] == 'PL DE PRUEBA'


def test_production_order_rejects_foreign_or_invalid_packing_list(
    client, login, ids,
):
    login('viewer')
    invalid = client.get(
        f'/api/v1/production/orders/{ids["ot"]}?packing_list_id=nope'
    )
    missing = client.get(
        f'/api/v1/production/orders/{ids["ot"]}?packing_list_id=999999'
    )

    assert invalid.status_code == 422
    assert invalid.get_json()['error']['code'] == 'INVALID_PACKING_LIST'
    assert missing.status_code == 404
    assert missing.get_json()['error']['code'] == 'PACKING_LIST_NOT_FOUND'


def test_production_order_uses_versioned_json_404(client, login):
    login('viewer')
    response = client.get('/api/v1/production/orders/999999')

    assert response.status_code == 404
    assert response.get_json()['error']['code'] == 'PRODUCTION_ORDER_NOT_FOUND'
