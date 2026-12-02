"""Personal por código del packing list: varias personas, cantidad de cada una y correcciones con rastro."""
from db_config import db
from models.packing_progress import ProgressParticipation
from models.produccion import ComponenteOT, PersonalProduccion
from utils.plant_time import plant_day
from test_packing_progress import grant


def _people(app):
    with app.app_context():
        rows = [PersonalProduccion(nombre=name, nombre_clave=name.lower(), activo=active)
                for name, active in (('Ana Torres', True), ('Luis Pérez', True), ('Carlos Ruiz', False))]
        db.session.add_all(rows)
        db.session.commit()
        return {row.nombre: row.id for row in rows}


def _route(ids):
    return f"/api/v1/production/orders/{ids['ot']}/packing-lists/{ids['packing_list']}/participaciones"


def test_several_people_share_a_code_and_corrections_keep_history(app, ids, login, migrated_schema):
    grant(app, ids)
    people = _people(app)
    session = login('admin')
    with app.app_context():
        pieces = db.session.get(ComponenteOT, ids['component']).cantidad
    route, day = _route(ids), plant_day().isoformat()
    row = str(ids['component'])

    saved = session.put(route, json=dict(date=day, row_id=row, people=[
        dict(personnel_id=people['Ana Torres'], quantity=pieces),
        dict(personnel_id=people['Luis Pérez'], quantity=1),
    ]))
    assert saved.status_code == 200, saved.json
    assert [(p['name'], p['quantity']) for p in saved.json['data']['people']] == [('Ana Torres', pieces), ('Luis Pérez', 1)]
    listed = session.get(f'{route}?date={day}').json['data']
    assert listed['date'] == day and [p['name'] for p in listed['rows'][row]] == ['Ana Torres', 'Luis Pérez']

    # Corregir: Luis sale y Ana cambia su cantidad; lo anterior queda anulado, no borrado.
    fixed = session.put(route, json=dict(date=day, row_id=row, people=[dict(personnel_id=people['Ana Torres'], quantity=1)]))
    assert fixed.status_code == 200, fixed.json
    assert [(p['name'], p['quantity']) for p in fixed.json['data']['people']] == [('Ana Torres', 1)]
    with app.app_context():
        records = ProgressParticipation.query.order_by(ProgressParticipation.id).all()
        assert len(records) == 3
        assert [r.voided_at is None for r in records] == [False, False, True]
        assert all(r.voided_by == ids['users']['admin'] for r in records[:2])

    # Otro día no mezcla lo registrado hoy.
    assert session.get(f'{route}?date=2026-01-05').json['data']['rows'] == {}


def test_rejects_invalid_quantities_duplicates_and_inactive_people(app, ids, login, migrated_schema):
    grant(app, ids)
    people = _people(app)
    session = login('admin')
    with app.app_context():
        pieces = db.session.get(ComponenteOT, ids['component']).cantidad
    route, row = _route(ids), str(ids['component'])
    ana = people['Ana Torres']
    for bad in ([dict(personnel_id=ana, quantity=0)], [dict(personnel_id=ana, quantity=pieces + 1)],
                [dict(personnel_id=ana, quantity=1), dict(personnel_id=ana, quantity=1)],
                [dict(personnel_id=ana, quantity='2')]):
        assert session.put(route, json=dict(row_id=row, people=bad)).status_code == 400
    inactive = session.put(route, json=dict(row_id=row, people=[dict(personnel_id=people['Carlos Ruiz'], quantity=1)]))
    assert inactive.status_code == 409 and 'inactivo' in inactive.json['error']['message']
    assert session.put(route, json=dict(row_id='999999', people=[])).status_code == 404
    with app.app_context():
        assert ProgressParticipation.query.count() == 0


def test_only_people_managers_record_participation(app, ids, login, migrated_schema):
    grant(app, ids, role='editor', keys=('produccion_planta',))
    people = _people(app)
    session = login('editor')
    route = _route(ids)
    assert session.get(route).status_code == 200
    denied = session.put(route, json=dict(row_id=str(ids['component']), people=[dict(personnel_id=people['Ana Torres'], quantity=1)]))
    assert denied.status_code == 403


def test_unmigrated_database_answers_schema_required(app, ids, login):
    grant(app, ids)
    session = login('admin')
    response = session.get(_route(ids))
    assert response.status_code == 409
