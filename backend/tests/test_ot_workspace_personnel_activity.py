"""Resumen operativo del personal en el espacio de trabajo de la OT.

La pestaña Personal mostraba nombre, puesto, procesos y dos contadores, aunque
producción ya registra rol, asignaciones, sesiones y eventos. Aquí se fija qué
puede afirmar ese resumen —y, sobre todo, qué NO: la producción sólo se
atribuye a una persona cuando el evento que la registró está vinculado a una
sesión suya.
"""

from types import SimpleNamespace

import pytest

from db_config import db
from models.produccion import EventoProduccion, SesionPersonalProceso
from test_production_retrospective_execution import _retrospective_fixture


@pytest.fixture()
def execution_enabled(app, monkeypatch):
    """El esquema de pruebas se construye con create_all, sin revisión Alembic.

    Los controladores consultan las capacidades para no romper instalaciones
    antiguas; aquí se declara la ejecución V5 disponible, que es el caso que
    este resumen describe.
    """
    capabilities = SimpleNamespace(
        supports_v5_production_execution=True,
        supports_v6_production_labor=True,
    )
    for module in (
        'controllers.production_execution_controller',
        'controllers.gestion_ot_controller',
    ):
        monkeypatch.setattr(f'{module}.get_schema_capabilities', lambda: capabilities)
    return capabilities


def _personnel(client, ot_id):
    response = client.get(f'/api/v1/orders/{ot_id}/workspace')
    assert response.status_code == 200, response.get_data(as_text=True)
    tracking = response.get_json()['data']['tracking']
    return {person['name']: person for person in tracking['personnel']}


def _run(client, progress_id, name, version, **data):
    return client.post(
        f'/api/v1/production/progress/{progress_id}/commands/{name}',
        json={'expected_version': version, **data},
    )


def test_personnel_summary_exposes_role_state_and_current_session(
    app, client, login, ids, execution_enabled,
):
    progress_id, people = _retrospective_fixture(app, ids)
    session = login('editor')

    responsible = _run(client, progress_id, 'assign', 1,
                       personnel_id=people[0], role='RESPONSABLE')
    assert responsible.status_code == 200, responsible.get_json()
    support = _run(client, progress_id, 'assign', 2,
                   personnel_id=people[1], role='APOYO')
    assert support.status_code == 200, support.get_json()
    assignments = {
        item['personnel_id']: item
        for item in support.get_json()['data']['assignments']
    }
    started = _run(client, progress_id, 'start', 3,
                   assignment_id=assignments[people[1]]['id'],
                   idempotency_key='start-apoyo')
    assert started.status_code == 200, started.get_json()

    directory = _personnel(session, ids['ot'])
    names = {person_id: name for name, person in directory.items() for person_id in [person['id']]}
    working = directory[names[people[1]]]
    assigned = directory[names[people[0]]]

    # Quien tiene sesión abierta aparece en ejecución, con la hora real y el
    # elemento y proceso en los que está.
    assert working['operational_state'] == 'EN_EJECUCION'
    assert working['roles'] == ['APOYO']
    assert working['current_session']['state'] == 'ABIERTA'
    assert working['current_session']['started_at']
    assert working['current_session']['component_code']
    assert working['current_session']['process_name']
    assert working['session_count'] == 1

    # Quien sólo está asignado no aparece trabajando: la asignación no es
    # evidencia de trabajo.
    assert assigned['operational_state'] == 'ASIGNADO'
    assert assigned['roles'] == ['RESPONSABLE']
    assert assigned['current_session'] is None
    assert assigned['session_count'] == 0


def test_paused_session_is_reported_as_paused(app, client, login, ids, execution_enabled):
    progress_id, people = _retrospective_fixture(app, ids)
    session = login('editor')

    assigned = _run(client, progress_id, 'assign', 1,
                    personnel_id=people[0], role='RESPONSABLE')
    assignment_id = assigned.get_json()['data']['assignments'][0]['id']
    started = _run(client, progress_id, 'start', 2,
                   assignment_id=assignment_id, idempotency_key='start')
    session_id = started.get_json()['data']['sessions'][0]['id']
    assert _run(client, progress_id, 'pause', 3,
                session_id=session_id, idempotency_key='pause').status_code == 200

    person = next(iter([
        entry for entry in _personnel(session, ids['ot']).values()
        if entry['id'] == people[0]
    ]))
    assert person['operational_state'] == 'PAUSADO'
    assert person['current_session']['state'] == 'PAUSADA'


def test_only_units_recorded_in_a_session_are_attributed(
    app, client, login, ids, execution_enabled,
):
    """Dos personas asignadas y una registra: nadie recibe unidades ajenas."""
    progress_id, people = _retrospective_fixture(app, ids)
    session = login('editor')

    _run(client, progress_id, 'assign', 1, personnel_id=people[0], role='RESPONSABLE')
    support = _run(client, progress_id, 'assign', 2, personnel_id=people[1], role='APOYO')
    assignments = {
        item['personnel_id']: item
        for item in support.get_json()['data']['assignments']
    }
    started = _run(client, progress_id, 'start', 3,
                   assignment_id=assignments[people[0]]['id'], idempotency_key='start')
    session_id = started.get_json()['data']['sessions'][0]['id']
    recorded = _run(client, progress_id, 'record', 4,
                    session_id=session_id, quantity_delta=3, idempotency_key='record')
    assert recorded.status_code == 200, recorded.get_json()

    directory = {entry['id']: entry for entry in _personnel(session, ids['ot']).values()}
    # Las 3 unidades son de quien las registró en su sesión…
    assert directory[people[0]]['recorded_units'] == 3
    assert directory[people[0]]['recorded_units_attributable'] is True
    # …y la otra persona asignada NO recibe ninguna parte de ellas.
    assert directory[people[1]]['recorded_units'] == 0
    assert directory[people[1]]['recorded_units_attributable'] is False


def test_units_recorded_without_a_session_are_not_attributed_to_anyone(
    app, client, login, ids, execution_enabled,
):
    """Un evento sin sesión no se reparte entre los asignados."""
    progress_id, people = _retrospective_fixture(app, ids)
    session = login('editor')
    _run(client, progress_id, 'assign', 1, personnel_id=people[0], role='RESPONSABLE')

    with app.app_context():
        db.session.add(EventoProduccion(
            ot_id=ids['ot'],
            avance_id=progress_id,
            sesion_id=None,
            tipo_evento='PRODUCTION_PROGRESS_RECORDED',
            cantidad_delta=2,
            actor_nombre='Registro sin sesión',
            idempotency_key='sin-sesion',
        ))
        db.session.commit()

    person = next(
        entry for entry in _personnel(session, ids['ot']).values()
        if entry['id'] == people[0]
    )
    assert person['recorded_units'] == 0
    assert person['recorded_units_attributable'] is False


def test_personnel_summary_does_not_widen_access(app, client, login, ids, execution_enabled):
    """El resumen viaja dentro del espacio de trabajo y con su mismo permiso."""
    _retrospective_fixture(app, ids)
    # Sin sesión no hay espacio de trabajo, y por tanto tampoco resumen.
    assert client.get(f"/api/v1/orders/{ids['ot']}/workspace").status_code == 401
    # Un consultor con acceso al espacio lo sigue viendo, sin permisos nuevos.
    reader = login('viewer')
    response = reader.get(f"/api/v1/orders/{ids['ot']}/workspace")
    assert response.status_code == 200
    assert 'personnel' in response.get_json()['data']['tracking']


def test_summary_is_empty_but_valid_without_the_execution_schema(
    app, client, login, ids, monkeypatch,
):
    """Sin ejecución V5 el resumen no rompe el espacio de trabajo."""
    monkeypatch.setattr(
        'controllers.gestion_ot_controller.get_schema_capabilities',
        lambda: SimpleNamespace(
            supports_v5_production_execution=False,
            supports_v6_production_labor=False,
        ),
    )
    session = login('editor')
    response = session.get(f"/api/v1/orders/{ids['ot']}/workspace")
    assert response.status_code == 200
    for person in response.get_json()['data']['tracking']['personnel']:
        assert person['operational_state'] == 'SIN_REGISTRO'
        assert person['execution_data_available'] is False
        assert person['recorded_units'] == 0


def test_sessions_and_events_are_read_not_written(app, client, login, ids, execution_enabled):
    """Consultar el espacio de trabajo no crea sesiones ni eventos."""
    progress_id, people = _retrospective_fixture(app, ids)
    session = login('editor')
    _run(client, progress_id, 'assign', 1, personnel_id=people[0], role='RESPONSABLE')

    with app.app_context():
        before = (SesionPersonalProceso.query.count(), EventoProduccion.query.count())
    _personnel(session, ids['ot'])
    with app.app_context():
        assert (SesionPersonalProceso.query.count(), EventoProduccion.query.count()) == before
