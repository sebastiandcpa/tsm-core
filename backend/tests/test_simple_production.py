from datetime import timedelta
import pytest
from sqlalchemy import select

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import PersonalProduccion, PackingList, SesionPersonalProceso
from models.simple_production import SimpleDeliverable, SimpleProductionEvent
from utils.plant_time import plant_day
from utils.production_schema import ensure_production_storage_schema


@pytest.fixture()
def simple(app, client, login, migrated_schema):
    with app.app_context():
        ensure_production_storage_schema()
        person = PersonalProduccion(nombre='Responsable simple', nombre_clave='responsable simple', activo=True)
        db.session.add(person)
        db.session.commit()
        person_id = person.id
    login('editor')
    response = client.post('/api/v1/orders', json={
        'ot': '2026-SIMPLE', 'cliente': 'Cliente simple', 'descripcion': 'Paneles',
        'fecha_iniciado': '', 'fecha_termino': '', 'estado': 'No Empezado',
        'production_mode': 'SIMPLE',
        'simple_initial': {'description': 'Paneles <script>alert(1)</script>', 'planned': '8', 'unit': 'UND'},
    })
    assert response.status_code == 201, response.get_json()
    order = response.get_json()['data']
    assert order['production_mode'] == 'SIMPLE'
    return order['id'], person_id


def get(client, simple):
    return client.get(f'/api/v1/orders/{simple[0]}/simple-production').get_json()['data']


def command(client, simple, name, values, *, key=None, version=None):
    current = get(client, simple)
    return client.post(f'/api/v1/orders/{simple[0]}/simple-production/{name}', json={
        **values, 'expected_version': current['version'] if version is None else version,
        'idempotency_key': key or f'{name}-{current["version"]}',
    })


def start(client, simple):
    response = command(client, simple, 'details', {'responsible_id': simple[1], 'started_on': (plant_day() - timedelta(days=1)).isoformat(), 'finished_on': ''})
    assert response.status_code == 200, response.get_json()
    return get(client, simple)['items'][0]['id']


def test_simple_partial_finish_close_and_no_synthetic_execution(app, client, simple):
    item = start(client, simple)
    assert command(client, simple, 'record', {'item_id': item, 'completed': '6'}).status_code == 200
    url = f'/api/v1/orders/{simple[0]}/commands/'
    state = client.get(f'/api/v1/orders/{simple[0]}/lifecycle').get_json()['data']
    assert not state['ready_to_complete']
    assert client.post(url + 'complete-production', json={'expected_version': state['version']}).status_code == 409
    assert command(client, simple, 'record', {'item_id': item, 'completed': '8'}).status_code == 200
    state = client.get(f'/api/v1/orders/{simple[0]}/lifecycle').get_json()['data']
    assert state['ready_to_complete']
    assert client.post(url + 'complete-production', json={'expected_version': state['version']}).status_code == 200
    done = get(client, simple)
    assert done['locked'] and done['status'] == 'Terminado' and done['finished_on'] == plant_day().isoformat()
    assert command(client, simple, 'record', {'item_id': item, 'completed': '7', 'reason': 'Corrección'}).status_code == 409
    assert client.post(url + 'close', json={'expected_version': done['version']}).status_code == 200
    with app.app_context():
        assert PackingList.query.filter_by(ot_id=simple[0]).count() == 0
        assert SesionPersonalProceso.query.count() == 0
        assert SimpleProductionEvent.query.filter_by(ot_id=simple[0]).count() == 3


def test_record_requires_real_start_and_responsible(client, simple):
    item = get(client, simple)['items'][0]['id']
    assert command(client, simple, 'record', {'item_id': item, 'completed': '8'}).status_code == 422


@pytest.mark.parametrize('amount', ['-1', '8.001', 'NaN', 'Infinity', True, {}, '1.0001'])
def test_invalid_quantities_never_change_result(client, simple, amount):
    item = start(client, simple)
    before = get(client, simple)
    assert command(client, simple, 'record', {'item_id': item, 'completed': amount}).status_code == 422
    assert get(client, simple)['version'] == before['version']
    assert get(client, simple)['items'][0]['completed'] == '0.000'


def test_retry_is_scoped_to_actor_command_and_payload(app, client, login, simple):
    item = start(client, simple)
    version = get(client, simple)['version']
    values = {'item_id': item, 'completed': '6'}
    assert command(client, simple, 'record', values, key='lost-response', version=version).status_code == 200
    assert command(client, simple, 'record', values, key='lost-response', version=version).status_code == 200
    assert command(client, simple, 'record', {**values, 'completed': '7'}, key='lost-response', version=version).status_code == 409
    login('admin')
    assert command(client, simple, 'record', values, key='lost-response', version=version).status_code == 409
    with app.app_context():
        assert SimpleProductionEvent.query.filter_by(ot_id=simple[0], retry_key='lost-response').count() == 1


def test_stale_version_does_not_overwrite_another_change(client, simple):
    item = start(client, simple)
    version = get(client, simple)['version']
    assert command(client, simple, 'record', {'item_id': item, 'completed': '4'}).status_code == 200
    result = command(client, simple, 'record', {'item_id': item, 'completed': '8'}, version=version)
    assert result.status_code == 409 and result.get_json()['error']['code'] == 'VERSION_CONFLICT'
    assert get(client, simple)['items'][0]['completed'] == '4.000'


def test_scope_and_history_corrections_are_explicit(client, simple):
    item = start(client, simple)
    assert command(client, simple, 'record', {'item_id': item, 'completed': '6'}).status_code == 200
    assert command(client, simple, 'record', {'item_id': item, 'completed': '5'}).status_code == 422
    assert command(client, simple, 'record', {'item_id': item, 'completed': '5', 'reason': 'Conteo verificado'}).status_code == 200
    assert command(client, simple, 'remove-item', {'item_id': item, 'reason': 'No aplica'}).status_code == 422
    assert command(client, simple, 'update-item', {'item_id': item, 'description': 'Paneles', 'planned': '4', 'unit': 'UND', 'reason': 'Corrección'}).status_code == 422
    assert command(client, simple, 'add-item', {'description': 'EEMM', 'planned': '1.5', 'unit': 'kg'}).status_code == 200
    new_item = get(client, simple)['items'][1]['id']
    assert command(client, simple, 'remove-item', {'item_id': new_item, 'reason': 'Se registró en otra OT'}).status_code == 200
    assert get(client, simple)['total'] == 1


def test_foreign_deliverable_is_rejected(app, client, simple):
    item = start(client, simple)
    with app.app_context():
        row = db.session.get(SimpleDeliverable, item)
        other = CatalogoOT(ot='2026-OTHER-SIMPLE', cliente='Otro', estado='No Empezado')
        db.session.add(other); db.session.flush()
        from models.simple_production import SimpleProduction
        db.session.add(SimpleProduction(ot_id=other.item)); db.session.flush()
        foreign = SimpleDeliverable(ot_id=other.item, description='Otro', unit='UND', planned=1)
        db.session.add(foreign); db.session.commit()
        foreign_id = foreign.id
    assert command(client, simple, 'record', {'item_id': foreign_id, 'completed': '1'}).status_code == 404


def test_real_dates_and_inactive_responsible_are_validated(app, client, simple):
    assert command(client, simple, 'details', {'responsible_id': simple[1], 'started_on': (plant_day() + timedelta(days=1)).isoformat()}).status_code == 422
    assert command(client, simple, 'details', {'responsible_id': simple[1], 'started_on': plant_day().isoformat(), 'finished_on': plant_day().isoformat()}).status_code == 422
    with app.app_context():
        db.session.get(PersonalProduccion, simple[1]).activo = False
        db.session.commit()
    assert command(client, simple, 'details', {'responsible_id': simple[1], 'started_on': plant_day().isoformat()}).status_code == 422


def test_catalog_tracking_report_and_detailed_mutation_guard(client, login, simple):
    start(client, simple)
    order = client.get(f'/api/v1/orders/{simple[0]}').get_json()['data']
    assert order['simple_summary']['total'] == 1
    assert order['fechas']['fecha_inicio_fabricacion_real']
    tracking = client.get('/api/v1/production/tracking').get_json()
    row = next(row for row in tracking['data']['orders'] if row['id'] == simple[0])
    assert row['production_mode'] == 'SIMPLE' and 'PACKING_LIST_MISSING' not in row['attention_codes']
    assert client.get(f'/api/v1/orders/{simple[0]}/simple-production/report').status_code == 200
    login('viewer')
    assert client.get(f'/api/v1/orders/{simple[0]}/simple-production/report').status_code == 403
    login('admin')
    report = client.get(f'/api/v1/orders/{simple[0]}/simple-production/report')
    assert report.status_code == 200
    assert b'&lt;script&gt;' in report.data and b'<script>alert' not in report.data
    packing = client.post('/api/produccion/packing_lists', json={'ot_id': simple[0], 'nombre': 'No corresponde'})
    assert packing.status_code == 409


def test_viewer_cannot_mutate(client, login, simple):
    login('viewer')
    response = client.post(f'/api/v1/orders/{simple[0]}/simple-production/add-item', json={})
    assert response.status_code == 403


def test_simple_dispatch_requires_completion_and_valid_day(client, simple):
    item = start(client, simple)
    path = f'/api/v1/orders/{simple[0]}/dispatch'
    # Dispatch uses its existing PUT resource and remains independent of OT closure.
    assert client.put(path, json={'expected_version': get(client, simple)['version'], 'fecha_despacho': plant_day().isoformat()}).status_code == 409
    assert command(client, simple, 'record', {'item_id': item, 'completed': '8'}).status_code == 200
    data = get(client, simple)
    assert client.post(f'/api/v1/orders/{simple[0]}/commands/complete-production', json={'expected_version': data['version']}).status_code == 200
    data = get(client, simple)
    assert client.put(path, json={'expected_version': data['version'], 'fecha_despacho': (plant_day() - timedelta(days=2)).isoformat()}).status_code == 400
    assert client.put(path, json={'expected_version': data['version'], 'fecha_despacho': plant_day().isoformat()}).status_code == 200


def test_simple_counts_in_dashboard_without_polluting_physical_progress(client, simple):
    start(client, simple)
    data = client.get('/api/v1/dashboard').get_json()['data']['current']
    row = next(row for row in data['orders'] if row['ot_id'] == simple[0])
    assert row['production_started'] and not row['production_completed']
    assert row['simple_summary']['total'] == 1 and row['processes'] == []
    assert data['kpis']['in_production'] >= 1
    assert data['progress_distribution']['total'] == len([row for row in data['orders'] if row['active'] and row.get('production_mode') != 'SIMPLE'])


def test_referenced_responsible_cannot_be_deleted(app, client, simple):
    start(client, simple)
    with app.app_context():
        from services.personnel_directory import delete_person, RecordReferenced, personnel_reference_map
        assert personnel_reference_map()[simple[1]]['simple_orders'] == 1
        with pytest.raises(RecordReferenced, match='seguimiento simple'):
            delete_person(simple[1])


def test_migration_refuses_to_remove_existing_simple_orders(app, simple):
    import importlib.util
    from pathlib import Path
    from alembic.operations import Operations
    from alembic.migration import MigrationContext
    spec = importlib.util.spec_from_file_location('simple_migration', Path(__file__).parents[1] / 'migrations/versions/20261017_0096_simple_production.py')
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    with app.app_context(), db.engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            with pytest.raises(RuntimeError, match='OT registradas'):
                migration.downgrade()


def test_simple_note_is_audited_and_printed_safely(client, login, simple):
    assert command(client, simple, 'note', {'reason': 'Acabado verificado <img src=x>'}).status_code == 200
    login('admin')
    report = client.get(f'/api/v1/orders/{simple[0]}/simple-production/report')
    assert b'Acabado verificado &lt;img src=x&gt;' in report.data


def test_additive_migration_builds_real_tables_and_preserves_existing_catalog():
    import importlib.util
    from pathlib import Path
    from sqlalchemy import create_engine, text, inspect
    from alembic.operations import Operations
    from alembic.migration import MigrationContext
    spec = importlib.util.spec_from_file_location('simple_upgrade', Path(__file__).parents[1] / 'migrations/versions/20261017_0096_simple_production.py')
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = create_engine('sqlite://')
    with engine.begin() as connection:
        for table, key in (('catalogo_ot', 'item'), ('usuarios', 'id'), ('personal_produccion', 'id')):
            connection.execute(text(f'CREATE TABLE {table} ({key} INTEGER PRIMARY KEY)'))
        connection.execute(text('INSERT INTO catalogo_ot VALUES (138)'))
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
        assert {'ot_produccion_simple', 'ot_entregables', 'ot_produccion_simple_eventos'} <= set(inspect(connection).get_table_names())
        assert connection.execute(text('SELECT item FROM catalogo_ot')).scalar() == 138
        assert connection.execute(text('SELECT count(*) FROM ot_produccion_simple')).scalar() == 0
        with Operations.context(MigrationContext.configure(connection)):
            migration.downgrade()
        assert connection.execute(text('SELECT item FROM catalogo_ot')).scalar() == 138
    engine.dispose()


def test_mode_and_state_cannot_bypass_simple_completion(client, simple):
    data = client.get(f'/api/v1/orders/{simple[0]}').get_json()['data']
    base = {'ot': data['number'], 'cliente': data['client'], 'descripcion': data['description'], 'estado': 'No Empezado', 'fecha_iniciado': '', 'fecha_termino': '', 'expected_version': data['version']}
    assert client.patch(f'/api/v1/orders/{simple[0]}', json={**base, 'production_mode': 'DETAILED'}).status_code == 400
    assert client.patch(f'/api/v1/orders/{simple[0]}', json={**base, 'estado': 'Terminado'}).status_code == 400


def test_summary_access_does_not_grant_operational_detail(app, client, login, ids, simple):
    start(client, simple)
    from models.usuario import Usuario, RolSistema
    with app.app_context():
        user = db.session.get(Usuario, ids['users']['admin'])
        role = RolSistema.query.filter_by(clave='calidad').one()
        user.roles = [role]
        db.session.commit()
        assert user.has_permission('production.view') and not user.has_permission('production.order.view')
    login('admin')
    root = f'/api/v1/orders/{simple[0]}/simple-production'
    assert client.get(root).status_code == 403
    assert client.get(root + '/report').status_code == 403
    assert client.post(root + '/note', json={'reason': 'No autorizado'}).status_code == 403


def test_migration_generates_additive_postgres_ddl_without_connection():
    import importlib.util
    from io import StringIO
    from pathlib import Path
    from alembic.operations import Operations
    from alembic.migration import MigrationContext
    spec = importlib.util.spec_from_file_location('simple_postgres_ddl', Path(__file__).parents[1] / 'migrations/versions/20261017_0096_simple_production.py')
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    output = StringIO()
    context = MigrationContext.configure(dialect_name='postgresql', opts={'as_sql': True, 'output_buffer': output})
    with Operations.context(context):
        migration.upgrade()
    ddl = output.getvalue()
    assert ddl.count('CREATE TABLE') == 3
    assert 'ALTER TABLE catalogo_ot' not in ddl and 'DROP ' not in ddl
    assert 'uq_simple_retry' in ddl and 'ck_simple_quantities' in ddl
