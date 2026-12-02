"""Declarations, accounting shares and retries against disposable fixtures."""
from decimal import Decimal
import uuid

import pytest

from db_config import db
from models.produccion import PersonalProduccion, PuestoProduccion, RegistroTareoProduccion
from models.production_labor_intervals import ProductionLaborInterval, ProductionLaborIntervalChange
from services.production_labor_service import ProductionLaborService as Labor, labor_metrics
from test_tareo_diario import _plant_setup, _values

BASE = '/api/v1/production/labor'


@pytest.fixture()
def plant(app, ids, login, migrated_schema):
    context = _plant_setup(app)
    with app.app_context():
        from models.usuario import RolSistema, Usuario
        from utils.production_schema import ensure_production_storage_schema
        ensure_production_storage_schema()
        # Quien registra el tareo sin ser administrador ni ver costos. Era la
        # planta hasta la revisión 20261201_0105; ningún rol del catálogo lo
        # tiene hoy, así que la prueba arma ese perfil con sus dos permisos.
        from models.usuario import PermisoSistema
        tareo = RolSistema.query.filter_by(clave='registrador_tareo_prueba').one_or_none()
        if tareo is None:
            tareo = RolSistema(clave='registrador_tareo_prueba', nombre='Registrador de tareo (prueba)', activo=True)
            tareo.permisos = PermisoSistema.query.filter(
                PermisoSistema.clave.in_(('production.labor.view', 'production.labor.manage'))).all()
            db.session.add(tareo)
        db.session.get(Usuario, ids['users']['editor']).roles = [tareo]
        db.session.commit()
    login('editor')
    return context


def payload(plant, ids, **changes):
    values = _values(plant, ids['ot'], hora_inicio='08:00', hora_fin='10:00',
                     horas_trabajadas='2.000', fin_dia_siguiente=False,
                     idempotency_key=uuid.uuid4().hex)
    values.update(changes)
    return values


def create(client, values):
    response = client.post(BASE + '/intervals', json=values)
    assert response.status_code == 201, response.get_json()
    return response.get_json()['data']


def test_daily_retry_is_not_a_second_charge(app, client, ids, plant):
    values = payload(plant, ids)
    for _ in range(2):
        assert client.post(BASE + '/daily', json=values).status_code == 201
    conflict = client.post(BASE + '/daily', json={**values, 'horas_trabajadas': '3'})
    assert conflict.status_code == 409
    assert conflict.get_json()['error']['code'] == 'OPERATION_CONFLICT'
    with app.app_context():
        assert labor_metrics(order_id=ids['ot'])['man_hours'] == Decimal('2.000')
    assert client.post(BASE + '/daily', json={**values, 'idempotency_key': uuid.uuid4().hex}).status_code == 201
    with app.app_context():
        assert labor_metrics(order_id=ids['ot'])['man_hours'] == Decimal('4.000')


def test_capture_matching_foundation_uses_real_local_clocks_and_single_accounting(app, client, ids, plant):
    values = payload(plant, ids)
    first = create(client, values)
    assert create(client, values)['id'] == first['id']
    second = create(client, payload(plant, ids, hora_inicio='10:00', hora_fin='12:00'))
    assert first['inicio'] == '2026-09-21T13:00:00+00:00'
    assert first['hora_inicio'] == '08:00'
    assert first['imputaciones'][0]['registro_id'] == second['imputaciones'][0]['registro_id']
    assert 'costo_mano_obra_snapshot' not in first and 'jornal_snapshot' not in first
    day = client.get(BASE + '/daily?fecha=2026-09-21').get_json()['data']
    assert len(day['tramos']) == 2
    assert day['totales_por_persona'][0]['horas'] == '4.000'
    with app.app_context():
        assert ProductionLaborInterval.query.count() == 2
        assert ProductionLaborIntervalChange.query.count() == 2
        record = RegistroTareoProduccion.query.filter_by(activo=True).one()
        assert record.costo_mano_obra_snapshot == Decimal('40.00')


@pytest.mark.parametrize('changes,code', [
    ({'hora_inicio': '09:00', 'hora_fin': '11:00'}, 'INTERVAL_OVERLAP'),
    ({'hora_inicio': '22:00', 'hora_fin': '06:00'}, 'INVALID_LABOR'),
    ({'hora_inicio': '08:00', 'hora_fin': '11:00'}, 'INVALID_LABOR'),
    ({'hora_inicio': '8:00'}, 'INVALID_LABOR'),
])
def test_invalid_or_overlapping_interval_rolls_back(app, client, ids, plant, changes, code):
    create(client, payload(plant, ids))
    response = client.post(BASE + '/intervals', json=payload(plant, ids, **changes))
    assert response.status_code == 409
    assert response.get_json()['error']['code'] == code
    with app.app_context():
        assert labor_metrics(order_id=ids['ot'])['man_hours'] == Decimal('2.000')
        assert ProductionLaborIntervalChange.query.count() == 1


def test_overnight_overlap_is_checked_across_dates(app, client, ids, plant):
    first = create(client, payload(plant, ids, hora_inicio='22:00', hora_fin='02:00',
                                  fin_dia_siguiente=True, horas_trabajadas='4'))
    assert first['fin'] == '2026-09-22T07:00:00+00:00'
    response = client.post(BASE + '/intervals', json=payload(plant, ids,
        fecha_trabajo='2026-09-22', hora_inicio='01:00', hora_fin='03:00'))
    assert response.get_json()['error']['code'] == 'INTERVAL_OVERLAP'


def test_correction_version_and_failure_leave_accounting_intact(app, client, ids, plant):
    interval = create(client, payload(plant, ids))
    correction = payload(plant, ids, hora_fin='11:00', horas_trabajadas='3', version=1)
    with app.app_context():
        db.session.get(PersonalProduccion, plant['person']).jornal_actual = Decimal('160')
        db.session.commit()
    response = client.patch(BASE + f'/intervals/{interval["id"]}', json=correction)
    assert response.status_code == 200, response.get_json()
    assert response.get_json()['data']['version'] == 2
    assert client.patch(BASE + f'/intervals/{interval["id"]}', json=correction).status_code == 200
    stale = client.patch(BASE + f'/intervals/{interval["id"]}', json={**correction, 'idempotency_key': uuid.uuid4().hex})
    assert stale.get_json()['error']['code'] == 'INTERVAL_VERSION_CONFLICT'
    invalid = client.patch(BASE + f'/intervals/{interval["id"]}', json={
        **correction, 'hora_fin': '07:00', 'version': 2, 'idempotency_key': uuid.uuid4().hex,
    })
    assert invalid.status_code == 409
    with app.app_context():
        assert labor_metrics(order_id=ids['ot'])['man_hours'] == Decimal('3.000')
        assert RegistroTareoProduccion.query.filter_by(activo=True).one().costo_mano_obra_snapshot == Decimal('30.00')
        history = ProductionLaborIntervalChange.query.order_by(ProductionLaborIntervalChange.id).all()
        assert len(history) == 2
        assert history[1].antes['horas'] == '2.000'
        assert history[1].despues['horas'] == '3.000'


def test_void_preserves_manual_hours_rates_and_other_intervals_even_inactive_worker(app, client, ids, plant):
    with app.app_context():
        Labor.register_day_hours(_values(plant, ids['ot']), actor_id=ids['users']['editor'])
        db.session.commit()
    first = create(client, payload(plant, ids, hora_fin='12:00', horas_trabajadas='4'))
    assert [share['horas'] for share in first['imputaciones']] == ['2.000', '2.000']
    second = create(client, payload(plant, ids, hora_inicio='12:00', hora_fin='13:00', horas_trabajadas='1'))
    with app.app_context():
        person = db.session.get(PersonalProduccion, plant['person'])
        person.jornal_actual = Decimal('160')
        person.activo = False
        db.session.get(PuestoProduccion, plant['position']).activo = False
        db.session.commit()
    values = {'version': first['version'], 'idempotency_key': uuid.uuid4().hex}
    for _ in range(2):
        response = client.post(BASE + f'/intervals/{first["id"]}/void', json=values)
        assert response.status_code == 200, response.get_json()
    with app.app_context():
        rows = RegistroTareoProduccion.query.filter_by(activo=True).order_by(RegistroTareoProduccion.id).all()
        assert [row.horas_trabajadas for row in rows] == [Decimal('6.000'), Decimal('1.000')]
        assert all(row.costo_hora_snapshot == Decimal('10') for row in rows)
        assert db.session.get(ProductionLaborInterval, second['id']).activo


def test_direct_record_changes_cannot_destroy_interval_shares_and_balance_removal_is_safe(app, client, ids, plant):
    with app.app_context():
        Labor.register_day_hours(_values(plant, ids['ot'], horas_trabajadas='3'), actor_id=ids['users']['editor'])
        db.session.commit()
    interval = create(client, payload(plant, ids))
    record_id = interval['imputaciones'][0]['registro_id']
    assert client.delete(BASE + f'/{record_id}').status_code == 409
    assert client.patch(BASE + f'/{record_id}', json={'horas_trabajadas': '1'}).status_code == 409
    values = {'horas_totales': '5', 'horas_sin_tramo': '3', 'idempotency_key': uuid.uuid4().hex}
    for _ in range(2):
        response = client.post(BASE + f'/{record_id}/unallocated/void', json=values)
        assert response.status_code == 200, response.get_json()
    with app.app_context():
        assert labor_metrics(order_id=ids['ot'])['man_hours'] == Decimal('2.000')
        assert db.session.get(ProductionLaborInterval, interval['id']).activo
    stale = client.post(BASE + f'/{record_id}/unallocated/void', json={**values, 'idempotency_key': uuid.uuid4().hex})
    assert stale.status_code == 409


def test_schema_gate_and_permissions(app, client, login, ids, plant, monkeypatch):
    with app.app_context():
        from models.usuario import RolSistema, Usuario
        db.session.get(Usuario, ids['users']['viewer']).roles = [RolSistema.query.filter_by(clave='gerencia').one()]
        db.session.commit()
    login('viewer')
    assert client.post(BASE + '/intervals', json=payload(plant, ids)).status_code == 403
    login('editor')
    monkeypatch.setattr('services.labor_operations.intervals_available', lambda: False)
    response = client.post(BASE + '/intervals', json=payload(plant, ids))
    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'SCHEMA_REQUIRED'
    with app.app_context():
        assert ProductionLaborInterval.query.count() == 0


def test_replay_survives_inactivation_but_new_work_requires_active_worker(app, client, ids, plant):
    values = payload(plant, ids)
    first = create(client, values)
    with app.app_context():
        db.session.get(PersonalProduccion, plant['person']).activo = False
        db.session.commit()
    assert create(client, values)['id'] == first['id']
    assert client.post(BASE + '/intervals', json=payload(plant, ids,
        hora_inicio='10:00', hora_fin='12:00')).status_code == 409
    with app.app_context():
        assert labor_metrics(order_id=ids['ot'])['man_hours'] == Decimal('2.000')
