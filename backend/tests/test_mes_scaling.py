import pytest

from db_config import db
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema
from utils.runtime_settings import runtime_topology, configuration_issues
from utils.database_settings import engine_options


@pytest.mark.parametrize('environment', [
    {'WEB_CONCURRENCY': '2'}, {'APP_MAX_REPLICAS': '3'}, {'APP_RUNTIME_MODE': 'scaled'},
])
def test_scaling_is_detected_from_workers_replicas_or_explicit_mode(environment):
    assert runtime_topology(environment)['scaled']


@pytest.mark.parametrize('environment,issue', [
    ({'WEB_CONCURRENCY': 'zero'}, 'INVALID_WEB_CONCURRENCY'),
    ({'APP_MAX_REPLICAS': '0'}, 'INVALID_APP_MAX_REPLICAS'),
    ({'APP_RUNTIME_MODE': 'single', 'WEB_CONCURRENCY': '2'}, 'SINGLE_MODE_WITH_MULTIPLE_PROCESSES'),
])
def test_invalid_topology_does_not_silently_pass_as_a_single_process(environment, issue):
    assert issue in runtime_topology(environment)['issues']


def test_scaled_deployment_requires_shared_limits_and_fits_database_budget():
    config = {'MES_SCALED_RUNTIME': True, 'MES_RUNTIME_TOPOLOGY': runtime_topology({
        'WEB_CONCURRENCY': '2', 'APP_MAX_REPLICAS': '3'}),
        'MES_DATABASE_CONNECTION_BUDGET': 40,
        'SQLALCHEMY_ENGINE_OPTIONS': {'pool_size': 5, 'max_overflow': 5},
        'RATELIMIT_STORAGE_URI': 'memory://'}
    assert configuration_issues(config) == ['SHARED_RATE_LIMIT_STORAGE_REQUIRED', 'DATABASE_CONNECTION_BUDGET_EXCEEDED']
    config['RATELIMIT_STORAGE_URI'] = 'rediss://user:secret@redis.example:6380/0'
    config['MES_DATABASE_CONNECTION_BUDGET'] = 60
    assert configuration_issues(config) == []


def test_readiness_rejects_scaled_memory_limits_but_liveness_stays_up(app, client, migrated_schema, monkeypatch):
    monkeypatch.setitem(app.config, 'MES_SCALED_RUNTIME', True)
    monkeypatch.setitem(app.config, 'MES_DATABASE_CONNECTION_BUDGET', 10)
    response = client.get('/health/ready')
    assert response.status_code == 503
    assert response.get_json()['checks'] == ['SHARED_RATE_LIMIT_STORAGE_REQUIRED']
    assert client.get('/health/live').status_code == 200


def test_readiness_rejects_failed_shared_storage(app, client, migrated_schema, monkeypatch):
    from extensions import limiter
    monkeypatch.setitem(app.config, 'MES_SCALED_RUNTIME', True)
    monkeypatch.setitem(app.config, 'RATELIMIT_STORAGE_URI', 'redis://test-host/0')
    monkeypatch.setitem(app.config, 'MES_DATABASE_CONNECTION_BUDGET', 10)
    monkeypatch.setattr(limiter.storage, 'check', lambda: False)
    assert client.get('/health/ready').get_json()['reason'] == 'shared_rate_limit_unavailable'


def test_scaled_workers_do_not_serve_operational_snapshots_from_local_memory(app, monkeypatch):
    from controllers import mes_controller as mes
    from controllers import api_v1_controller as api
    from controllers import reporte_fotografico_controller as photos
    from services import notification_alerts as alerts
    monkeypatch.setitem(app.config, 'MES_SCALED_RUNTIME', True)
    # Exercise the real cache branches, which ordinary test mode bypasses.
    monkeypatch.setitem(app.config, 'TESTING', False)
    with app.app_context():
        assert mes._cached_dashboard_value('scale-test', lambda: {'version': 1}) == {'version': 1}
        assert mes._cached_dashboard_value('scale-test', lambda: {'version': 2}) == {'version': 2}
        calls = iter([{'version': 1}, {'version': 2}])
        monkeypatch.setattr(api, 'build_dashboard', lambda *a, **k: next(calls))
        assert api._dashboard_analytics('scale-test', False) == {'version': 1}
        assert api._dashboard_analytics('scale-test', False) == {'version': 2}
        photos._store_drive_listing('photos', 'scale-ot', ['old'])
        assert photos._cached_drive_listing('photos', 'scale-ot') is None
        photos._store_photo_count(123456, {'count': 4})
        assert photos._cached_photo_count(123456) is None
        assert alerts._cached('scale-test', lambda: 1) == 1
        assert alerts._cached('scale-test', lambda: 2) == 2


def test_database_waits_have_bounded_tunable_timeouts():
    options = engine_options('postgresql://test@localhost/tsm_mes_test', environ={})['connect_args']['options']
    assert 'statement_timeout=30000' in options and 'lock_timeout=10000' in options
    assert 'idle_in_transaction_session_timeout=60000' in options
    custom = engine_options('postgresql://test@localhost/tsm_mes_test', environ={
        'DB_STATEMENT_TIMEOUT_MS': '5000', 'DB_LOCK_TIMEOUT_MS': '1000',
        'DB_IDLE_TRANSACTION_TIMEOUT_MS': '12000'})['connect_args']['options']
    assert 'statement_timeout=5000' in custom and 'lock_timeout=1000' in custom
    assert 'idle_in_transaction_session_timeout=12000' in custom


def test_postgres_connection_applies_timeouts(app):
    from conftest import TEST_DATABASE_URL
    from sqlalchemy import text
    if not TEST_DATABASE_URL.startswith('postgresql'):
        pytest.skip('PostgreSQL session settings')
    with app.app_context(), db.engine.connect() as connection:
        assert connection.execute(text('SHOW statement_timeout')).scalar_one() == '30s'
        assert connection.execute(text('SHOW lock_timeout')).scalar_one() == '10s'
        assert connection.execute(text('SHOW idle_in_transaction_session_timeout')).scalar_one() == '1min'


def test_queue_coordination_keeps_its_lock_without_weakening_pool_timeouts(app):
    from conftest import TEST_DATABASE_URL
    from sqlalchemy import text
    from services.photo_queue import _SingleConsumer
    if not TEST_DATABASE_URL.startswith('postgresql'):
        pytest.skip('PostgreSQL advisory locks')
    with app.app_context():
        owner = _SingleConsumer()
        with owner as acquired:
            assert acquired
            assert owner.connection.execute(text('SHOW idle_in_transaction_session_timeout')).scalar_one() == '0'
            with _SingleConsumer() as another:
                assert not another
        with db.engine.connect() as connection:
            assert connection.execute(text('SHOW idle_in_transaction_session_timeout')).scalar_one() == '1min'


def test_queue_entry_failure_releases_its_connection(app, monkeypatch):
    from conftest import TEST_DATABASE_URL
    from services.photo_queue import _SingleConsumer
    if not TEST_DATABASE_URL.startswith('postgresql'):
        pytest.skip('PostgreSQL coordination connection')
    class BrokenConnection:
        closed = False
        def execute(self, *args, **kwargs):
            raise RuntimeError('synthetic connection failure')
        def close(self):
            self.closed = True
    broken = BrokenConnection()
    with app.app_context():
        monkeypatch.setattr(db.engine, 'connect', lambda: broken)
        consumer = _SingleConsumer()
        with pytest.raises(RuntimeError, match='synthetic connection failure'):
            consumer.__enter__()
        assert broken.closed and consumer.connection is None


@pytest.mark.parametrize('url', ['/api/mes/dashboard/resumen', '/api/mes/dashboard/operacion'])
def test_legacy_dashboard_cannot_bypass_the_module_permission(app, client, login, ids, url):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['viewer'])
        user.roles = [RolSistema.query.filter_by(clave='produccion_planta').one()]
        db.session.commit()
    login('viewer')
    assert client.get(url).status_code == 403


@pytest.mark.parametrize('url', ['/api/v1/requirements/1/complete', '/api/v1/requirements/1/details/1'])
@pytest.mark.parametrize('payload', [['bad'], 'bad', True, 5])
def test_requirement_commands_reject_scalars_without_internal_error(client, login, url, payload):
    login('admin')
    response = client.patch(url, json=payload) if '/details/' in url else client.post(url, json=payload)
    assert response.status_code == 400


def test_frozen_route_lookup_is_scoped_to_loaded_components(app, ids, migrated_schema):
    from sqlalchemy import event, select
    from models.produccion import ComponenteOT
    from services.production_progress import _v5_route_process_weights
    with app.app_context():
        foreign = [ComponenteOT(pl_id=ids['packing_list'], marca=f'OUTSIDE-{i}', cantidad=1)
                   for i in range(70)]
        db.session.add_all(foreign); db.session.commit(); db.session.expunge_all()
        selected = db.session.execute(select(ComponenteOT).where(ComponenteOT.id == ids['component'])).scalar_one()
        queries = []
        def record(_conn, _cursor, statement, parameters, _context, _many):
            if 'componentes_ot.ruta_version_id' in statement and 'SELECT' in statement:
                queries.append((statement, parameters))
        event.listen(db.engine, 'before_cursor_execute', record)
        try:
            with app.test_request_context('/'):
                _v5_route_process_weights(selected)
        finally:
            event.remove(db.engine, 'before_cursor_execute', record)
        assert len(queries) == 1
        assert 'componentes_ot.id IN' in queries[0][0]
        values = list(queries[0][1].values()) if isinstance(queries[0][1], dict) else queries[0][1]
        assert list(values) == [ids['component']]


def test_large_frozen_route_lookups_keep_every_sql_batch_bounded(app, migrated_schema):
    from sqlalchemy import event
    from services.production_progress import (
        _load_v5_component_versions, _load_v5_version_weights, _load_v5_manual_versions,
    )
    # Explicitly retain more than two batches, independent of ORM garbage
    # collection. An already loaded component can make a 500-row page 501 ids.
    selected = list(range(100000, 101001))
    sizes = []
    def record(_conn, _cursor, statement, parameters, _context, _many):
        if ' IN (' in statement and any(table in statement for table in (
            'componentes_ot.ruta_version_id', 'ruta_version_procesos', 'ruta_versiones',
        )):
            sizes.append(len(parameters))
    with app.app_context():
        event.listen(db.engine, 'before_cursor_execute', record)
        try:
            assert _load_v5_component_versions(selected) == dict.fromkeys(selected)
            assert _load_v5_version_weights(selected) == dict.fromkeys(selected, {})
            assert _load_v5_manual_versions(selected) == set()
        finally:
            event.remove(db.engine, 'before_cursor_execute', record)
    assert sizes and max(sizes) <= 500
    assert len(sizes) == 9
