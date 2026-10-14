from datetime import date
import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT, EventoAuditoria
from models.order_dispatch import OrderDispatch
from models.produccion import PackingList, ComponenteOT, AvanceElementoProcesoV5 as AvanceElementoProceso, ProcesoProduccion, RutaProduccion, RutaProceso
from models.usuario import RolSistema, Usuario
from services import audit_trail
from utils.production_schema import ensure_production_storage_schema


@pytest.fixture()
def ready(app, ids, migrated_schema):
    with app.app_context():
        ensure_production_storage_schema()
        process = ProcesoProduccion(codigo='mesfab', nombre='Fabricación MES', orden=1,
                                   peso_default=100, controla_cantidad=True)
        route = RutaProduccion(codigo='MES-TEST', nombre='Ruta MES prueba')
        db.session.add_all([process, route]); db.session.flush()
        db.session.add(RutaProceso(ruta_id=route.id, proceso_id=process.id, orden=1, peso=100))
        component = db.session.get(ComponenteOT, ids['component'])
        component.ruta_id = route.id
        component.peso_total_kg = 100
        progress = AvanceElementoProceso(componente_id=component.id, proceso_id=process.id,
            orden=1, aplica=True, cantidad_completada=component.cantidad, estado='COMPLETADO')
        db.session.add(progress); db.session.commit()
        return progress.id


def put(client, ids, *, day='2026-10-01', version=1, reason=''):
    return client.put(f'/api/v1/orders/{ids["ot"]}/dispatch', json={
        'fecha_despacho': day, 'expected_version': version, 'motivo': reason})


@pytest.mark.parametrize('role', ['editor', 'admin'])
def test_manual_dispatch_and_replay_preserve_production(app, client, login, ids, ready, role):
    login(role)
    with app.app_context():
        before = [(r.id, r.cantidad_completada, r.estado, r.fecha_inicio, r.fecha_fin)
                  for r in AvanceElementoProceso.query.all()]
    first = put(client, ids)
    assert first.status_code == 200, first.get_json()
    assert first.get_json()['data']['version'] == 2
    assert not first.get_json()['data']['replayed']
    assert put(client, ids).get_json()['data']['replayed']
    for url in ('/api/v1/orders', f'/api/v1/orders/{ids["ot"]}'):
        body = client.get(url).get_json()['data']
        item = body[0] if isinstance(body, list) else body
        assert item['fechas']['fecha_despacho_real'] == '2026-10-01'
    with app.app_context():
        after = [(r.id, r.cantidad_completada, r.estado, r.fecha_inicio, r.fecha_fin)
                 for r in AvanceElementoProceso.query.all()]
        assert after == before
        assert EventoAuditoria.query.filter_by(accion='OT_DESPACHO_REGISTRADO').count() == 1


def test_without_active_packing_list_records_history_without_inventing_progress(app, client, login, ids, migrated_schema):
    with app.app_context():
        ensure_production_storage_schema()
        db.session.get(PackingList, ids['packing_list']).archivado = True
        db.session.commit()
    login('editor')
    response = put(client, ids)
    assert response.status_code == 200, response.get_json()
    assert response.get_json()['data']['dispatch']['modo_registro'] == 'SIN_PACKING_LIST'
    with app.app_context():
        assert AvanceElementoProceso.query.count() == 0
        assert db.session.get(ComponenteOT, ids['component']).hab_real is None


def test_active_packing_list_with_unrecorded_progress_cannot_dispatch(app, client, login, ids, migrated_schema):
    with app.app_context():
        ensure_production_storage_schema()
    login('editor')
    response = put(client, ids)
    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'FABRICATION_INCOMPLETE'
    with app.app_context():
        assert OrderDispatch.query.count() == 0
        assert db.session.get(CatalogoOT, ids['ot']).version == 1


def test_rounded_100_is_insufficient_and_every_active_list_is_checked(app, client, login, ids, ready):
    with app.app_context():
        component = db.session.get(ComponenteOT, ids['component'])
        component.cantidad = 100000
        db.session.get(AvanceElementoProceso, ready).cantidad_completada = 99999
        db.session.commit()
    login('editor')
    assert put(client, ids).status_code == 409
    with app.app_context():
        db.session.get(AvanceElementoProceso, ready).cantidad_completada = 100000
        other = PackingList(ot_id=ids['ot'], nombre='Segundo PL', orden=2)
        db.session.add(other); db.session.flush()
        db.session.add(ComponenteOT(pl_id=other.id, marca='PENDIENTE', cantidad=1,
                                  categoria='FABRICACION', peso_total_kg=None))
        db.session.commit()
    assert put(client, ids).status_code == 409


def test_quality_dispatch_and_warehouse_are_not_fabrication_gates(app, client, login, ids, ready):
    with app.app_context():
        process = ProcesoProduccion.query.filter_by(codigo='lib').one()
        db.session.add(AvanceElementoProceso(componente_id=ids['component'], proceso_id=process.id,
            orden=2, aplica=True, cantidad_completada=0, estado='LISTO'))
        db.session.commit()
    login('editor')
    assert put(client, ids).status_code == 200


@pytest.mark.parametrize('role', ['produccion_planta', 'calidad', 'planeamiento', 'almacen', 'logistica', 'comercial'])
def test_dispatch_is_only_granted_to_office_and_system_admin(app, client, login, ids, ready, role):
    with app.app_context():
        user = db.session.get(Usuario, ids['users']['viewer'])
        user.roles = [RolSistema.query.filter_by(clave=role).one()]
        db.session.commit()
    login('viewer')
    assert put(client, ids).status_code == 403


@pytest.mark.parametrize('day', [None, 7, '2026-02-30', '20261001', '2026-10-01T10:00:00', '2099-01-01'])
def test_invalid_or_future_dispatch_day_is_rejected(client, login, ids, ready, day):
    login('editor')
    assert put(client, ids, day=day).status_code == 400


def test_date_correction_requires_reason_and_current_version(app, client, login, ids, ready):
    login('editor')
    assert put(client, ids).status_code == 200
    assert put(client, ids, day='2026-10-02').status_code == 409
    assert put(client, ids, day='2026-10-02', version=2).status_code == 400
    assert put(client, ids, day='2026-10-02', version=2, reason='Guía revisada').status_code == 200
    with app.app_context():
        event = EventoAuditoria.query.filter_by(accion='OT_DESPACHO_CORREGIDO').one()
        assert event.antes_json['fecha_despacho'] == '2026-10-01'
        assert event.despues_json['fecha_despacho'] == '2026-10-02'
        assert event.motivo == 'Guía revisada'


def test_failed_audit_rolls_back_dispatch_and_order_version(app, client, login, ids, ready, monkeypatch):
    def failed(*args, **kwargs):
        raise RuntimeError('synthetic failure')
    monkeypatch.setattr(audit_trail, 'record', failed)
    login('editor')
    assert put(client, ids).status_code == 500
    with app.app_context():
        assert OrderDispatch.query.count() == 0
        assert db.session.get(CatalogoOT, ids['ot']).version == 1


def test_dispatch_day_cannot_precede_known_fabrication_end(app, client, login, ids, ready):
    with app.app_context():
        db.session.get(AvanceElementoProceso, ready).fecha_fin = date(2026, 10, 3)
        db.session.commit()
    login('editor')
    assert put(client, ids, day='2026-10-02').get_json()['error']['code'] == 'BEFORE_FABRICATION_END'
    assert put(client, ids, day='2026-10-03').status_code == 200


def test_missing_and_archived_orders_are_rejected(app, client, login, ids, ready):
    login('editor')
    assert client.get('/api/v1/orders/2147483000/dispatch').status_code == 404
    with app.app_context():
        db.session.get(CatalogoOT, ids['ot']).archivado = True
        db.session.commit()
    assert put(client, ids).status_code == 404


def test_simultaneous_dispatch_retries_leave_one_declaration(app, ids, ready):
    from conftest import TEST_DATABASE_URL
    if not TEST_DATABASE_URL.startswith('postgresql'):
        pytest.skip('Requires real PostgreSQL row locks')
    from test_postgres_concurrency import run_together
    path = f'/api/v1/orders/{ids["ot"]}/dispatch'
    results = run_together(app, [(ids['users']['editor'], 'put', path, {'json': {
        'fecha_despacho': '2026-10-01', 'expected_version': 1}}) for _ in range(6)])
    assert all(status == 200 for status, body in results), results
    assert sum(not body['data']['replayed'] for status, body in results) == 1
    with app.app_context():
        assert OrderDispatch.query.count() == 1
        assert EventoAuditoria.query.filter_by(accion='OT_DESPACHO_REGISTRADO').count() == 1


def test_simultaneous_different_dispatch_days_conflict(app, ids, ready):
    from conftest import TEST_DATABASE_URL
    if not TEST_DATABASE_URL.startswith('postgresql'):
        pytest.skip('Requires real PostgreSQL row locks')
    from test_postgres_concurrency import run_together
    path = f'/api/v1/orders/{ids["ot"]}/dispatch'
    results = run_together(app, [(ids['users']['editor'], 'put', path, {'json': {
        'fecha_despacho': f'2026-10-0{index}', 'expected_version': 1}}) for index in range(1, 7)])
    assert sorted(status for status, body in results) == [200] + [409] * 5


def test_dispatch_migration_refuses_to_discard_declared_dates(app, client, login, ids, ready):
    import importlib.util
    from pathlib import Path
    from alembic.operations import Operations
    from alembic.migration import MigrationContext
    path = Path(__file__).parents[1] / 'migrations/versions/20261014_0095_manual_order_dispatch.py'
    spec = importlib.util.spec_from_file_location('manual_dispatch_migration', path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    login('editor')
    assert put(client, ids).status_code == 200
    with app.app_context(), db.engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            with pytest.raises(RuntimeError, match='fechas de despacho'):
                migration.downgrade()
    with app.app_context():
        assert db.session.get(OrderDispatch, ids['ot']).fecha_despacho.isoformat() == '2026-10-01'
