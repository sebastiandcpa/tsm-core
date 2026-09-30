import uuid
from datetime import date, timedelta
import pytest
from db_config import db
from models.produccion import AvanceElementoProcesoV5, RegistroTareoProduccion, SesionPersonalProceso, EventoProduccion, ComponenteOT, PackingList
from models.usuario import Usuario, RolSistema
from test_production_labor_intervals import plant, payload, create
from test_photo_inbox import storage
from test_photo_batches import daily_upload, identify


@pytest.fixture()
def target(app, ids, plant):
    with app.app_context():
        user = db.session.get(Usuario, ids['users']['editor'])
        user.roles.append(RolSistema.query.filter_by(clave='produccion_oficina').one())
        component = db.session.get(ComponenteOT, ids['component'])
        component.categoria = 'FABRICACION'
        progress = AvanceElementoProcesoV5(componente_id=component.id, proceso_id=plant['process'],
            orden=1, aplica=True, cantidad_completada=0, estado='LISTO')
        db.session.add(progress)
        db.session.commit()
        return progress.id


def command(client, target, version=1, **changes):
    values = {'real_start': '2026-09-19', 'real_end': None, 'expected_version': version,
        'idempotency_key': uuid.uuid4().hex, **changes}
    return client.post(f'/api/v1/production/progress/{target}/commands/dates', json=values), values


def evidence(client, target, since='2026-09-19', until='2026-09-23'):
    return client.get(f'/api/v1/production/progress/{target}/personnel-evidence?since={since}&until={until}')


def test_dates_only_preserve_hours_quantity_and_sessions(app, client, ids, plant, target):
    create(client, payload(plant, ids))
    response, values = command(client, target)
    assert response.status_code == 200, response.get_json()
    assert response.get_json()['data']['real_start'] == '2026-09-19'
    with app.app_context():
        assert db.session.get(AvanceElementoProcesoV5, target).cantidad_completada == 0
        assert RegistroTareoProduccion.query.count() == 1
        assert str(RegistroTareoProduccion.query.one().horas_trabajadas) == '2.000'
        assert SesionPersonalProceso.query.count() == 0
        assert EventoProduccion.query.one().payload_json['hours_created'] == 0
    replay = client.post(f'/api/v1/production/progress/{target}/commands/dates', json=values)
    assert replay.status_code == 200 and replay.get_json()['replayed']
    conflict = client.post(f'/api/v1/production/progress/{target}/commands/dates', json={**values, 'real_start': '2026-09-18'})
    assert conflict.status_code == 409


def test_date_corrections_versions_and_invalid_period(app, client, plant, target):
    response, _ = command(client, target)
    assert response.status_code == 200
    assert command(client, target)[0].status_code == 409
    assert command(client, target, 2, real_start='2026-09-18')[0].status_code == 409
    assert command(client, target, 2, real_start='2026-09-18', reason='Parte de planta')[0].status_code == 200
    assert command(client, target, 3, real_start=(date.today()+timedelta(days=2)).isoformat())[0].status_code == 409
    assert command(client, target, 3, real_end='2026-09-17', reason='Corrección')[0].status_code == 409
    assert command(client, target, 3, real_end='2026-09-20', reason='Corrección')[0].status_code == 409


def test_recommendations_are_order_evidence_and_do_not_allocate_to_pl(app, client, ids, plant, target, storage):
    create(client, payload(plant, ids))
    photo = daily_upload(client)
    assert identify(client, [photo], plant['person'])[0].status_code == 200
    response = evidence(client, target)
    assert response.status_code == 200, response.get_json()
    data = response.get_json()['data']
    assert not data['hours_allocated_to_packing_list']
    assert data['people'][0]['hours_in_order'] == '2.000'
    assert data['people'][0]['photos'][0]['id'] == photo['id']
    assert data['people'][0]['photos'][0]['capture'] == '2026-09-21T09:00:00'
    command(client, target, real_start='2026-09-22')
    assert evidence(client, target).get_json()['data']['people'][0]['outside_manufacturing_dates']
    assert not evidence(client, target, until='2026-09-20').get_json()['data']['people']
    with app.app_context():
        packing = PackingList(ot_id=ids['ot'], nombre='Otro PL', orden=1)
        db.session.add(packing); db.session.flush()
        component = ComponenteOT(pl_id=packing.id, marca='OTRA', cantidad=2, categoria='FABRICACION')
        db.session.add(component); db.session.flush()
        another = AvanceElementoProcesoV5(componente_id=component.id, proceso_id=plant['process'], orden=1,
            aplica=True, cantidad_completada=0, estado='LISTO')
        db.session.add(another); db.session.commit(); second_id = another.id
    assert evidence(client, second_id).get_json()['data']['people'][0]['hours_in_order'] == '2.000'
    with app.app_context():
        assert RegistroTareoProduccion.query.count() == 1


def test_comercial_cannot_consult_tareo_evidence(app, client, ids, plant, target):
    with app.app_context():
        db.session.get(Usuario, ids['users']['editor']).roles = [RolSistema.query.filter_by(clave='comercial').one()]
        db.session.commit()
    assert evidence(client, target).status_code == 403
    assert command(client, target)[0].status_code == 403


def test_invalid_or_unmatched_evidence_period(client, plant, target):
    assert evidence(client, target, since='bad').status_code == 409
    assert evidence(client, target, since='2026-09-25').status_code == 409
    assert evidence(client, target, since='2020-01-01').status_code == 409
    assert evidence(client, target).get_json()['data']['people'] == []


def test_office_gets_people_without_hours_or_tareo_access(app, client, ids, plant, target, storage):
    create(client, payload(plant, ids))
    photo = daily_upload(client)
    identify(client, [photo], plant['person'])
    with app.app_context():
        db.session.get(Usuario, ids['users']['editor']).roles = [RolSistema.query.filter_by(clave='produccion_oficina').one()]
        db.session.commit()
    data = evidence(client, target).get_json()['data']
    assert data['people'][0]['hours_in_order'] is None
    assert client.get('/api/v1/production/labor/daily?fecha=2026-09-21').status_code == 403
    assert client.get(data['people'][0]['photos'][0]['thumbnail_url']).status_code == 200
    with app.app_context():
        from models.photo_inbox import PhotoInbox
        db.session.get(PhotoInbox, photo['id']).proceso_id = None
        db.session.commit()
    assert client.get(data['people'][0]['photos'][0]['thumbnail_url']).status_code == 404
