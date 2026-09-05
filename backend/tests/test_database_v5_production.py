from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError

from db_config import db
from models.catalogo_ot import BloqueoOT
from models.produccion import (
    AsignacionPersonalProcesoV5,
    AvanceElementoProcesoV5,
    ComponenteOTV5,
    EventoProduccion,
    IncidenciaProduccion,
    PersonalProduccion,
    ProcesoProduccionV5,
    RutaProduccion,
    RutaVersion,
    RutaVersionProceso,
    SesionPersonalProceso,
)
from services.production_execution_service import (
    ProductionExecutionError,
    ProductionExecutionService,
    ProductionIncidentService,
)
from services.production_route_service import (
    ProductionRouteService,
    RouteVersionError,
)


def _route_fixture(app, component_id, physical_weights=(60, 40)):
    with app.app_context():
        route = RutaProduccion(
            codigo='V5-TEST', nombre='Ruta V5 de prueba', activo=True
        )
        processes = [
            ProcesoProduccionV5(
                codigo='v5a', nombre='Paso A', orden=20,
                peso_default=0, controla_cantidad=True, activo=True,
                cuenta_avance_fisico=True,
            ),
            ProcesoProduccionV5(
                codigo='v5b', nombre='Paso B', orden=21,
                peso_default=0, controla_cantidad=True, activo=True,
                cuenta_avance_fisico=True,
            ),
            ProcesoProduccionV5(
                codigo='v5x', nombre='Salida externa', orden=22,
                peso_default=0, controla_cantidad=False, activo=True,
                cuenta_avance_fisico=False,
            ),
        ]
        db.session.add_all([route, *processes])
        db.session.flush()
        version = ProductionRouteService.create_draft(route.id, 'test')
        ProductionRouteService.add_step(
            version.id, processes[0].id, 0, physical_weights[0]
        )
        ProductionRouteService.add_step(
            version.id, processes[1].id, 1, physical_weights[1]
        )
        ProductionRouteService.add_step(
            version.id, processes[2].id, 2, 0
        )
        component = db.session.get(ComponenteOTV5, component_id)
        component.ruta_version_id = version.id
        db.session.commit()
        return route.id, version.id, [process.id for process in processes]


def _progress_fixture(app, component_id, process_id, version_id):
    with app.app_context():
        step = RutaVersionProceso.query.filter_by(
            ruta_version_id=version_id, proceso_id=process_id
        ).one()
        progress = AvanceElementoProcesoV5(
            componente_id=component_id,
            proceso_id=process_id,
            orden=step.orden,
            aplica=True,
            cantidad_completada=0,
            ruta_version_proceso_id=step.id,
            estado='LISTO',
        )
        db.session.add(progress)
        db.session.commit()
        return progress.id


def test_route_draft_publish_and_new_version_preserve_history(app, ids):
    route_id, version_id, _ = _route_fixture(app, ids['component'])
    with app.app_context():
        published = ProductionRouteService.publish(
            version_id, ids['users']['admin']
        )
        db.session.commit()
        assert published.estado == 'PUBLICADA'
        assert published.es_actual is True
        assert published.fecha_publicacion is not None
        assert len(published.pasos) == 3

        with pytest.raises(RouteVersionError, match='inmutable'):
            ProductionRouteService.update_step(published.pasos[0].id, peso=50)

        next_version = ProductionRouteService.create_next_version(
            published.id, 'N+1'
        )
        assert next_version.numero_version == 2
        assert next_version.estado == 'BORRADOR'
        assert [step.peso for step in next_version.pasos] == [
            Decimal('60'), Decimal('40'), Decimal('0')
        ]
        assert db.session.get(RutaVersion, published.id).estado == 'PUBLICADA'
        assert db.session.get(RutaProduccion, route_id) is not None


def test_route_publication_requires_exact_physical_weight(app, ids):
    _, version_id, _ = _route_fixture(
        app, ids['component'], physical_weights=(60, 30)
    )
    with app.app_context():
        with pytest.raises(RouteVersionError, match='100%'):
            ProductionRouteService.publish(version_id)
        db.session.rollback()


def test_route_step_rejects_invalid_weight_and_duplicates(app, ids):
    with app.app_context():
        route = RutaProduccion(codigo='V5-DUP', nombre='Duplicados')
        process = ProcesoProduccionV5(
            codigo='v5dup', nombre='Duplicado', orden=31,
            peso_default=100, controla_cantidad=True, activo=True,
            cuenta_avance_fisico=True,
        )
        db.session.add_all([route, process])
        db.session.flush()
        version = ProductionRouteService.create_draft(route.id)
        with pytest.raises(RouteVersionError, match='entre 0 y 100'):
            ProductionRouteService.add_step(version.id, process.id, 0, -1)
        with pytest.raises(RouteVersionError, match='entre 0 y 100'):
            ProductionRouteService.add_step(version.id, process.id, 0, 101)
        ProductionRouteService.add_step(version.id, process.id, 0, 100)
        with pytest.raises(IntegrityError):
            ProductionRouteService.add_step(version.id, process.id, 1, 0)
        db.session.rollback()


def test_route_step_rejects_duplicate_order(app):
    with app.app_context():
        route = RutaProduccion(codigo='V5-ORDER', nombre='Orden único')
        processes = [
            ProcesoProduccionV5(
                codigo=f'v5order{index}', nombre=f'Orden {index}', orden=40 + index,
                peso_default=50, controla_cantidad=True, activo=True,
                cuenta_avance_fisico=True,
            )
            for index in range(2)
        ]
        db.session.add_all([route, *processes])
        db.session.flush()
        version = ProductionRouteService.create_draft(route.id)
        ProductionRouteService.add_step(version.id, processes[0].id, 0, 50)
        with pytest.raises(IntegrityError):
            ProductionRouteService.add_step(version.id, processes[1].id, 0, 50)
        db.session.rollback()


def test_only_one_current_route_version(app, ids):
    _, version_id, _ = _route_fixture(app, ids['component'])
    with app.app_context():
        first = ProductionRouteService.publish(version_id)
        second = ProductionRouteService.create_next_version(first.id)
        ProductionRouteService.publish(second.id)
        db.session.commit()
        assert RutaVersion.query.filter_by(es_actual=True).count() == 1
        assert db.session.get(RutaVersion, first.id).es_actual is False


def test_assignment_responsibility_is_not_work_session(app, ids):
    _, version_id, process_ids = _route_fixture(app, ids['component'])
    progress_id = _progress_fixture(
        app, ids['component'], process_ids[0], version_id
    )
    with app.app_context():
        people = [
            PersonalProduccion(
                nombre='Responsable Uno', nombre_clave='responsable uno', activo=True
            ),
            PersonalProduccion(
                nombre='Apoyo Dos', nombre_clave='apoyo dos', activo=True
            ),
        ]
        db.session.add_all(people)
        db.session.flush()
        responsible = ProductionExecutionService.assign(
            progress_id, people[0].id, 'RESPONSABLE', ids['users']['admin']
        )
        support = ProductionExecutionService.assign(
            progress_id, people[1].id, 'APOYO', ids['users']['admin']
        )
        db.session.commit()
        assert responsible.rol_trabajo == 'RESPONSABLE'
        assert support.rol_trabajo == 'APOYO'
        assert SesionPersonalProceso.query.count() == 0
        with pytest.raises(ProductionExecutionError, match='asignación activa'):
            ProductionExecutionService.assign(
                progress_id, people[0].id, 'APOYO'
            )


def test_assignment_can_be_completed_or_cancelled(app, ids):
    _, version_id, process_ids = _route_fixture(app, ids['component'])
    progress_id = _progress_fixture(
        app, ids['component'], process_ids[0], version_id
    )
    with app.app_context():
        people = [
            PersonalProduccion(
                nombre='Persona A', nombre_clave='persona a', activo=True
            ),
            PersonalProduccion(
                nombre='Persona B', nombre_clave='persona b', activo=True
            ),
        ]
        db.session.add_all(people)
        db.session.flush()
        first = ProductionExecutionService.assign(
            progress_id, people[0].id, 'RESPONSABLE'
        )
        second = ProductionExecutionService.assign(
            progress_id, people[1].id, 'APOYO'
        )
        ProductionExecutionService.finish_assignment(first.id)
        ProductionExecutionService.finish_assignment(second.id, cancel=True)
        db.session.commit()
        assert first.estado == 'COMPLETADA'
        assert second.estado == 'CANCELADA'
        assert first.vigente_hasta >= first.vigente_desde

        replacement = ProductionExecutionService.assign(
            progress_id, people[1].id, 'RESPONSABLE'
        )
        db.session.commit()
        assert replacement.id != second.id
        assert replacement.estado == 'ACTIVA'


def test_session_open_pause_resume_close_and_single_active(app, ids):
    _, version_id, process_ids = _route_fixture(app, ids['component'])
    progress_id = _progress_fixture(
        app, ids['component'], process_ids[0], version_id
    )
    with app.app_context():
        person = PersonalProduccion(
            nombre='Persona Sesión', nombre_clave='persona sesion', activo=True
        )
        db.session.add(person)
        db.session.flush()
        assignment = ProductionExecutionService.assign(
            progress_id, person.id, 'RESPONSABLE'
        )
        session = ProductionExecutionService.open_session(
            assignment.id, 'session:start', 'Supervisor', shift='A'
        )
        with pytest.raises(ProductionExecutionError, match='sesión activa'):
            ProductionExecutionService.open_session(
                assignment.id, 'session:start:other', 'Supervisor'
            )
        ProductionExecutionService.pause_session(
            session.id, 'session:pause', 'Supervisor'
        )
        assert session.estado == 'PAUSADA'
        ProductionExecutionService.resume_session(
            session.id, 'session:resume', 'Supervisor'
        )
        assert session.estado == 'ABIERTA'
        ProductionExecutionService.close_session(session.id)
        db.session.commit()
        assert session.estado == 'CERRADA'
        assert session.fin >= session.inicio


def test_session_annul_requires_reason_and_closed_cannot_reopen(app, ids):
    _, version_id, process_ids = _route_fixture(app, ids['component'])
    progress_id = _progress_fixture(
        app, ids['component'], process_ids[0], version_id
    )
    with app.app_context():
        person = PersonalProduccion(
            nombre='Persona Anulación', nombre_clave='persona anulacion', activo=True
        )
        db.session.add(person)
        db.session.flush()
        assignment = ProductionExecutionService.assign(
            progress_id, person.id, 'RESPONSABLE'
        )
        session = ProductionExecutionService.open_session(
            assignment.id, 'annul:start', 'Supervisor'
        )
        with pytest.raises(ProductionExecutionError, match='motivo'):
            ProductionExecutionService.annul_session(session.id, '')
        ProductionExecutionService.annul_session(session.id, 'Registro erróneo')
        db.session.commit()
        assert session.estado == 'ANULADA'
        with pytest.raises(ProductionExecutionError, match='terminal'):
            ProductionExecutionService.close_session(session.id)


def test_progress_event_is_idempotent_and_completion_is_atomic(app, ids):
    _, version_id, process_ids = _route_fixture(app, ids['component'])
    progress_id = _progress_fixture(
        app, ids['component'], process_ids[0], version_id
    )
    with app.app_context():
        first = ProductionExecutionService.record_progress(
            progress_id, 5, 'progress:one', 'Operador'
        )
        same = ProductionExecutionService.record_progress(
            progress_id, 5, 'progress:one', 'Operador'
        )
        assert same.id == first.id
        assert db.session.get(
            AvanceElementoProcesoV5, progress_id
        ).cantidad_completada == 5
        ProductionExecutionService.record_progress(
            progress_id, 5, 'progress:two', 'Operador'
        )
        completed = ProductionExecutionService.complete_process(
            progress_id, 'progress:complete', 'Operador'
        )
        db.session.commit()
        assert completed.tipo_evento == 'PROCESS_COMPLETED'
        assert db.session.get(
            AvanceElementoProcesoV5, progress_id
        ).estado == 'COMPLETADO'


def test_normal_progress_cannot_exceed_required_quantity(app, ids):
    _, version_id, process_ids = _route_fixture(app, ids['component'])
    progress_id = _progress_fixture(
        app, ids['component'], process_ids[0], version_id
    )
    with app.app_context():
        with pytest.raises(ProductionExecutionError, match='supera'):
            ProductionExecutionService.record_progress(
                progress_id, 11, 'too-much', 'Operador'
            )
        db.session.rollback()


def test_supervisor_adjustment_requires_reason_and_before_after(app, ids):
    _, version_id, process_ids = _route_fixture(app, ids['component'])
    progress_id = _progress_fixture(
        app, ids['component'], process_ids[0], version_id
    )
    with app.app_context():
        with pytest.raises(ProductionExecutionError, match='motivo'):
            ProductionExecutionService.adjust_progress(
                progress_id, 3, '', 'adjust:none', 'Supervisor'
            )
        event = ProductionExecutionService.adjust_progress(
            progress_id, 3, 'Conteo verificado', 'adjust:ok', 'Supervisor'
        )
        db.session.commit()
        assert event.payload_json['before'] == 0.0
        assert event.payload_json['after'] == 3.0
        assert event.payload_json['_command']['name'] == 'adjust_progress'
        assert event.actor_nombre == 'Supervisor'


def test_event_failure_rolls_back_progress_change(app, ids, monkeypatch):
    _, version_id, process_ids = _route_fixture(app, ids['component'])
    progress_id = _progress_fixture(
        app, ids['component'], process_ids[0], version_id
    )
    with app.app_context():
        def fail_event(*_args, **_kwargs):
            raise RuntimeError('event write failed')

        monkeypatch.setattr(
            ProductionExecutionService, '_create_event', fail_event
        )
        with pytest.raises(RuntimeError, match='event write failed'):
            ProductionExecutionService.record_progress(
                progress_id, 2, 'rollback:key', 'Operador'
            )
        db.session.rollback()
        assert db.session.get(
            AvanceElementoProcesoV5, progress_id
        ).cantidad_completada == 0


def test_production_events_are_append_only(app, ids):
    _, version_id, process_ids = _route_fixture(app, ids['component'])
    progress_id = _progress_fixture(
        app, ids['component'], process_ids[0], version_id
    )
    with app.app_context():
        event = ProductionExecutionService.adjust_progress(
            progress_id, 1, 'Ajuste', 'append-only', 'Supervisor'
        )
        db.session.commit()
        event.motivo = 'Cambio no permitido'
        with pytest.raises(ValueError, match='append-only'):
            db.session.commit()
        db.session.rollback()
        assert db.session.get(EventoProduccion, event.id).motivo == 'Ajuste'


def test_incident_lifecycle_does_not_create_ot_block(app, ids):
    with app.app_context():
        incident = ProductionIncidentService.create(
            ids['ot'], 'CALIDAD', 'ALTA', 'Requiere revisión', 'Operador'
        )
        assert BloqueoOT.query.filter_by(ot_id=ids['ot']).count() == 0
        ProductionIncidentService.review(incident.id)
        ProductionIncidentService.resolve(
            incident.id, 'Revisión aprobada', 'Supervisor'
        )
        db.session.commit()
        assert db.session.get(IncidenciaProduccion, incident.id).estado == 'RESUELTA'


def test_incident_can_be_cancelled_with_resolution(app, ids):
    with app.app_context():
        incident = ProductionIncidentService.create(
            ids['ot'], 'MATERIAL', 'BAJA', 'Posible faltante', 'Operador'
        )
        ProductionIncidentService.resolve(
            incident.id, 'Reporte duplicado', 'Supervisor', cancel=True
        )
        db.session.commit()
        assert incident.estado == 'CANCELADA'
        assert incident.fecha_resolucion is not None
