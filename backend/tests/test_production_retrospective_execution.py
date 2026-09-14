from datetime import date, datetime, timedelta
from types import SimpleNamespace

import pytest

from db_config import db
from models.produccion import (
    AsignacionPersonalProcesoV5,
    AvanceElementoProcesoV5,
    ComponenteOT,
    EventoProduccion,
    PackingList,
    PersonalProduccion,
    ProcesoProduccionV5,
    SesionPersonalProceso,
)
from services.production_execution_service import (
    ProductionExecutionError,
    ProductionExecutionService,
)


def _retrospective_fixture(app, ids, *, quantity=4):
    with app.app_context():
        component = db.session.get(ComponenteOT, ids['component'])
        process_number = ProcesoProduccionV5.query.count() + 1
        if component.avances_proceso:
            component = ComponenteOT(
                pl_id=component.pl_id,
                marca=f'TEST-{process_number:03d}',
                cantidad=quantity,
                descripcion='Componente aislado para ejecución retrospectiva',
                longitud='1000',
                tipo='fabricacion',
                estado_suministro='No requerido',
            )
            db.session.add(component)
            db.session.flush()
        else:
            component.cantidad = quantity
        process = ProcesoProduccionV5(
            codigo=f'retro{process_number}',
            nombre='Proceso retrospectivo',
            orden=90,
            peso_default=100,
            controla_cantidad=True,
            activo=True,
            cuenta_avance_fisico=True,
        )
        db.session.add(process)
        db.session.flush()
        progress = AvanceElementoProcesoV5(
            componente_id=component.id,
            proceso_id=process.id,
            orden=process.orden,
            aplica=True,
            cantidad_completada=0,
            estado='LISTO',
        )
        people = [
            PersonalProduccion(
                nombre=f'{name} {process_number}',
                nombre_clave=f'{key} {process_number}',
                activo=True,
            )
            for name, key in (
                ('Miguel Muñoz', 'miguel munoz'),
                ('Juan Pérez', 'juan perez'),
                ('Carlos Torres', 'carlos torres'),
                ('Pedro López', 'pedro lopez'),
            )
        ]
        db.session.add_all([progress, *people])
        db.session.commit()
        return progress.id, [person.id for person in people]


def test_retrospective_team_uses_one_progress_and_no_sessions(app, ids):
    progress_id, people = _retrospective_fixture(app, ids)
    with app.app_context():
        event = ProductionExecutionService.capture_retrospective_execution(
            progress_id,
            4,
            date.today() - timedelta(days=10),
            date.today() - timedelta(days=7),
            people[0],
            people[1:3],
            'retro:team:one',
            'Supervisor',
            user_id=ids['users']['admin'],
            observation='Parte físico verificado',
        )
        db.session.commit()

        progress = db.session.get(AvanceElementoProcesoV5, progress_id)
        assignments = AsignacionPersonalProcesoV5.query.filter_by(
            avance_id=progress_id
        ).all()
        assert AvanceElementoProcesoV5.query.filter_by(
            componente_id=progress.componente_id,
            proceso_id=progress.proceso_id,
        ).count() == 1
        assert len(assignments) == 3
        assert sum(item.rol_trabajo == 'RESPONSABLE' for item in assignments) == 1
        assert sum(item.rol_trabajo == 'APOYO' for item in assignments) == 2
        assert progress.cantidad_completada == 4
        assert progress.estado == 'COMPLETADO'
        assert SesionPersonalProceso.query.count() == 0
        assert event.tipo_evento == 'PRODUCTION_ADJUSTED'
        assert event.fecha_hora.date() == datetime.fromisoformat(
            event.payload_json['registered_at']
        ).date()
        assert event.payload_json['entry_mode'] == 'RETROSPECTIVE_MANUAL'
        assert event.payload_json['retrospective_sessions_created'] == 0
        assert event.payload_json['real_start'] == (
            date.today() - timedelta(days=10)
        ).isoformat()
        assert event.payload_json['registered_at'] != event.payload_json['real_start']


def test_retrospective_dates_preserve_date_precision_and_validate_order(app, ids):
    progress_id, people = _retrospective_fixture(app, ids)
    same_day = date(2026, 8, 5)
    with app.app_context():
        ProductionExecutionService.capture_retrospective_execution(
            progress_id,
            4,
            same_day,
            same_day,
            people[0],
            [],
            'retro:date:same',
            'Supervisor',
        )
        db.session.commit()
        progress = db.session.get(AvanceElementoProcesoV5, progress_id)
        assert progress.fecha_inicio == same_day
        assert progress.fecha_fin == same_day
        assert isinstance(progress.fecha_inicio, date)
        assert not isinstance(progress.fecha_inicio, datetime)

    other_progress_id, other_people = _retrospective_fixture(
        app, ids, quantity=5
    )
    with app.app_context():
        with pytest.raises(ProductionExecutionError, match='no puede preceder'):
            ProductionExecutionService.capture_retrospective_execution(
                other_progress_id,
                5,
                date(2026, 8, 7),
                date(2026, 8, 5),
                other_people[0],
                [],
                'retro:date:invalid',
                'Supervisor',
            )
        db.session.rollback()


def test_retrospective_end_requires_coherent_completed_quantity(app, ids):
    progress_id, people = _retrospective_fixture(app, ids)
    with app.app_context():
        with pytest.raises(ProductionExecutionError, match='cantidad requerida'):
            ProductionExecutionService.capture_retrospective_execution(
                progress_id,
                3,
                date(2026, 8, 5),
                date(2026, 8, 7),
                people[0],
                [],
                'retro:partial:end',
                'Supervisor',
            )
        db.session.rollback()


def test_responsible_replacement_preserves_history_without_completing_process(app, ids):
    progress_id, people = _retrospective_fixture(app, ids)
    with app.app_context():
        ProductionExecutionService.capture_retrospective_execution(
            progress_id,
            2,
            date(2026, 8, 5),
            None,
            people[0],
            [people[1]],
            'retro:responsible:miguel',
            'Supervisor',
        )
        db.session.commit()
        first_responsible_id = AsignacionPersonalProcesoV5.query.filter_by(
            avance_id=progress_id,
            personal_id=people[0],
        ).one().id

        ProductionExecutionService.capture_retrospective_execution(
            progress_id,
            2,
            date(2026, 8, 5),
            None,
            people[3],
            [people[1]],
            'retro:responsible:pedro',
            'Supervisor',
        )
        db.session.commit()

        old = db.session.get(AsignacionPersonalProcesoV5, first_responsible_id)
        current = AsignacionPersonalProcesoV5.query.filter(
            AsignacionPersonalProcesoV5.avance_id == progress_id,
            AsignacionPersonalProcesoV5.estado.in_({'PENDIENTE', 'ACTIVA'}),
        ).all()
        progress = db.session.get(AvanceElementoProcesoV5, progress_id)
        assert old.estado == 'CANCELADA'
        assert old.vigente_hasta is not None
        assert any(
            item.personal_id == people[3]
            and item.rol_trabajo == 'RESPONSABLE'
            for item in current
        )
        assert any(
            item.personal_id == people[1]
            and item.rol_trabajo == 'APOYO'
            for item in current
        )
        assert progress.estado == 'EN_EJECUCION'
        assert progress.cantidad_completada == 2
        assert SesionPersonalProceso.query.count() == 0


def test_assignment_rejects_second_responsible_and_dual_role(app, ids):
    progress_id, people = _retrospective_fixture(app, ids)
    with app.app_context():
        ProductionExecutionService.assign(
            progress_id, people[0], 'RESPONSABLE'
        )
        with pytest.raises(ProductionExecutionError, match='responsable operativo'):
            ProductionExecutionService.assign(
                progress_id, people[1], 'RESPONSABLE'
            )
        with pytest.raises(ProductionExecutionError, match='asignación activa'):
            ProductionExecutionService.assign(progress_id, people[0], 'APOYO')
        db.session.rollback()


def test_inactive_person_cannot_be_newly_assigned_but_history_remains(app, ids):
    progress_id, people = _retrospective_fixture(app, ids)
    with app.app_context():
        historical = ProductionExecutionService.assign(
            progress_id, people[0], 'RESPONSABLE'
        )
        db.session.commit()
        person = db.session.get(PersonalProduccion, people[0])
        person.activo = False
        db.session.commit()

        assert db.session.get(
            AsignacionPersonalProcesoV5, historical.id
        ).personal_id == person.id
        other = db.session.get(PersonalProduccion, people[1])
        other.activo = False
        db.session.flush()
        with pytest.raises(ProductionExecutionError, match='personal inactivo'):
            ProductionExecutionService.assign(progress_id, people[1], 'APOYO')
        db.session.rollback()


def test_retrospective_endpoint_returns_normalized_team_without_sessions(
    app, client, login, ids, monkeypatch
):
    progress_id, people = _retrospective_fixture(app, ids)
    monkeypatch.setattr(
        'controllers.produccion_controller.get_schema_capabilities',
        lambda: SimpleNamespace(supports_v5_production_execution=True),
    )
    login('admin')
    with app.app_context():
        component = db.session.get(ComponenteOT, ids['component'])
        version = db.session.get(PackingList, component.pl_id).version
    request_payload = {
        'expected_version': version,
        'completed_quantity': 4,
        'real_start': '2026-08-05',
        'real_end': '2026-08-07',
        'responsible_personnel_id': people[0],
        'support_personnel_ids': people[1:3],
        'observation': 'Parte diario consolidado',
        'idempotency_key': 'retro:endpoint:one',
    }
    response = client.put(
        f'/api/produccion/avances/{progress_id}/ejecucion-retrospectiva',
        json=request_payload,
    )
    assert response.status_code == 200
    payload = response.get_json()
    assert payload['entry_mode'] == 'RETROSPECTIVE_MANUAL'
    assert payload['retrospective_sessions_created'] == 0
    process = next(
        item for item in payload['execution']['processes']
        if item['progress_id'] == progress_id
    )
    assert process['completed_quantity'] == 4
    assert process['responsible']['personnel_id'] == people[0]
    assert len(process['support']) == 2
    first_version = payload['version']

    replay = client.put(
        f'/api/produccion/avances/{progress_id}/ejecucion-retrospectiva',
        json=request_payload,
    )
    assert replay.status_code == 200
    assert replay.get_json()['event_id'] == payload['event_id']
    assert replay.get_json()['version'] == first_version
    with app.app_context():
        assert SesionPersonalProceso.query.count() == 0
        assert EventoProduccion.query.filter_by(
            idempotency_key='retro:endpoint:one'
        ).count() == 1
