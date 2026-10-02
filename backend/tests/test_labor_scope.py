"""Scope-first daily work: no PL/route dependency, no double accounting."""
import uuid
from datetime import datetime
from decimal import Decimal
import pytest
from sqlalchemy import text
from db_config import db
from models.catalogo_ot import CatalogoOT, OTSubOTEstado
from models.alcance_ot import OTAlcance, OTEstructura, OTEstructuraTipo, Site, PLCoberturaEstructura, set_structure_type
from models.produccion import PackingList, RegistroTareoProduccion
from models.produccion import PersonalProduccion
from models.production_labor_intervals import ProductionLaborInterval, ProductionLaborIntervalChange
from services.production_labor_service import labor_metrics
from test_production_labor_intervals import plant, payload, create, BASE
from test_photo_inbox import storage, upload, INBOX, image_bytes


@pytest.fixture()
def scope(app, plant):
    with app.app_context():
        order = CatalogoOT(ot='QA-SCOPE', cliente='Prueba', fecha_iniciado=None, estado='No Empezado')
        db.session.add(order); db.session.flush()
        sub = OTSubOTEstado(ot_id=order.item, orden=1, numero='QA-SCOPE-1', cantidad=2, descripcion='Dos mástiles', estado='VIGENTE')
        db.session.add(sub); db.session.flush()
        scope = OTAlcance(ot_id=order.item, sub_ot_id=sub.id, granularidad='ESTRUCTURAS', unidad='MASTIL', cantidad_confirmada=2, estado='CONFIRMADO', fecha_confirmacion=datetime(2026, 9, 21))
        kind = OTEstructuraTipo(ot_id=order.item, codigo='A', nombre='Mástil 1.8 m')
        sites = [Site(nombre='Site A'), Site(nombre='Site B')]
        db.session.add_all([scope, kind, *sites]); db.session.flush()
        structures = [OTEstructura(ot_id=order.item, alcance_id=scope.id, codigo=f'M0{i+1}', site_id=site.id, estado='ACTIVA') for i, site in enumerate(sites)]
        db.session.add_all(structures); db.session.flush()
        set_structure_type([row.id for row in structures], kind.id)
        result = {'ot': order.item, 'structures': [row.id for row in structures], 'sites': [row.id for row in sites]}
        db.session.commit()
        return result


def lot(app, scope, indexes, name='PL posterior'):
    with app.app_context():
        existing = PackingList.query.filter_by(ot_id=scope['ot']).all()
        packing = PackingList(ot_id=scope['ot'], nombre=name, orden=max((row.orden for row in existing), default=-1) + 1)
        db.session.add(packing); db.session.flush()
        db.session.add_all([PLCoberturaEstructura(ot_id=scope['ot'], pl_id=packing.id, estructura_id=scope['structures'][i]) for i in indexes])
        db.session.commit()
        return packing.id


def test_scope_before_any_pl_late_link_and_retry_keep_five_hours(app, client, ids, plant, scope):
    first_values = payload(plant, ids, ot_id=scope['ot'], estructura_ids=[scope['structures'][0]])
    first = create(client, first_values)
    assert create(client, first_values)['id'] == first['id']
    second = create(client, payload(plant, ids, ot_id=scope['ot'], estructura_ids=[scope['structures'][1]], hora_inicio='10:00', hora_fin='13:00', horas_trabajadas='3'))
    assert first['packing_list_id'] is None and second['packing_list_id'] is None
    assert first['estructuras'][0]['sub_ot'] == 'QA-SCOPE-1'
    assert first['estructuras'][0]['tipo'] == 'A'
    assert first['estructuras'][0]['site'] == 'Site A'
    roster = client.get(BASE + '/roster').get_json()['data']
    assert client.get(f"/api/v1/orders/{scope['ot']}/scope").status_code == 403
    assert len([row for row in roster['estructuras'] if row['ot_id'] == scope['ot']]) == 2
    assert not [row for row in roster['packing_lists'] if row['ot_id'] == scope['ot']]
    packing_id = lot(app, scope, [0])
    roster = client.get(BASE + '/roster').get_json()['data']
    assert next(row for row in roster['packing_lists'] if row['id'] == packing_id)['estructura_ids'] == [scope['structures'][0]]
    correction = {**first_values, 'idempotency_key': uuid.uuid4().hex, 'version': first['version'], 'packing_list_id': packing_id}
    correction.pop('estructura_ids')  # older clients preserve physical context
    for _ in range(2):
        response = client.patch(BASE + f'/intervals/{first["id"]}', json=correction)
        assert response.status_code == 200, response.get_json()
    updated = response.get_json()['data']
    assert updated['estructura_ids'] == first['estructura_ids']
    assert updated['packing_list_id'] == packing_id
    with app.app_context():
        assert labor_metrics(order_id=scope['ot'])['man_hours'] == Decimal('5')
        assert ProductionLaborInterval.query.count() == 2
        assert ProductionLaborIntervalChange.query.count() == 3


def test_joint_work_is_context_without_allocating_hours(app, client, ids, plant, scope):
    values = payload(plant, ids, ot_id=scope['ot'], estructura_ids=scope['structures'], hora_fin='11:00', horas_trabajadas='3')
    interval = create(client, values)
    assert len(interval['estructuras']) == 2
    with app.app_context():
        assert labor_metrics(order_id=scope['ot'])['man_hours'] == Decimal('3')
        assert RegistroTareoProduccion.query.filter_by(activo=True).count() == 1


@pytest.mark.parametrize('selection', ['foreign', 'duplicate', 'missing', 'boolean', 'retired', 'draft'])
def test_invalid_scope_rolls_back_without_hours(app, client, ids, plant, scope, selection):
    selected = [scope['structures'][0]]
    if selection == 'foreign':
        values = payload(plant, ids, estructura_ids=selected)
    else:
        if selection == 'duplicate': selected *= 2
        if selection == 'missing': selected = [99999999]
        if selection == 'boolean': selected = [True]
        if selection in ('retired', 'draft'):
            with app.app_context():
                row = db.session.get(OTEstructura, selected[0])
                if selection == 'retired':
                    row.estado = 'RETIRADA'; row.fecha_retiro = datetime(2026, 9, 21); row.motivo_retiro = 'Prueba'
                else:
                    db.session.get(OTAlcance, row.alcance_id).estado = 'BORRADOR'
                db.session.commit()
        values = payload(plant, ids, ot_id=scope['ot'], estructura_ids=selected)
    response = client.post(BASE + '/intervals', json=values)
    assert response.status_code == 409, response.get_json()
    with app.app_context():
        assert RegistroTareoProduccion.query.count() == 0
        assert ProductionLaborInterval.query.count() == 0


def test_lot_must_cover_scope_and_failed_batch_is_atomic(app, client, ids, plant, scope):
    packing_id = lot(app, scope, [1])
    row = payload(plant, ids, ot_id=scope['ot'], estructura_ids=[scope['structures'][0]])
    row.pop('idempotency_key')
    response = client.post(BASE + '/batch', json={'fecha_trabajo': row['fecha_trabajo'], 'idempotency_key': uuid.uuid4().hex,
        'filas': [row, {**row, 'hora_inicio': '10:00', 'hora_fin': '12:00', 'packing_list_id': packing_id}]})
    assert response.status_code == 409
    assert 'no cubre' in response.get_json()['error']['message']
    with app.app_context():
        assert RegistroTareoProduccion.query.count() == 0


def test_scope_snapshot_survives_later_site_and_type_changes(app, client, ids, plant, scope):
    values = payload(plant, ids, ot_id=scope['ot'], estructura_ids=[scope['structures'][0]])
    original = create(client, values)
    with app.app_context():
        db.session.get(OTEstructura, scope['structures'][0]).site_id = scope['sites'][1]
        set_structure_type([scope['structures'][0]], None)
        db.session.commit()
    response = client.patch(BASE + f'/intervals/{original["id"]}', json={**values, 'version': 1, 'hora_fin': '11:00', 'horas_trabajadas': '3', 'idempotency_key': uuid.uuid4().hex})
    assert response.status_code == 200, response.get_json()
    assert response.get_json()['data']['estructuras'] == original['estructuras']


@pytest.mark.parametrize('photo_first', [True, False])
def test_photos_identify_structure_without_pl_and_keep_capture_boundary(app, client, ids, plant, scope, storage, photo_first):
    if photo_first:
        photo = upload(client, plant['person'])
        assert photo['estado'] == 'PENDIENTE'
    create(client, payload(plant, ids, ot_id=scope['ot'], estructura_ids=[scope['structures'][0]]))
    create(client, payload(plant, ids, ot_id=scope['ot'], estructura_ids=[scope['structures'][1]], hora_inicio='10:00', hora_fin='13:00', horas_trabajadas='3'))
    if not photo_first:
        upload(client, plant['person'])
    at_boundary = upload(client, plant['person'], capture='2026-09-21T10:00:00', content=image_bytes('blue'))
    photos = client.get(INBOX + '?fecha=2026-09-21').get_json()['data']['fotos']
    early = next(row for row in photos if row['id'] != at_boundary['id'])
    assert early['estructuras'][0]['codigo'] == 'M01'
    assert at_boundary['estructuras'][0]['codigo'] == 'M02'
    assert early['packing_list_id'] is None and at_boundary['packing_list_id'] is None
    with app.app_context():
        assert labor_metrics(order_id=scope['ot'])['man_hours'] == Decimal('5')


def test_old_revision_keeps_basic_tareo_and_rejects_new_link(app, client, ids, plant, scope):
    from utils.schema_capabilities import reset_schema_capabilities
    with app.app_context():
        db.session.execute(text("UPDATE alembic_version SET version_num='20261001_0081'"))
        db.session.commit(); reset_schema_capabilities()
    assert not client.get(BASE + '/roster').get_json()['data']['supports_labor_scope']
    response = client.post(BASE + '/intervals', json=payload(plant, ids, ot_id=scope['ot'], estructura_ids=scope['structures']))
    assert response.get_json()['error']['code'] == 'SCHEMA_REQUIRED'
    assert create(client, payload(plant, ids, ot_id=scope['ot']))['estructura_ids'] == []


def test_aggregate_hours_do_not_silently_discard_requested_scope(app, client, ids, plant, scope):
    response = client.post(BASE + '/daily', json=payload(plant, ids, ot_id=scope['ot'], estructura_ids=scope['structures']))
    assert response.status_code == 409
    with app.app_context():
        assert RegistroTareoProduccion.query.count() == 0


@pytest.mark.parametrize('shared', [True, False])
def test_group_photo_requires_unanimous_structure_context(app, client, ids, plant, scope, storage, shared):
    with app.app_context():
        person = PersonalProduccion(nombre='Otra persona de prueba', nombre_clave='otra prueba', puesto_principal_id=plant['position'], jornal_actual=80, horas_base_jornal=8, activo=True)
        db.session.add(person); db.session.commit(); other_id = person.id
    create(client, payload(plant, ids, ot_id=scope['ot'], estructura_ids=[scope['structures'][0]]))
    create(client, payload(plant, ids, ot_id=scope['ot'], personal_id=other_id, estructura_ids=[scope['structures'][0 if shared else 1]]))
    photo = upload(client, [plant['person'], other_id])
    assert photo['ot_id'] == scope['ot']
    assert photo['packing_list_id'] is None
    assert [row['id'] for row in photo['estructuras']] == ([scope['structures'][0]] if shared else [])


def test_structure_photo_is_not_suggested_for_another_lot(app, client, ids, plant, scope, storage):
    from models.produccion import ComponenteOT, AvanceElementoProcesoV5
    from services.production_work_evidence import personnel_evidence
    packing_ids = [lot(app, scope, [i], name=f'Mástil {i+1}') for i in range(2)]
    create(client, payload(plant, ids, ot_id=scope['ot'], estructura_ids=[scope['structures'][0]]))
    photo = upload(client, plant['person'])
    with app.app_context():
        results = []
        for packing_id in packing_ids:
            component = ComponenteOT(pl_id=packing_id, marca='MA', cantidad=1, categoria='FABRICACION')
            db.session.add(component); db.session.flush()
            progress = AvanceElementoProcesoV5(componente_id=component.id, proceso_id=plant['process'], orden=1, aplica=True, cantidad_completada=0, estado='LISTO')
            db.session.add(progress); db.session.flush()
            results.append(personnel_evidence(progress, db.session.get(PackingList, packing_id), '2026-09-21', '2026-09-21', include_hours=True, include_photos=True))
        assert results[0]['people'][0]['photos'][0]['id'] == photo['id']
        assert results[1]['people'][0]['photos'] == []
        assert all(result['people'][0]['hours_in_order'] == '2.000' for result in results)
        assert labor_metrics(order_id=scope['ot'])['man_hours'] == Decimal('2')
