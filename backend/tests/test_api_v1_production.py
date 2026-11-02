from datetime import date, timedelta

import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import ComponenteOT
from models.produccion import PackingList


def test_production_orders_requires_authentication(client):
    response = client.get('/api/v1/production/orders')

    assert response.status_code == 401
    assert response.get_json()['error']['code'] == 'AUTHENTICATION_REQUIRED'


def test_process_summary_consolidates_both_lots_regardless_of_selection(app, ids):
    from read_models.production_order_read_model import get_production_order_workspace
    with app.app_context():
        first = db.session.get(ComponenteOT, ids['component'])
        first.peso_total_kg = 100
        first.hab_real = 5
        second = PackingList(ot_id=ids['ot'], nombre='Segundo mástil', orden=1)
        db.session.add(second); db.session.flush()
        db.session.add(ComponenteOT(pl_id=second.id, marca='MA', cantidad=10, peso_total_kg=100, hab_real=0, tipo='fabricacion'))
        db.session.commit()
        for selected in (ids['packing_list'], second.id):
            workspace = get_production_order_workspace(ids['ot'], selected)
            process = next(row for row in workspace['process_summaries'] if row['code'] == 'hab')
            assert process['progress'] == 25


def test_production_orders_requires_permission(app, client, login, ids):
    # Recursos Humanos no tiene production.view. Con un rol asignado, el
    # usuario ya no cae en los permisos heredados de su campo «rol».
    from models.usuario import RolSistema, Usuario
    from utils.production_schema import ensure_production_storage_schema

    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave='recursos_humanos').one()]
        db.session.commit()
    login('admin')
    response = client.get('/api/v1/production/orders')

    assert response.status_code == 403
    assert response.get_json()['error']['code'] == 'PERMISSION_DENIED'


def test_production_orders_returns_explicit_execution_contract(
    app, client, login, ids
):
    with app.app_context():
        component = db.session.get(ComponenteOT, ids['component'])
        component.peso_total_kg = 100
        component.hab_real = 5
        db.session.get(CatalogoOT, ids['ot']).fecha_termino = date.today() + timedelta(days=1)
        db.session.commit()

    login('viewer')
    response = client.get('/api/v1/production/orders?page=1&page_size=10')
    payload = response.get_json()

    assert response.status_code == 200
    assert payload['meta'] == {
        'page': 1, 'page_size': 10, 'total': 1, 'total_pages': 1,
    }
    assert payload['summary'] == {
        'total': 1, 'in_progress': 1, 'prepared': 1, 'delayed': 0,
    }
    order = payload['data'][0]
    assert order['id'] == ids['ot']
    assert order['number'] == '2026-TEST'
    assert order['progress']['total_weight_kg'] == 100.0
    assert order['progress']['physical'] >= 0.0
    assert order['preparation'] == {
        'packing_lists': 1,
        'fabrication_items': 1,
        'supply_items': 0,
        'sites': [],
    }
    assert order['route']['total_processes'] == len(order['route']['processes'])
    assert order['legacy_routes']['workspace'] == f"/produccion/{ids['ot']}"
    serialized = str(payload).lower()
    assert 'password' not in serialized
    assert 'dni' not in serialized
    assert 'process_weights' not in serialized


def test_production_orders_filters_and_paginates_real_snapshot(
    app, client, login
):
    with app.app_context():
        db.session.add(CatalogoOT(
            ot='2026-SECOND',
            cliente='Otro cliente',
            fecha_iniciado=date(2026, 8, 1),
            fecha_termino=None,
            descripcion=None,
            estado='No Empezado',
        ))
        db.session.commit()

    login('viewer')
    filtered = client.get(
        '/api/v1/production/orders?search=SECOND&status=No%20Empezado&page_size=1'
    )
    payload = filtered.get_json()

    assert filtered.status_code == 200
    assert payload['meta']['total'] == 1
    assert payload['data'][0]['number'] == '2026-SECOND'
    assert payload['data'][0]['description'] is None
    assert payload['data'][0]['dates']['end'] is None
    assert 'No Empezado' in payload['facets']['statuses']


def test_production_orders_exposes_real_attention_codes(app, client, login, ids):
    with app.app_context():
        work_order = db.session.get(CatalogoOT, ids['ot'])
        work_order.fecha_iniciado = date(2019, 1, 1)
        work_order.fecha_termino = date(2020, 1, 1)
        db.session.commit()

    login('viewer')
    response = client.get('/api/v1/production/orders')
    order = response.get_json()['data'][0]

    assert response.status_code == 200
    assert order['attention_codes'] == ['DUE_DATE_PASSED']
    assert response.get_json()['summary']['delayed'] == 1


@pytest.mark.parametrize('state', ['Despachado', 'Anulado'])
def test_terminal_orders_do_not_require_packing_or_raise_delay_alerts(app, client, login, ids, state):
    with app.app_context():
        db.session.get(CatalogoOT, ids['ot']).fecha_termino = None
        db.session.add(CatalogoOT(
            ot='2026-FINAL', cliente='Cliente final', estado=state,
            fecha_iniciado=date(2020, 1, 1), fecha_termino=date(2020, 1, 2),
        ))
        db.session.commit()
    login('viewer')
    response = client.get('/api/v1/production/orders')
    assert response.status_code == 200
    payload = response.get_json()
    order = next(row for row in payload['data'] if row['number'] == '2026-FINAL')
    assert order['attention_codes'] == []
    assert payload['summary']['delayed'] == 0


def test_production_orders_rejects_invalid_query(client, login):
    login('viewer')

    pagination = client.get('/api/v1/production/orders?page_size=101')
    search = client.get('/api/v1/production/orders?search=' + ('x' * 101))

    assert pagination.status_code == 400
    assert pagination.get_json()['error']['code'] == 'INVALID_PAGINATION'
    assert search.status_code == 422
    assert search.get_json()['error']['code'] == 'INVALID_SEARCH'
