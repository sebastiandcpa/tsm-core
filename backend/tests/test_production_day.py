from db_config import db
from models.produccion import BitacoraOT, ComponenteOT, PackingList
from utils.plant_time import plant_day
from test_packing_progress import grant, path, setup


def test_draft_is_private_and_close_publishes_each_lot(app, ids, login, migrated_schema):
    session = setup(app, ids, login)
    date = plant_day().isoformat()
    route = f"/api/v1/production/orders/{ids['ot']}/jornada"
    assert app.test_client().get(route).status_code == 401
    base = dict(action='save', date=date, expected_version=0, packing_id=ids['packing_list'],
                base_version=0, packing_version=1)
    move = {'id': str(ids['component']), 'from': 'pending', 'to': 'ready', 'quantity': 4}
    assert session.post(route, json={**base, 'moves': [move]}).status_code == 400
    valid_moves = [{**move, 'to': 'enabled'}, {**move, 'from': 'enabled'}]
    saved = session.post(route, json={**base, 'moves': valid_moves})
    assert saved.status_code == 200, saved.json
    assert session.get(route).json['data']['drafts'][str(ids['packing_list'])]['moves'] == valid_moves
    assert not session.get(path(ids)).json['data']['exists_at_date']
    assert session.post(route, json={**base, 'moves': valid_moves}).status_code == 409
    grant(app, ids, keys=('administrador_sistema',))  # archivar un lote es del administrador
    assert session.delete(f"/api/produccion/packing_lists/{ids['packing_list']}").status_code == 409

    created = session.post('/api/produccion/packing_lists', json={'ot_id': ids['ot'], 'nombre': 'Lote nuevo', 'site': 'Taller'})
    assert created.status_code == 201, created.json
    lot_id = created.json['pl']['id']
    with app.app_context():
        assert db.session.get(PackingList, lot_id).site == 'Taller'
        db.session.add(ComponenteOT(pl_id=lot_id, marca='SECOND', cantidad=3, tipo='fab'))
        db.session.commit()

    close = dict(action='close', date=date, expected_version=saved.json['data']['version'])
    finished = session.post(route, json=close)
    assert finished.status_code == 200, finished.json
    assert finished.json['data']['closed_at']
    assert finished.json['data']['drafts'] == {}
    assert session.get(path(ids)).json['data']['rows'][0]['counts']['ready'] == 4
    second = session.get(path({**ids, 'packing_list': lot_id}) + f'?as_of={date}').json['data']
    assert second['exists_at_date'] and second['rows'][0]['counts']['pending'] == 3
    assert session.post(route, json=close).json == finished.json
    assert session.post(route, json={**base, 'moves': valid_moves}).status_code == 409
    with app.app_context():
        assert BitacoraOT.query.filter(BitacoraOT.mensaje.like('Cerró la jornada%')).count() == 1


def test_close_rolls_back_other_lots_when_draft_version_changes(app, ids, login, migrated_schema):
    session = setup(app, ids, login)
    date = plant_day().isoformat()
    route = f"/api/v1/production/orders/{ids['ot']}/jornada"
    with app.app_context():
        second = PackingList(ot_id=ids['ot'], nombre='Segundo', orden=99)
        db.session.add(second)
        db.session.flush()
        component = ComponenteOT(pl_id=second.id, marca='SECOND', cantidad=3, tipo='fab')
        db.session.add(component)
        db.session.commit()
        lot_id, component_id, version = second.id, component.id, second.version
    saved = session.post(route, json=dict(action='save', date=date, expected_version=0, packing_id=lot_id,
        base_version=0, packing_version=version,
        moves=[{'id': str(component_id), 'from': 'pending', 'to': 'process', 'quantity': 2}]))
    assert saved.status_code == 200, saved.json
    with app.app_context():
        db.session.get(PackingList, lot_id).version = version + 1
        db.session.commit()
    reject = session.post(route, json=dict(action='close', date=date, expected_version=saved.json['data']['version']))
    assert reject.status_code == 409, reject.json
    assert not session.get(path(ids)).json['data']['exists_at_date']
    assert session.get(route).json['data']['drafts'][str(lot_id)]


def test_plant_records_the_day_but_cannot_manage_production(app, ids, login, migrated_schema):
    """Planta llena el avance diario desde el celular; gestionar lotes sigue en oficina."""
    setup(app, ids, login)
    grant(app, ids, role='editor', keys=('produccion_planta',))
    planta = login('editor')
    workspace = planta.get(f"/api/v1/production/orders/{ids['ot']}")
    assert workspace.status_code == 200, workspace.json
    assert workspace.json['data']['capabilities']['record'] is True
    assert workspace.json['data']['capabilities']['edit'] is False

    date = plant_day().isoformat()
    route = f"/api/v1/production/orders/{ids['ot']}/jornada"
    move = {'id': str(ids['component']), 'from': 'pending', 'to': 'enabled', 'quantity': 2}
    saved = planta.post(route, json=dict(action='save', date=date, expected_version=0, packing_id=ids['packing_list'],
        base_version=0, packing_version=1, moves=[move]))
    assert saved.status_code == 200, saved.json
    closed = planta.post(route, json=dict(action='close', date=date, expected_version=saved.json['data']['version']))
    assert closed.status_code == 200, closed.json

    created = planta.post('/api/produccion/packing_lists', json={'ot_id': ids['ot'], 'nombre': 'Lote planta'})
    assert created.status_code == 403
