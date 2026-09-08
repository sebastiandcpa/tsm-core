from types import SimpleNamespace

import pytest

from db_config import db
from models.produccion import EventoProduccion, PackingList
from test_production_retrospective_execution import _retrospective_fixture


@pytest.fixture()
def execution(app, ids, monkeypatch):
    monkeypatch.setattr('controllers.production_execution_controller.get_schema_capabilities',
                        lambda: SimpleNamespace(supports_v5_production_execution=True))
    return _retrospective_fixture(app, ids)


def test_commands_require_authentication_and_scoped_permissions(client, login, execution):
    progress_id, _ = execution
    path = f'/api/v1/production/progress/{progress_id}/commands/adjust'
    assert client.post(path, json={}).status_code == 401
    login('viewer')
    assert client.post(path, json={}).status_code == 403
    assert client.get(f'/api/v1/production/progress/{progress_id}/execution').status_code == 200
    login('admin')
    assert client.post(path, json={}).status_code == 403


def test_api_assignment_session_progress_and_retry(app, client, login, execution, ids):
    progress_id, people = execution
    login('editor')
    base = f'/api/v1/production/progress/{progress_id}'

    def command(name, version, **data):
        return client.post(f'{base}/commands/{name}', json={'expected_version': version, **data})

    assigned = command('assign', 1, personnel_id=people[0], role='RESPONSABLE')
    assert assigned.status_code == 200, assigned.get_json()
    assignment_id = assigned.get_json()['data']['assignments'][0]['id']
    started = command('start', 2, assignment_id=assignment_id, idempotency_key='start')
    assert started.status_code == 200, started.get_json()
    session_id = started.get_json()['data']['sessions'][0]['id']
    assert command('pause', 3, session_id=session_id, idempotency_key='pause').status_code == 200
    replay = command('pause', 3, session_id=session_id, idempotency_key='pause')
    assert replay.status_code == 200, replay.get_json()
    assert replay.get_json()['replayed'] is True
    assert replay.get_json()['data']['packing_list_version'] == 4
    assert command('resume', 4, session_id=session_id, idempotency_key='resume').status_code == 200
    assert command('record', 5, session_id=session_id, quantity_delta=4, idempotency_key='record').status_code == 200
    completed = command('complete', 6, session_id=session_id, idempotency_key='complete')
    assert completed.status_code == 200, completed.get_json()
    assert completed.get_json()['data']['state'] == 'COMPLETADO'
    assert completed.get_json()['data']['sessions'][0]['state'] == 'CERRADA'
    with app.app_context():
        assert EventoProduccion.query.count() == 5
        assert db.session.get(PackingList, ids['packing_list']).version == 7


def test_stale_version_and_invalid_command_are_atomic(app, client, login, execution, ids):
    progress_id, _ = execution
    login('editor')
    path = f'/api/v1/production/progress/{progress_id}/commands/adjust'
    payload = {'expected_version': 99, 'quantity': 2, 'reason': 'Conteo', 'idempotency_key': 'adjust'}
    assert client.post(path, json=payload).status_code == 409
    payload['expected_version'] = 1
    payload['quantity'] = 20
    assert client.post(path, json=payload).status_code == 409
    with app.app_context():
        assert EventoProduccion.query.count() == 0
        assert db.session.get(PackingList, ids['packing_list']).version == 1


def test_schema_guard_does_not_attempt_to_migrate(client, login, monkeypatch):
    monkeypatch.setattr('controllers.production_execution_controller.get_schema_capabilities',
                        lambda: SimpleNamespace(supports_v5_production_execution=False))
    login('editor')
    response = client.get('/api/v1/production/progress/1/execution')
    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'SCHEMA_REQUIRED'


def test_omitted_progress_is_not_an_execution_target(app, client, login, execution):
    from models.produccion import AvanceElementoProcesoV5

    progress_id, _ = execution
    with app.app_context():
        db.session.get(AvanceElementoProcesoV5, progress_id).aplica = False
        db.session.commit()
    login('editor')

    response = client.get(f'/api/v1/production/progress/{progress_id}/execution')

    assert response.status_code == 409
    assert response.get_json()['error'] == {
        'code': 'INVALID_EXECUTION',
        'message': 'El avance no pertenece al alcance de fabricación aplicable.',
    }


def test_history_protects_legacy_scope_and_cell_overwrite(app, client, login, execution, ids):
    from services.production_execution_service import ProductionExecutionService
    from services.scope_integrity import has_operational_history
    progress_id, people = execution
    with app.app_context():
        ProductionExecutionService.assign(progress_id, people[0], 'RESPONSABLE')
        db.session.commit()
        assert has_operational_history([ids['component']]) is True
    login('editor')
    response = client.post('/api/produccion/actualizar_celda', json={
        'id': ids['component'], 'campo': 'cantidad', 'valor': 2, 'expected_version': 1,
    })
    assert response.status_code == 409
    assert 'historial operativo' in response.get_json()['error']


def test_incident_api_keeps_trace_and_does_not_release_process(app, client, login, execution):
    progress_id, _ = execution
    login('editor')
    base = f'/api/v1/production/progress/{progress_id}/commands'
    reported = client.post(f'{base}/report-incident', json={
        'expected_version': 1, 'type': 'MATERIAL', 'severity': 'ALTA', 'description': 'Pieza observada',
    })
    assert reported.status_code == 200, reported.get_json()
    incident_id = reported.get_json()['data']['incidents'][0]['id']
    reviewed = client.post(f'{base}/review-incident', json={'expected_version': 2, 'incident_id': incident_id})
    assert reviewed.status_code == 200
    resolved = client.post(f'{base}/resolve-incident', json={
        'expected_version': 3, 'incident_id': incident_id, 'resolution': 'Material verificado',
    })
    assert resolved.status_code == 200
    data = resolved.get_json()['data']
    assert data['incidents'][0]['state'] == 'RESUELTA'
    assert data['state'] == 'LISTO'
    from models.produccion import BitacoraOT
    with app.app_context():
        assert BitacoraOT.query.filter_by(tipo='production_incident').count() == 3


def test_only_production_office_can_load_scope(app, client, login, ids):
    from models.usuario import Usuario, RolSistema
    from utils.production_schema import ensure_production_storage_schema
    with app.app_context():
        ensure_production_storage_schema()
        viewer = db.session.get(Usuario, ids['users']['viewer'])
        viewer.roles.append(RolSistema.query.filter_by(clave='almacen').one())
        # A pure system administrator does not acquire operational Production.
        administrator = db.session.get(Usuario, ids['users']['admin'])
        administrator.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        db.session.commit()
    login('viewer')
    assert client.post('/api/produccion/packing_lists', json={'ot_id': ids['ot'], 'nombre': 'NO'}).status_code == 403
    login('admin')
    result = client.post('/api/produccion/packing_lists', json={'ot_id': ids['ot'], 'nombre': 'Alcance administrado'})
    assert result.status_code == 403
    # Scope loading must not accidentally grant system admin fabrication access.
    assert client.get('/api/v1/production/orders').status_code == 403


def test_execution_history_is_paginated_without_exposing_retry_fingerprints(app, client, login, execution):
    from services.production_execution_service import ProductionExecutionService
    progress_id, _ = execution
    with app.app_context():
        for index in range(52):
            ProductionExecutionService.adjust_progress(progress_id, 1, 'Conteo', f'event-{index}', 'Supervisor')
        db.session.commit()
    login('viewer')
    base = f'/api/v1/production/progress/{progress_id}/execution'
    response = client.get(base).get_json()['data']
    assert len(response['events']) == 50
    older = client.get(f"{base}?before_event_id={response['next_event_cursor']}").get_json()['data']
    assert len(older['events']) == 2
    assert older['next_event_cursor'] is None
    assert '_command' not in str(response)


def test_session_end_adjustment_and_assignment_end_api(client, login, execution):
    progress_id, people = execution
    login('editor')
    base = f'/api/v1/production/progress/{progress_id}/commands'
    def send(command, version, **data):
        response = client.post(f'{base}/{command}', json={'expected_version': version, **data})
        assert response.status_code == 200, response.get_json()
        return response.get_json()['data']
    assigned = send('assign', 1, personnel_id=people[0], role='APOYO')
    assignment_id = assigned['assignments'][0]['id']
    started = send('start', 2, assignment_id=assignment_id, idempotency_key='start1')
    session_id = started['sessions'][0]['id']
    closed = send('close-session', 3, session_id=session_id, reason='Fin de turno')
    assert closed['sessions'][0]['state'] == 'CERRADA'
    adjusted = send('adjust', 4, quantity=2, reason='Conteo validado', idempotency_key='adjust1')
    assert adjusted['completed_quantity'] == 2
    restarted = send('start', 5, assignment_id=assignment_id, idempotency_key='start2')
    second_id = restarted['sessions'][0]['id']
    annulled = send('annul-session', 6, session_id=second_id, reason='Inicio registrado por error')
    assert any(s['id'] == second_id and s['state'] == 'ANULADA' for s in annulled['sessions'])
    ended = send('end-assignment', 7, assignment_id=assignment_id)
    assert ended['assignments'][0]['state'] == 'COMPLETADA'
    assert ended['completed_quantity'] == 2


@pytest.mark.parametrize('command', ['assign', 'end-assignment', 'start', 'pause', 'resume',
    'record', 'complete', 'adjust', 'close-session', 'annul-session', 'report-incident',
    'review-incident', 'resolve-incident'])
def test_read_only_role_cannot_invoke_any_execution_command(client, login, execution, command):
    login('viewer')
    progress_id, _ = execution
    assert client.post(f'/api/v1/production/progress/{progress_id}/commands/{command}', json={}).status_code == 403
