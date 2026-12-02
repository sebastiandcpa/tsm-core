import pytest
from sqlalchemy import text
from db_config import db
from models.catalogo_ot import CatalogoOT, CatalogoOTV5, utc_now
from models.produccion import AvanceElementoProcesoV5, BitacoraOT, ComponenteOT, ProcesoProduccionV5
from models.usuario import RolSistema, Usuario
from services.production_execution_service import ProductionExecutionService as Execution
from services.production_lifecycle import LifecycleError, lifecycle_row, transition
from test_production_retrospective_execution import _retrospective_fixture
from utils.production_schema import ensure_production_storage_schema
from utils.schema_capabilities import reset_schema_capabilities


@pytest.fixture()
def lifecycle(app, ids):
    progress_id, people = _retrospective_fixture(app, ids)
    with app.app_context():
        ensure_production_storage_schema()
        db.session.execute(text('CREATE TABLE IF NOT EXISTS alembic_version (version_num VARCHAR(32) NOT NULL)'))
        db.session.execute(text('DELETE FROM alembic_version'))
        db.session.execute(text("INSERT INTO alembic_version VALUES ('20260830_0025')"))
        component = db.session.get(ComponenteOT, ids['component'])
        component.peso_total_kg = 100
        admin = db.session.get(Usuario, ids['users']['admin'])
        admin.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        db.session.commit()
        reset_schema_capabilities()
    return progress_id, people


def fill(app, lifecycle):
    with app.app_context():
        Execution.adjust_progress(lifecycle[0], 4, 'Conteo verificado', 'test-fill', 'Oficina')
        db.session.commit()


def command(client, ids, name, version=1):
    return client.post(f'/api/v1/orders/{ids["ot"]}/commands/{name}', json={'expected_version': version})


def test_explicit_completion_closure_and_repeated_requests(app, client, login, ids, lifecycle):
    fill(app, lifecycle)
    login('editor')
    url = f'/api/v1/orders/{ids["ot"]}/lifecycle'
    data = client.get(url).get_json()['data']
    assert data['progress'] == 100 and data['production_status'] == 'IN_PROGRESS'
    assert data['ot_status'] == 'ACTIVE' and data['ready_to_complete']
    assert command(client, ids, 'close').status_code == 409
    assert command(client, ids, 'complete-production').status_code == 200
    data = client.get(url).get_json()['data']
    assert data['production_status'] == 'COMPLETED' and data['ot_status'] == 'ACTIVE'
    receipt = command(client, ids, 'complete-production').get_json()['data']
    assert receipt['replayed'] and receipt['version'] == 2
    assert command(client, ids, 'close', 1).status_code == 409
    assert command(client, ids, 'close', 2).status_code == 200
    assert command(client, ids, 'close', 2).get_json()['data']['replayed']
    receipt = command(client, ids, 'complete-production').get_json()['data']
    assert receipt['replayed'] and receipt['ot_status'] == 'CLOSED' and receipt['version'] == 3
    assert client.get(url).get_json()['data']['ot_status'] == 'CLOSED'
    with app.app_context():
        assert db.session.get(CatalogoOT, ids['ot']).version == 3
        assert BitacoraOT.query.filter_by(tipo='lifecycle').count() == 2


def test_below_100_and_rounded_100_cannot_complete(app, client, login, ids, lifecycle):
    login('editor')
    assert command(client, ids, 'complete-production').status_code == 409
    with app.app_context():
        db.session.get(ComponenteOT, ids['component']).cantidad = 100000
        db.session.get(AvanceElementoProcesoV5, lifecycle[0]).cantidad_completada = 99999
        db.session.commit()
    assert command(client, ids, 'complete-production').status_code == 409
    with app.app_context():
        assert BitacoraOT.query.filter_by(tipo='lifecycle').count() == 0


# La matriz del 11/09 da al administrador «acceso a todo»: produce y cierra.
@pytest.mark.parametrize('roles,production,can_lifecycle', [
    (['administrador_sistema'], True, True),
    (['produccion_oficina'], True, True),
    (['administrador_sistema', 'produccion_oficina'], True, True),
    (['almacen'], False, False),
])
def test_multi_role_union_and_operational_lifecycle(app, client, login, ids, lifecycle, roles, production, can_lifecycle):
    with app.app_context():
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = RolSistema.query.filter(RolSistema.clave.in_(roles)).all()
        db.session.commit()
    fill(app, lifecycle)
    login('admin')
    user = client.get('/api/v1/auth/me').get_json()['data']['user']
    permissions = set(user['permissions'])
    assert set(user['roles']) == set(roles)
    assert ('production.edit' in permissions) == production
    assert ('users.manage' in permissions) == ('administrador_sistema' in roles)
    assert ('ot.close' in permissions) == can_lifecycle
    assert ('production.complete' in permissions) == can_lifecycle
    assert ('warehouse.movements.create' in permissions) == bool(
        {'almacen', 'administrador_sistema'} & set(roles)
    )
    assert command(client, ids, 'complete-production').status_code == (200 if can_lifecycle else 403)
    assert command(client, ids, 'close', 2).status_code == (200 if can_lifecycle else 403)


def test_live_work_must_be_finished_before_manual_completion(app, client, login, ids, lifecycle):
    with app.app_context():
        assignment = Execution.assign(lifecycle[0], lifecycle[1][0], 'RESPONSABLE')
        session = Execution.open_session(assignment.id, 'start-live', 'Oficina')
        Execution.record_progress(lifecycle[0], 4, 'record-live', 'Oficina', session_id=session.id)
        db.session.commit()
    login('editor')
    assert command(client, ids, 'complete-production').status_code == 409


@pytest.mark.parametrize('state', ['COMPLETADA', 'CERRADA', 'CANCELADA'])
def test_terminal_ot_blocks_legacy_and_new_production_writes(app, client, login, ids, lifecycle, state):
    with app.app_context():
        row = lifecycle_row(ids['ot'], create=True)
        row.estado_operacional = state
        if state == 'CANCELADA':
            row.motivo_cancelacion = 'Cancelación de prueba'
            row.cancelada_por_nombre = 'Oficina'
            row.fecha_cancelacion = utc_now()
        db.session.commit()
    login('editor')
    workspace = client.get(f'/api/v1/production/orders/{ids["ot"]}')
    assert workspace.status_code == 200
    capabilities = workspace.get_json()['data']['capabilities']
    assert capabilities['view'] is True
    assert not any(capabilities[key] for key in ('edit', 'execute', 'configure_route'))
    requests = [
        ('post', '/api/produccion/packing_lists', {'ot_id': ids['ot'], 'nombre': 'Otro'}),
        ('put', f'/api/produccion/packing_lists/{ids["packing_list"]}', {'nombre': 'Otro'}),
        ('post', '/api/produccion/packing_lists/reordenar', {'orden': [ids['packing_list']]}),
        ('post', '/api/produccion/importar', {'pl_id': ids['packing_list']}),
        ('post', '/api/produccion/actualizar_celda', {'id': ids['component'], 'campo': 'hab_real', 'valor': 4, 'expected_version': 1}),
        ('put', f'/api/produccion/avances/{lifecycle[0]}/ejecucion-retrospectiva', {}),
        ('put', f'/api/produccion/ot/{ids["ot"]}/configuracion-procesos', {}),
        ('post', f'/api/v1/production/progress/{lifecycle[0]}/commands/adjust', {'expected_version': 1, 'quantity': 2, 'reason': 'Conteo', 'idempotency_key': 'closed'}),
    ]
    for method, url, data in requests:
        response = getattr(client, method)(url, json=data)
        assert response.status_code == 409, (url, response.get_json())
    # Archivar un lote es del administrador; también lo frena una OT terminada.
    login('admin')
    archived = client.delete(f'/api/produccion/packing_lists/{ids["packing_list"]}')
    assert archived.status_code == 409, archived.get_json()
    with app.app_context():
        assert db.session.get(CatalogoOTV5, ids['ot']).estado_operacional == state


def test_quality_and_dispatch_do_not_gate_production(app, client, login, ids, lifecycle):
    fill(app, lifecycle)
    with app.app_context():
        for code in ('lib', 'des'):
            process = ProcesoProduccionV5.query.filter_by(codigo=code).one()
            db.session.add(AvanceElementoProcesoV5(componente_id=ids['component'], proceso_id=process.id,
                orden=process.orden, aplica=True, cantidad_completada=0, estado='LISTO'))
        db.session.commit()
    login('editor')
    assert command(client, ids, 'complete-production').status_code == 200


def test_service_rejects_users_without_lifecycle_capability(app, ids, lifecycle):
    fill(app, lifecycle)
    with app.app_context():
        with pytest.raises(PermissionError):
            transition(ids['ot'], 'complete-production', db.session.get(Usuario, ids['users']['viewer']), 1)
        db.session.rollback()


def test_end_to_end_office_execution_completion_and_closure(client, login, ids, lifecycle):
    login('editor')
    base = f'/api/v1/production/progress/{lifecycle[0]}'
    version = 1

    def execute(name, **payload):
        nonlocal version
        response = client.post(f'{base}/commands/{name}', json={
            'expected_version': version, 'idempotency_key': f'e2e-{name}', **payload})
        assert response.status_code == 200, response.get_json()
        data = response.get_json()['data']
        version = data['packing_list_version']
        return data

    assignment = execute('assign', personnel_id=lifecycle[1][0], role='RESPONSABLE')['assignments'][0]['id']
    session = execute('start', assignment_id=assignment)['sessions'][0]['id']
    execute('pause', session_id=session)
    execute('resume', session_id=session)
    execute('record', session_id=session, quantity_delta=4)
    execute('complete', session_id=session)
    incident = execute('report-incident', type='PRODUCCION', severity='BAJA', description='Observación de turno')['incidents'][0]['id']
    execute('review-incident', incident_id=incident)
    execute('resolve-incident', incident_id=incident, resolution='Resuelto por Oficina')
    assert len(client.get(f'{base}/execution').get_json()['data']['events']) == 5
    assert command(client, ids, 'complete-production').status_code == 200
    assert command(client, ids, 'complete-production').status_code == 200
    assert command(client, ids, 'close', 2).status_code == 200
    login('editor')
    detail = client.get(f'{base}/execution').get_json()['data']
    assert not any(detail['capabilities'].values())
    assert client.post(f'{base}/commands/adjust', json={'expected_version': version,
        'idempotency_key': 'e2e-closed', 'quantity': 2, 'reason': 'No reabrir'}).status_code == 409


@pytest.mark.parametrize('case', ['empty', 'weightless', 'cancelled'])
def test_completion_requires_real_available_scope(app, client, login, ids, lifecycle, case):
    fill(app, lifecycle)
    with app.app_context():
        if case == 'cancelled':
            from datetime import datetime
            state = lifecycle_row(ids['ot'], create=True)
            state.estado_operacional = 'CANCELADA'
            state.motivo_cancelacion = 'Prueba'
            state.cancelada_por_nombre = 'Administrador'
            state.fecha_cancelacion = datetime.now()
        else:
            component = db.session.get(ComponenteOT, ids['component'])
            if case == 'empty':
                component.categoria = 'SUMINISTRO'
            else:
                component.peso_total_kg = None
                component.peso_unitario_kg = None
        db.session.commit()
    login('editor')
    assert command(client, ids, 'complete-production').status_code == 409


def test_additive_permission_migration_without_runtime_repair(app, client, login, ids, lifecycle, monkeypatch):
    from importlib import import_module
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    migration = import_module('migrations.versions.20260905_0026_production_v1_permissions')
    with app.app_context():
        role = RolSistema.query.filter_by(clave='administrador_sistema').one()
        role.permisos = [p for p in role.permisos if p.clave not in {'ot.view', 'ot.create', 'ot.edit', 'ot.archive', 'ot.close', 'production.complete'}]
        db.session.commit()
        before_roles = set(db.session.get(Usuario, ids['users']['admin']).role_keys)
        # Execute this data-only revision on the disposable SQLite, not upgrade
        # the historical PostgreSQL migration chain and never connect to Neon.
        with Operations.context(MigrationContext.configure(db.session.connection())):
            migration.upgrade()
            migration.upgrade()
        db.session.commit()
        assert db.session.get(Usuario, ids['users']['admin']).role_keys == before_roles
    monkeypatch.setenv('AUTO_REPAIR_PRODUCTION_SCHEMA', 'false')
    fill(app, lifecycle)
    login('admin')
    permissions = client.get('/api/v1/auth/me').get_json()['data']['user']['permissions']
    assert {'ot.view', 'ot.close', 'production.complete', 'users.manage'} <= set(permissions)
    # El administrador también opera almacén en la matriz vigente.
    assert 'warehouse.movements.create' in permissions
    assert command(client, ids, 'complete-production').status_code == 200
