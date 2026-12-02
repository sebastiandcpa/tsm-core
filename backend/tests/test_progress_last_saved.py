"""El avance informa cuándo se guardó por última vez: el borrador abierto y el avance del día publicado."""
from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import PackingList
from services import packing_progress_sharing as sharing
from utils.plant_time import plant_day
from test_packing_progress import path, setup


def test_last_saved_follows_the_draft_and_then_the_closed_day(app, ids, login, migrated_schema):
    session = setup(app, ids, login)
    date = plant_day().isoformat()
    route = f"/api/v1/production/orders/{ids['ot']}/jornada"
    assert session.get(path(ids)).json['data']['last_saved'] == {'published': None, 'draft': None}

    move = {'id': str(ids['component']), 'from': 'pending', 'to': 'enabled', 'quantity': 4}
    saved = session.post(route, json=dict(action='save', date=date, expected_version=0, packing_id=ids['packing_list'],
                                          base_version=0, packing_version=1, moves=[move]))
    assert saved.status_code == 200, saved.json
    draft = session.get(path(ids)).json['data']['last_saved']
    assert draft['published'] is None
    assert draft['draft']['date'] == date and draft['draft']['at'].endswith('Z')
    # El último movimiento del borrador, con el código de la pieza.
    assert draft['draft']['change'] == {'code': 'TEST-001', 'from': 'pending', 'to': 'enabled', 'quantity': 4, 'codes': 1}
    # Al consultar un corte se muestra lo publicado a esa fecha, no el borrador de hoy.
    assert session.get(path(ids) + f'?as_of={date}').json['data']['last_saved']['draft'] is None

    closed = session.post(route, json=dict(action='close', date=date, expected_version=saved.json['data']['version']))
    assert closed.status_code == 200, closed.json
    last = session.get(path(ids)).json['data']['last_saved']
    assert last['draft'] is None
    assert last['published']['date'] == date and last['published']['at'].endswith('Z')
    assert last['published']['kind'] == 'initialize' and last['published']['user']
    # El cierre publica lo que movió: sin estado previo, las piezas salen de Pendiente.
    assert last['published']['change'] == {'code': 'TEST-001', 'from': 'pending', 'to': 'enabled', 'quantity': 4, 'codes': 1}

    # El enlace compartido muestra la misma hora, sin el nombre de quien guardó.
    with app.test_request_context():
        shared = sharing.shared_control('view', db.session.get(CatalogoOT, ids['ot']),
                                        db.session.get(PackingList, ids['packing_list']))
    assert shared['last_saved']['published'] == {key: last['published'][key] for key in ('at', 'date', 'kind', 'change')}
    assert shared['last_saved']['draft'] is None
