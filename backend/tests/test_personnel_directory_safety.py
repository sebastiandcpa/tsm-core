"""Deleting and deactivating production personnel and positions.

The rule under test: operational history is never destroyed to make a catalog
tidy.  A person or position that appears in tareo, assignments or work sessions
can only be deactivated; one that nothing points at can be removed outright,
which is what makes an accidental entry correctable.
"""

from datetime import date
from decimal import Decimal

from db_config import db
from models.produccion import (
    AsignacionPersonalProceso, AvanceElementoProceso, PersonalProduccion,
    ProcesoProduccion, PuestoProduccion, RegistroTareoProduccion,
    SesionPersonalProceso,
)
from services.personnel_directory import (
    personnel_references, position_references,
)
from services.production_labor_service import ProductionLaborService


def _catalog(app, ids, *, with_history=False):
    """Seed one position, one person, and optionally real production history."""
    with app.app_context():
        position = PuestoProduccion(codigo='HABILITADOR', nombre='Habilitador')
        spare = PuestoProduccion(codigo='ARMADOR', nombre='Armador')
        process = ProcesoProduccion(
            codigo='safehab', nombre='Habilitado', orden=30,
            peso_default=Decimal('0'), controla_cantidad=True,
        )
        db.session.add_all([position, spare, process])
        db.session.flush()
        person = PersonalProduccion(
            nombre='Miguel Munoz', nombre_clave='miguel munoz',
            puesto_principal_id=position.id,
            jornal_actual=Decimal('80.00'), horas_base_jornal=Decimal('8.000'),
        )
        db.session.add(person)
        db.session.flush()
        context = {
            'person': person.id, 'position': position.id, 'spare': spare.id,
        }
        if with_history:
            progress = AvanceElementoProceso(
                componente_id=ids['component'], proceso_id=process.id,
                orden=0, aplica=True,
            )
            db.session.add(progress)
            db.session.flush()
            assignment = AsignacionPersonalProceso(
                avance_id=progress.id, personal_id=person.id,
            )
            db.session.add(assignment)
            db.session.flush()
            # Real tareo, created through the domain service, so its
            # monetary snapshot is the one production would have stored.
            db.session.flush()
            ProductionLaborService.create({
                'avance_id': progress.id,
                'personal_id': person.id,
                'puesto_ejecutado_id': position.id,
                'fecha_trabajo': '2026-09-10',
                'horas_trabajadas': '8',
            }, actor_id=ids['users']['admin'])
            context['assignment'] = assignment.id
        db.session.commit()
        return context


# --- personnel --------------------------------------------------------------

def test_person_without_history_can_be_deleted_permanently(app, client, ids, login):
    context = _catalog(app, ids)
    login('admin')

    listed = client.get('/api/v1/production/labor/personnel').get_json()['data']
    assert [row['can_delete'] for row in listed] == [True]
    assert listed[0]['references'] == {
        'assignments': 0, 'work_sessions': 0, 'tareo': 0,
    }

    removed = client.delete(
        f"/api/v1/production/labor/personnel/{context['person']}"
    )
    assert removed.status_code == 200
    assert removed.get_json()['data']['deleted'] is True
    with app.app_context():
        assert db.session.get(PersonalProduccion, context['person']) is None


def test_person_with_production_history_cannot_be_hard_deleted(app, client, ids, login):
    context = _catalog(app, ids, with_history=True)
    login('admin')

    refused = client.delete(
        f"/api/v1/production/labor/personnel/{context['person']}"
    )
    assert refused.status_code == 409
    error = refused.get_json()['error']
    assert error['code'] == 'PERSONNEL_HAS_HISTORY'
    assert error['references'] == {
        'assignments': 1, 'work_sessions': 0, 'tareo': 1,
    }
    # The refusal names the alternative instead of failing opaquely.
    assert 'desactív' in error['message'].lower()

    with app.app_context():
        # Nothing was cascade-deleted while refusing.
        assert db.session.get(PersonalProduccion, context['person']) is not None
        assert AsignacionPersonalProceso.query.count() == 1
        assert RegistroTareoProduccion.query.count() == 1


def test_a_work_session_alone_also_blocks_the_hard_delete(app, client, ids, login):
    """Sessions hang off the assignment, so they must be counted through it."""
    context = _catalog(app, ids, with_history=True)
    with app.app_context():
        RegistroTareoProduccion.query.delete()
        db.session.add(SesionPersonalProceso(
            asignacion_id=context['assignment'], estado='ABIERTA',
            inicio=date(2026, 9, 10),
        ))
        db.session.commit()
        references = personnel_references(context['person'])
    assert references == {'assignments': 1, 'work_sessions': 1, 'tareo': 0}

    login('admin')
    refused = client.delete(
        f"/api/v1/production/labor/personnel/{context['person']}"
    )
    assert refused.status_code == 409


def test_referenced_person_can_still_be_deactivated(app, client, ids, login):
    """Deactivation is the allowed action, and it keeps every reference."""
    context = _catalog(app, ids, with_history=True)
    login('admin')

    deactivated = client.patch(
        f"/api/v1/production/labor/personnel/{context['person']}",
        json={'activo': False},
    )
    assert deactivated.status_code == 200
    assert deactivated.get_json()['data']['activo'] is False
    assert deactivated.get_json()['data']['can_delete'] is False
    with app.app_context():
        assert AsignacionPersonalProceso.query.count() == 1
        assert RegistroTareoProduccion.query.count() == 1


def test_deleting_a_person_who_does_not_exist_is_a_404(app, client, ids, login):
    login('admin')
    assert client.delete('/api/v1/production/labor/personnel/999999').status_code == 404


# --- positions --------------------------------------------------------------

def test_unused_position_can_be_deleted(app, client, ids, login):
    context = _catalog(app, ids)
    login('admin')

    positions = {
        row['id']: row
        for row in client.get('/api/v1/production/labor/positions').get_json()['data']
    }
    assert positions[context['spare']]['can_delete'] is True
    assert positions[context['position']]['can_delete'] is False

    removed = client.delete(
        f"/api/v1/production/labor/positions/{context['spare']}"
    )
    assert removed.status_code == 200
    with app.app_context():
        assert db.session.get(PuestoProduccion, context['spare']) is None


def test_position_held_as_principal_cannot_be_deleted(app, client, ids, login):
    context = _catalog(app, ids)
    login('admin')

    refused = client.delete(
        f"/api/v1/production/labor/positions/{context['position']}"
    )
    assert refused.status_code == 409
    error = refused.get_json()['error']
    assert error['code'] == 'POSITION_IN_USE'
    assert error['references']['principal_of'] == 1
    with app.app_context():
        assert db.session.get(PuestoProduccion, context['position']) is not None


def test_position_held_as_secondary_cannot_be_deleted(app, client, ids, login):
    context = _catalog(app, ids)
    with app.app_context():
        person = db.session.get(PersonalProduccion, context['person'])
        person.puestos_secundarios = [db.session.get(PuestoProduccion, context['spare'])]
        db.session.commit()
        assert position_references(context['spare'])['secondary_of'] == 1

    login('admin')
    refused = client.delete(
        f"/api/v1/production/labor/positions/{context['spare']}"
    )
    assert refused.status_code == 409
    assert refused.get_json()['error']['references']['secondary_of'] == 1


def test_position_used_by_tareo_cannot_be_deleted_even_without_holders(app, client, ids, login):
    context = _catalog(app, ids, with_history=True)
    with app.app_context():
        # Nobody holds the position any more, but tareo still names it.
        person = db.session.get(PersonalProduccion, context['person'])
        person.puesto_principal_id = None
        db.session.commit()
        assert position_references(context['position']) == {
            'principal_of': 0, 'secondary_of': 0, 'tareo': 1,
        }

    login('admin')
    refused = client.delete(
        f"/api/v1/production/labor/positions/{context['position']}"
    )
    assert refused.status_code == 409
    assert refused.get_json()['error']['references']['tareo'] == 1


def test_position_can_be_renamed_and_deactivated(app, client, ids, login):
    """The accidental position must be correctable without deleting anything."""
    context = _catalog(app, ids)
    login('admin')

    renamed = client.patch(
        f"/api/v1/production/labor/positions/{context['position']}",
        json={'codigo': 'HAB-01', 'nombre': 'Habilitador de planta'},
    )
    assert renamed.status_code == 200
    assert renamed.get_json()['data']['nombre'] == 'Habilitador de planta'
    assert renamed.get_json()['data']['can_delete'] is False

    deactivated = client.patch(
        f"/api/v1/production/labor/positions/{context['position']}",
        json={'activo': False},
    )
    assert deactivated.status_code == 200
    assert deactivated.get_json()['data']['activo'] is False


# --- authorization ----------------------------------------------------------

def test_deleting_requires_the_personnel_management_capability(app, client, ids, login):
    context = _catalog(app, ids)
    login('editor')

    assert client.delete(
        f"/api/v1/production/labor/personnel/{context['person']}"
    ).status_code == 403
    assert client.delete(
        f"/api/v1/production/labor/positions/{context['spare']}"
    ).status_code == 403
    with app.app_context():
        assert db.session.get(PersonalProduccion, context['person']) is not None
        assert db.session.get(PuestoProduccion, context['spare']) is not None


def test_personnel_list_counts_references_without_a_query_per_person(app, client, ids, login):
    """The deletability data must not reintroduce an N+1 on the list screen."""
    from sqlalchemy import event

    _catalog(app, ids, with_history=True)
    with app.app_context():
        for index in range(12):
            db.session.add(PersonalProduccion(
                nombre=f'Operario {index}', nombre_clave=f'operario {index}',
            ))
        db.session.commit()

    login('admin')
    statements = []
    with app.app_context():
        engine = db.engine

    @event.listens_for(engine, 'before_cursor_execute')
    def _record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    try:
        response = client.get('/api/v1/production/labor/personnel')
    finally:
        event.remove(engine, 'before_cursor_execute', _record)

    assert response.status_code == 200
    assert len(response.get_json()['data']) == 13
    # 13 people: a per-person reference count would be well over 20 statements.
    assert len(statements) <= 12, statements
