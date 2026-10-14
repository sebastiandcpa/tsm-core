"""Regresiones del mapeo MES: estados, cantidades, sesiones y concurrencia."""
import uuid
from decimal import Decimal

import pytest
from sqlalchemy import update

from db_config import db
from models.auth_security import AuthLoginState
from models.catalogo_ot import CatalogoOT
from models.produccion import (
    AvanceElementoProcesoV5, PackingList, PersonalProduccion, RegistroTareoProduccion,
)
from models.requerimiento import Requerimiento
from services.production_labor_batch import register_batch
from services.production_labor_service import ProductionLaborError, ProductionLaborService as Labor
from services.production_lifecycle import lifecycle_row
from test_requirements import purchase_payload
from test_structure_batches import roles, towers, _batch, _ok  # noqa: F401
from test_tareo_diario import _plant_setup, _values
from utils.production_schema import ensure_production_storage_schema


@pytest.mark.parametrize('state', ['COMPLETADA', 'CERRADA', 'CANCELADA'])
@pytest.mark.parametrize('destination', ['cost_center', 'other_order'])
def test_closed_source_order_cannot_lose_labor(app, ids, migrated_schema, state, destination):
    plant = _plant_setup(app)
    with app.app_context():
        other = CatalogoOT(ot='MES-OTHER', cliente='Otra OT')
        db.session.add(other)
        record = Labor.create(_values(plant, ids['ot'], horas_trabajadas='2'), actor_id=ids['users']['editor'])
        db.session.commit()
        record_id, other_id = record.id, other.item
        lifecycle = lifecycle_row(ids['ot'], create=True)
        lifecycle.estado_operacional = state
        if state == 'CANCELADA':
            from models.catalogo_ot import utc_now
            lifecycle.motivo_cancelacion = 'Cancelación de prueba'
            lifecycle.cancelada_por_nombre = 'Editor de prueba'
            lifecycle.fecha_cancelacion = utc_now()
        db.session.commit()
        values = ({'ot_id': None, 'centro_costo': 'CCO-002'} if destination == 'cost_center'
                  else {'ot_id': other_id})
        with pytest.raises(ProductionLaborError, match='estado actual'):
            Labor.update(record_id, values, actor_id=ids['users']['editor'])
        db.session.rollback()
        saved = db.session.get(RegistroTareoProduccion, record_id)
        assert saved.ot_id == ids['ot'] and saved.centro_costo is None
        assert Decimal(saved.horas_trabajadas) == Decimal('2')


def test_open_source_order_can_transfer_labor(app, ids, migrated_schema):
    plant = _plant_setup(app)
    with app.app_context():
        record = Labor.create(_values(plant, ids['ot']), actor_id=ids['users']['editor'])
        db.session.commit()
        result = Labor.update(record.id, {'ot_id': None, 'centro_costo': 'CCO-002'}, actor_id=ids['users']['editor'])
        db.session.commit()
        assert result.ot_id is None and result.centro_costo == 'CCO-002'
        assert result.costo_mano_obra_snapshot == Decimal('60')


def test_component_labor_reloads_packing_context_after_order_lock(app, ids, migrated_schema):
    from test_production_labor import _labor_setup, _record_values
    plant = _labor_setup(app, ids)
    with app.app_context():
        # Una lectura previa queda en el mapa de identidad de la sesión.
        context = Labor._context(plant['progress'])
        with db.engine.begin() as connection:
            connection.execute(update(PackingList).where(PackingList.id == context[2].id).values(archivado=True))
        with pytest.raises(ProductionLaborError, match='no está disponible'):
            Labor.create(_record_values(plant), actor_id=ids['users']['editor'])
        db.session.rollback()
        assert RegistroTareoProduccion.query.count() == 0


def test_closed_component_source_cannot_move_to_cost_center(app, ids, migrated_schema):
    from test_production_labor import _labor_setup, _record_values
    plant = _labor_setup(app, ids)
    with app.app_context():
        record = Labor.create(_record_values(plant), actor_id=ids['users']['editor'])
        db.session.commit()
        lifecycle_row(ids['ot'], create=True).estado_operacional = 'CERRADA'
        db.session.commit()
        with pytest.raises(ProductionLaborError, match='estado actual'):
            Labor.update(record.id, {'avance_id': None, 'ot_id': None, 'centro_costo': 'CCO-002'},
                         actor_id=ids['users']['editor'])
        db.session.rollback()
        assert db.session.get(RegistroTareoProduccion, record.id).avance_id == plant['progress']


def _matrix_quantities(app, t, hab_units, arm_units):
    with app.app_context():
        for mark, component_id in t['marcas'].items():
            unit = 2 if mark == 'M1' else 1
            for process, units in [('hab', hab_units), ('arm', arm_units)]:
                row = AvanceElementoProcesoV5.query.filter_by(
                    componente_id=component_id, proceso_id=t['procesos'][process],
                ).one()
                row.cantidad_completada = unit * units
        db.session.commit()


def test_precedence_cannot_reuse_unassigned_units_in_one_batch(app, login, towers):
    t, session = towers, login('admin')
    _ok(_batch(session, t, 'hab', ['T01', 'T02'], key='mes-hab-12'))
    _matrix_quantities(app, t, 3, 2)
    preview = _ok(_batch(session, t, 'arm', ['T03', 'T04'], dry_run=True))['data']
    assert len(preview['bloqueos']) == 2
    assert _batch(session, t, 'arm', ['T03', 'T04'], key='mes-arm-34').status_code == 409
    with app.app_context():
        from models.alcance_ot import AvanceLote
        assert AvanceLote.query.count() == 1


def test_precedence_reserves_unassigned_units_across_batches(app, login, towers):
    t, session = towers, login('admin')
    _ok(_batch(session, t, 'hab', ['T01', 'T02'], key='mes-hab-12'))
    _matrix_quantities(app, t, 3, 2)
    _ok(_batch(session, t, 'arm', ['T03'], key='mes-arm-3'))
    assert _batch(session, t, 'arm', ['T04'], key='mes-arm-4').status_code == 409


def test_sufficient_unassigned_predecessor_allows_attribution(app, login, towers):
    t, session = towers, login('admin')
    _ok(_batch(session, t, 'hab', ['T01', 'T02'], key='mes-hab-12'))
    _matrix_quantities(app, t, 4, 2)
    data = _ok(_batch(session, t, 'arm', ['T03', 'T04'], key='mes-arm-34'))['lote']
    assert data['totales']['nuevo'] == 0 and data['totales']['atribuir'] == 6


def test_predecessor_attribution_cannot_take_capacity_from_existing_successor(app, login, towers):
    t, session = towers, login('admin')
    _matrix_quantities(app, t, 1, 1)
    _ok(_batch(session, t, 'arm', ['T03'], key='mes-arm-3'))
    assert _batch(session, t, 'hab', ['T04'], key='mes-hab-4').status_code == 409
    _ok(_batch(session, t, 'hab', ['T03'], key='mes-hab-3'))


def test_predecessor_capacity_is_shared_by_all_later_processes(app, login, towers):
    from models.produccion import ProcesoProduccionV5
    t, session = towers, login('admin')
    _matrix_quantities(app, t, 3, 3)
    with app.app_context():
        process = ProcesoProduccionV5.query.filter_by(codigo='sol').one()
        t['procesos']['sol'] = process.id
        for mark, component_id in t['marcas'].items():
            db.session.add(AvanceElementoProcesoV5(
                componente_id=component_id, proceso_id=process.id, orden=process.orden,
                aplica=True, cantidad_completada=4 if mark == 'M1' else 2, estado='EN_EJECUCION',
            ))
        db.session.commit()
    _ok(_batch(session, t, 'hab', ['T01'], key='mes-hab-1'))
    _ok(_batch(session, t, 'arm', ['T02'], key='mes-arm-2'))
    # HAB tiene reserva para dos estructuras: ARM ya necesita una. SOL no
    # puede reutilizar ambas aunque cada comparación aislada parezca válida.
    response = _batch(session, t, 'sol', ['T03', 'T04'], key='mes-sol-34')
    assert response.status_code == 409, response.get_json()


def test_annulment_checks_unassigned_capacity_across_all_successor_structures(app, login, towers):
    t, session = towers, login('admin')
    hab = _ok(_batch(session, t, 'hab', ['T01', 'T02'], key='mes-hab-12'))['lote']['lote_id']
    _ok(_batch(session, t, 'hab', ['T03'], key='mes-hab-3'))
    _matrix_quantities(app, t, 4, 2)
    _ok(_batch(session, t, 'arm', ['T01', 'T02'], key='mes-arm-12'))
    response = session.post(f"/api/v1/orders/{t['order']}/structure-progress/batches/{hab}/annul",
        json={'motivo': 'Conteo incorrecto', 'idempotency_key': 'mes-annul-hab'})
    assert response.status_code == 409, response.get_json()
    assert response.get_json()['error']['code'] == 'ANNUL_BLOCKED'


def test_required_password_change_guards_every_legacy_blueprint(app, ids, login, migrated_schema):
    with app.app_context():
        ensure_production_storage_schema()
        db.session.add(AuthLoginState(user_id=ids['users']['admin'], normalized_username='admin', must_change_password=True))
        db.session.commit()
    session = login('admin')
    requests = [
        ('get', '/api/v1/orders', {}),
        ('get', f"/api/produccion/packing_lists/{ids['ot']}", {}),
        ('put', f"/api/produccion/packing_lists/{ids['packing_list']}", {'json': {'nombre': 'Forbidden'}}),
        ('get', f"/api/seguimiento/{ids['ot']}", {}),
        ('get', f"/reporte/api/fotos/{ids['ot']}/conteo", {}),
        ('post', '/catalogo-ot/guardar', {'json': {}}),
        ('get', '/api/mes/dashboard/resumen', {}),
    ]
    for method, path, kwargs in requests:
        response = getattr(session, method)(path, **kwargs)
        assert response.status_code == 403, (path, response.get_json())
        assert response.get_json()['error']['code'] == 'PASSWORD_CHANGE_REQUIRED'
    assert session.get('/api/v1/auth/me').status_code == 200
    assert session.get('/login').status_code == 200
    assert session.get('/health/live').status_code == 200
    assert session.post('/api/v1/auth/logout').status_code == 200
    session = login('admin')
    changed = session.post('/api/v1/auth/password', json={
        'password': 'renewed-password', 'password_confirmation': 'renewed-password',
    })
    assert changed.status_code == 200
    assert session.get(f"/api/produccion/packing_lists/{ids['ot']}").status_code == 200
    assert session.post('/api/v1/auth/logout').status_code == 200
    with app.app_context():
        assert db.session.get(PackingList, ids['packing_list']).nombre == 'PL DE PRUEBA'


def test_batch_returns_all_people_and_all_hour_types_on_retry(app, ids, migrated_schema):
    plant = _plant_setup(app)
    with app.app_context():
        other = PersonalProduccion(nombre='Second Person', nombre_clave='second person',
            puesto_principal_id=plant['position'], jornal_actual=Decimal('80'), horas_base_jornal=Decimal('8'))
        db.session.add(other)
        db.session.commit()
        values = {'fecha_trabajo': '2026-09-21', 'idempotency_key': uuid.uuid4().hex, 'filas': [
            _values(plant, ids['ot'], horas_trabajadas='10'),
            _values(plant, ids['ot'], personal_id=other.id, horas_trabajadas='2'),
        ]}
        records = register_batch(values, actor_id=ids['users']['editor'])
        db.session.commit()
        actual = {r.id for r in RegistroTareoProduccion.query.all()}
        assert len(actual) == 3 and {r.id for r in records} == actual
        replay = register_batch(values, actor_id=ids['users']['editor'])
        assert {r.id for r in replay} == actual
        assert RegistroTareoProduccion.query.count() == 3


def test_batch_deduplicates_existing_day_row_and_rolls_back_invalid_later_row(app, ids, login, migrated_schema):
    plant = _plant_setup(app)
    values = {'fecha_trabajo': '2026-09-21', 'idempotency_key': uuid.uuid4().hex, 'filas': [
        _values(plant, ids['ot'], horas_trabajadas='2'),
        _values(plant, ids['ot'], horas_trabajadas='3'),
    ]}
    session = login('editor')
    response = session.post('/api/v1/production/labor/batch', json=values)
    assert response.status_code == 201, response.get_json()
    records = response.get_json()['data']['registros']
    assert len(records) == 1 and Decimal(str(records[0]['horas_trabajadas'])) == Decimal('5')
    bad = {**values, 'fecha_trabajo': '2026-09-22', 'idempotency_key': uuid.uuid4().hex,
        'filas': [values['filas'][0], {**values['filas'][1], 'horas_trabajadas': '-1'}]}
    assert session.post('/api/v1/production/labor/batch', json=bad).status_code == 409
    with app.app_context():
        assert RegistroTareoProduccion.query.count() == 1


def test_legacy_packing_edit_rechecks_version_after_order_lock(app, ids, login, migrated_schema, monkeypatch):
    import utils.production_lifecycle_guard as guard
    with app.app_context():
        ensure_production_storage_schema()
        db.session.commit()
    original = guard.assert_production_writable
    def intervening_write(order_id):
        with db.engine.begin() as connection:
            connection.execute(update(PackingList).where(PackingList.id == ids['packing_list'])
                .values(version=2, nombre='Concurrent Name'))
        original(order_id)
    monkeypatch.setattr(guard, 'assert_production_writable', intervening_write)
    response = login('admin').put(f"/api/produccion/packing_lists/{ids['packing_list']}",
        json={'nombre': 'Old Client Name', 'estructura_ids': [], 'expected_version': 1})
    assert response.status_code == 409, response.get_json()
    with app.app_context():
        row = db.session.get(PackingList, ids['packing_list'])
        assert row.version == 2 and row.nombre == 'Concurrent Name'


@pytest.mark.parametrize('quantity', ['NaN', 'sNaN', '-NaN', 'Infinity', '-Infinity'])
def test_nonfinite_purchase_quantity_is_rejected_without_writes(app, login, quantity):
    session = login('admin')
    response = session.post('/api/v1/requirements', json=purchase_payload(
        detalles=[{'nombre': 'Invalid', 'cantidad': quantity, 'unidad': 'kg'}],
    ))
    assert response.status_code == 400, response.get_json()
    assert response.get_json()['error']['code'] == 'REQUIREMENT_INVALID'
    with app.app_context():
        assert Requerimiento.query.count() == 0
    original = session.post('/api/v1/requirements', json=purchase_payload()).get_json()['data']
    updated = session.put(f"/api/v1/requirements/{original['id']}", json={
        'expected_version': original['version'], 'numero': 'SHOULD-ROLLBACK',
        'detalles': [{'nombre': 'Invalid', 'cantidad': quantity, 'unidad': 'kg'}],
    })
    assert updated.status_code == 400, updated.get_json()
    saved = session.get(f"/api/v1/requirements/{original['id']}").get_json()['data']
    assert saved['version'] == original['version'] and saved['numero'] == original['numero']
    assert saved['detalles'] == original['detalles']
