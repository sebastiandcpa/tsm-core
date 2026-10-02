"""Separate lot coverage and daily accounting, using an isolated test DB."""
import uuid
from decimal import Decimal
from datetime import datetime
from db_config import db
from models.alcance_ot import OTAlcance, OTEstructura, OTEstructuraTipo, set_structure_type
from models.produccion import PackingList, RegistroTareoProduccion
from test_order_scope import roles
from test_production_labor_intervals import plant, payload, create


def test_two_lots_share_design_with_distinct_coverage(app, client, ids, roles, migrated_schema, login):
    with app.app_context():
        scope = OTAlcance(ot_id=ids['ot'], granularidad='ESTRUCTURAS', unidad='MASTIL', cantidad_confirmada=2, estado='CONFIRMADO', fecha_confirmacion=datetime(2026, 9, 21))
        db.session.add(scope); db.session.flush()
        kind = OTEstructuraTipo(ot_id=ids['ot'], codigo='A', nombre='Mástil 1.8 m')
        db.session.add(kind); db.session.flush()
        structures = [OTEstructura(ot_id=ids['ot'], alcance_id=scope.id, codigo=code) for code in ('M01', 'M02')]
        db.session.add_all(structures); db.session.flush()
        structure_ids = [row.id for row in structures]
        set_structure_type(structure_ids, kind.id)
        db.session.commit()
    session = login('editor')
    pl_ids = []
    for index, structure_id in enumerate(structure_ids):
        response = session.post('/api/produccion/packing_lists', json={'ot_id': ids['ot'], 'nombre': f'Mástil lote {index + 1}', 'estructura_ids': [structure_id]})
        assert response.status_code == 201, response.get_json()
        pl_ids.append(response.get_json()['pl']['id'])
    scope = session.get(f"/api/v1/orders/{ids['ot']}/scope").get_json()['data']
    for pl_id, structure_id in zip(pl_ids, structure_ids):
        assert next(pl for pl in scope['packing_lists'] if pl['id'] == pl_id)['estructura_ids'] == [structure_id]
    assert scope['tipos'][0]['pl_id'] is None
    stale = session.put(f'/api/produccion/packing_lists/{pl_ids[0]}', json={'nombre': 'Mástil lote 1', 'estructura_ids': [], 'expected_version': 99})
    assert stale.status_code == 409


def test_batch_is_atomic_and_retry_does_not_duplicate_hours(app, client, ids, plant):
    row = payload(plant, ids)
    row.pop('idempotency_key'); row.pop('hora_inicio'); row.pop('hora_fin')
    values = {'idempotency_key': uuid.uuid4().hex, 'fecha_trabajo': row['fecha_trabajo'], 'filas': [row, {**row, 'horas_trabajadas': '30'}]}
    response = client.post('/api/v1/production/labor/batch', json=values)
    assert response.status_code == 409, response.get_json()
    with app.app_context():
        assert RegistroTareoProduccion.query.count() == 0
    values = {**values, 'idempotency_key': uuid.uuid4().hex, 'filas': [row, {**row, 'horas_trabajadas': '3'}]}
    for _ in range(2):
        response = client.post('/api/v1/production/labor/batch', json=values)
        assert response.status_code == 201, response.get_json()
    with app.app_context():
        assert sum(record.horas_trabajadas for record in RegistroTareoProduccion.query.filter_by(activo=True)) == Decimal('5')


def test_intervals_split_hours_by_lot_without_duplicate_tareo(app, client, ids, plant):
    with app.app_context():
        second = PackingList(ot_id=ids['ot'], nombre='Mástil B', orden=1)
        db.session.add(second); db.session.commit(); second_id = second.id
    first = create(client, payload(plant, ids, packing_list_id=ids['packing_list']))
    second = create(client, payload(plant, ids, packing_list_id=second_id, hora_inicio='10:00', hora_fin='13:00', horas_trabajadas='3'))
    assert first['packing_list_id'] == ids['packing_list']
    assert second['packing_list_id'] == second_id
    with app.app_context():
        assert sum(record.horas_trabajadas for record in RegistroTareoProduccion.query.filter_by(activo=True)) == Decimal('5')
