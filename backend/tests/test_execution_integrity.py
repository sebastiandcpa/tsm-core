import pytest

from db_config import db
from models.produccion import (
    AvanceElementoProcesoV5,
    EventoProduccion,
    ProcesoProduccionV5,
    SesionPersonalProceso,
)
from services.production_execution_service import ProductionExecutionError, ProductionExecutionService as Execution
from test_production_retrospective_execution import _retrospective_fixture


def test_pause_resume_retries_do_not_duplicate_events(app, ids):
    progress_id, people = _retrospective_fixture(app, ids)
    with app.app_context():
        assignment = Execution.assign(progress_id, people[0], 'RESPONSABLE')
        session = Execution.open_session(assignment.id, 'start', 'Supervisor')
        Execution.pause_session(session.id, 'pause', 'Supervisor')
        assert Execution.pause_session(session.id, 'pause', 'Supervisor').id == session.id
        Execution.resume_session(session.id, 'resume', 'Supervisor')
        assert Execution.resume_session(session.id, 'resume', 'Supervisor').id == session.id
        assert EventoProduccion.query.count() == 3


def test_retry_key_is_bound_to_payload_actor_and_command(app, ids):
    progress_id, _ = _retrospective_fixture(app, ids)
    with app.app_context():
        Execution.record_progress(progress_id, 1, 'same', 'Supervisor')
        db.session.commit()
        for delta, actor in [(2, 'Supervisor'), (1, 'Another')]:
            with pytest.raises(ProductionExecutionError, match='otra solicitud'):
                Execution.record_progress(progress_id, delta, 'same', actor)
            db.session.rollback()
        with pytest.raises(ProductionExecutionError, match='otra solicitud'):
            Execution.adjust_progress(progress_id, 1, 'conteo', 'same', 'Supervisor')
        assert EventoProduccion.query.count() == 1


def test_cross_component_session_cannot_record_or_complete(app, ids):
    first, people = _retrospective_fixture(app, ids)
    second, _ = _retrospective_fixture(app, ids)
    with app.app_context():
        assignment = Execution.assign(first, people[0], 'RESPONSABLE')
        session = Execution.open_session(assignment.id, 'start', 'Supervisor')
        session_id = session.id
        Execution.record_progress(second, 4, 'quantity', 'Supervisor')
        db.session.commit()
        for method, args in [(Execution.record_progress, (second, 1, 'bad-record', 'Supervisor')),
                             (Execution.complete_process, (second, 'bad-complete', 'Supervisor'))]:
            with pytest.raises(ProductionExecutionError, match='no pertenece'):
                method(*args, session_id=session_id)
            db.session.rollback()
        assert db.session.get(SesionPersonalProceso, session_id).estado == 'ABIERTA'


def test_physical_progress_is_monotone_across_consecutive_processes(app, ids):
    first_id, _ = _retrospective_fixture(app, ids)
    with app.app_context():
        first = db.session.get(AvanceElementoProcesoV5, first_id)
        process = ProcesoProduccionV5(
            codigo='next-step',
            nombre='Proceso posterior',
            orden=91,
            peso_default=50,
            controla_cantidad=True,
            activo=True,
            cuenta_avance_fisico=True,
        )
        db.session.add(process)
        db.session.flush()
        later = AvanceElementoProcesoV5(
            componente_id=first.componente_id,
            proceso_id=process.id,
            orden=process.orden,
            aplica=True,
            cantidad_completada=0,
            estado='LISTO',
        )
        db.session.add(later)
        db.session.flush()
        later_id = later.id
        db.session.commit()

        with pytest.raises(ProductionExecutionError, match='proceso anterior'):
            Execution.record_progress(later_id, 1, 'later-too-far', 'Supervisor')
        db.session.rollback()

        Execution.record_progress(first_id, 2, 'first-two', 'Supervisor')
        Execution.record_progress(later_id, 1, 'later-one', 'Supervisor')
        with pytest.raises(ProductionExecutionError, match='proceso posterior'):
            Execution.adjust_progress(first_id, 0, 'Conteo corregido', 'first-zero', 'Supervisor')


@pytest.mark.parametrize('quantity', ['NaN', 'Infinity', '-Infinity', True, '1.5'])
def test_invalid_quantities_are_domain_errors(app, ids, quantity):
    progress_id, _ = _retrospective_fixture(app, ids)
    with app.app_context():
        with pytest.raises(ProductionExecutionError):
            Execution.record_progress(progress_id, quantity, 'invalid', 'Supervisor')
        db.session.rollback()
        assert EventoProduccion.query.count() == 0


def test_pausing_one_worker_does_not_pause_other_worker(app, ids):
    progress_id, people = _retrospective_fixture(app, ids)
    with app.app_context():
        first = Execution.assign(progress_id, people[0], 'RESPONSABLE')
        second = Execution.assign(progress_id, people[1], 'APOYO')
        first_session = Execution.open_session(first.id, 'start1', 'Supervisor')
        Execution.open_session(second.id, 'start2', 'Supervisor')
        Execution.pause_session(first_session.id, 'pause1', 'Supervisor')
        assert db.session.get(AvanceElementoProcesoV5, progress_id).estado == 'EN_EJECUCION'
        with pytest.raises(ProductionExecutionError, match='Cierra la sesión'):
            Execution.finish_assignment(first.id)
