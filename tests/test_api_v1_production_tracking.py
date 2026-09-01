from datetime import date

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import ComponenteOT


def test_production_tracking_requires_authentication(client):
    response = client.get('/api/v1/production/tracking')

    assert response.status_code == 401
    assert response.get_json()['error']['code'] == 'AUTHENTICATION_REQUIRED'


def test_production_tracking_requires_summary_permission(client, login):
    login('admin')
    response = client.get('/api/v1/production/tracking')

    assert response.status_code == 403
    assert response.get_json()['error']['code'] == 'PERMISSION_DENIED'


def test_production_tracking_returns_explicit_supervisor_contract(
    app, client, login, ids
):
    with app.app_context():
        component = db.session.get(ComponenteOT, ids['component'])
        component.peso_total_kg = 100
        component.hab_real = 5
        db.session.commit()

    login('viewer')
    response = client.get('/api/v1/production/tracking')
    payload = response.get_json()['data']

    assert response.status_code == 200
    assert payload['meta'] == {
        'total_active': 1,
        'filtered': 1,
        'attention': 'all',
    }
    assert payload['summary']['active_orders'] == 1
    assert payload['summary']['prepared_orders'] == 1
    assert payload['summary']['total_weight_kg'] == 100.0
    order = payload['orders'][0]
    assert order['id'] == ids['ot']
    assert order['number'] == '2026-TEST'
    assert order['progress']['physical'] >= 0.0
    assert order['legacy_routes']['workspace'] == f"/produccion/{ids['ot']}"
    assert order['route']['processes']
    assert payload['processes']
    assert {'code', 'name', 'progress', 'total_weight_kg', 'advanced_weight_kg'} <= set(
        payload['processes'][0]
    )
    serialized = str(payload).lower()
    assert 'password' not in serialized
    assert 'dni' not in serialized
    assert 'process_weights' not in serialized


def test_production_tracking_filters_real_attention_and_search(
    app, client, login, ids
):
    with app.app_context():
        work_order = db.session.get(CatalogoOT, ids['ot'])
        work_order.fecha_iniciado = date(2019, 1, 1)
        work_order.fecha_termino = date(2020, 1, 1)
        db.session.commit()

    login('viewer')
    delayed = client.get(
        '/api/v1/production/tracking?search=2026-TEST&attention=delayed'
    )
    missing = client.get(
        '/api/v1/production/tracking?attention=unprepared'
    )

    assert delayed.status_code == 200
    assert delayed.get_json()['data']['meta']['filtered'] == 1
    assert delayed.get_json()['data']['orders'][0]['attention_codes'] == [
        'DUE_DATE_PASSED'
    ]
    assert missing.status_code == 200
    assert missing.get_json()['data']['orders'] == []


def test_production_tracking_rejects_invalid_filters(client, login):
    login('viewer')

    invalid_attention = client.get(
        '/api/v1/production/tracking?attention=unknown'
    )
    invalid_search = client.get(
        '/api/v1/production/tracking?search=' + ('x' * 101)
    )

    assert invalid_attention.status_code == 422
    assert invalid_attention.get_json()['error']['code'] == (
        'INVALID_ATTENTION_FILTER'
    )
    assert invalid_search.status_code == 422
    assert invalid_search.get_json()['error']['code'] == 'INVALID_SEARCH'
