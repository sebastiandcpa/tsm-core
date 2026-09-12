"""Que «cuándo empezó realmente» tenga respuesta por los dos caminos.

``avance_elemento_proceso.fecha_inicio`` y ``fecha_fin`` sólo las escribía la
captura retrospectiva. Los comandos que usa la SPA en vivo —abrir sesión,
registrar avance, completar el paso— nunca las tocaban, así que un paso
ejecutado en el momento quedaba con las dos en NULL: la duración real y la
adherencia al plan eran incalculables para todo lo que no se hubiera capturado
después a mano.

Estas pruebas fijan que la fila de avance queda fechada venga por donde venga,
y que el día es el de la planta y no el del servidor.
"""

from datetime import date, datetime, timedelta

import pytest

from utils.plant_time import PLANT_UTC_OFFSET, plant_day


# --- el día de planta --------------------------------------------------------

def test_an_evening_shift_is_not_pushed_into_the_next_day():
    """El caso concreto: 20:00 en Lima del día 10 es UTC 01:00 del día 11.

    ``date.today()`` en el contenedor devolvía el 11. El turno tarde producía,
    sistemáticamente, fechas adelantadas un día.
    """
    instant_utc = datetime(2026, 9, 11, 1, 0)  # 20:00 del 10 en Lima

    assert plant_day(instant_utc) == date(2026, 9, 10)


def test_a_morning_instant_keeps_its_day():
    assert plant_day(datetime(2026, 9, 11, 14, 30)) == date(2026, 9, 11)


def test_the_offset_is_the_one_the_plant_works_in():
    assert PLANT_UTC_OFFSET == timedelta(hours=-5)


def test_an_aware_instant_is_accepted_too():
    from datetime import timezone

    aware = datetime(2026, 9, 11, 1, 0, tzinfo=timezone.utc)

    assert plant_day(aware) == date(2026, 9, 10)


# --- el camino en vivo -------------------------------------------------------

@pytest.fixture()
def live(app, ids):
    """Un paso con asignación activa, listo para ejecutarse en vivo."""
    from db_config import db
    # Las clases V5 comparten tabla con las V1 y son las únicas que exponen
    # `estado`, añadido a la tabla después de declarar la clase base.
    from models.produccion import (
        AsignacionPersonalProcesoV5, AvanceElementoProcesoV5, PersonalProduccion,
        ProcesoProduccion,
    )
    from utils.production_schema import ensure_production_storage_schema

    with app.app_context():
        ensure_production_storage_schema()
        process = ProcesoProduccion.query.filter_by(codigo='hab').one()
        progress = AvanceElementoProcesoV5(
            componente_id=ids['component'], proceso_id=process.id,
            orden=0, aplica=True, estado='PENDIENTE',
        )
        db.session.add(progress)
        person = PersonalProduccion(
            nombre='Operario de prueba', nombre_clave='operario-prueba', activo=True,
        )
        db.session.add(person)
        db.session.flush()
        assignment = AsignacionPersonalProcesoV5(
            avance_id=progress.id, personal_id=person.id,
            rol_trabajo='RESPONSABLE', estado='ACTIVA',
        )
        db.session.add(assignment)
        db.session.commit()
        return {'progress': progress.id, 'assignment': assignment.id}


def _progress(app, progress_id):
    from db_config import db
    from models.produccion import AvanceElementoProceso

    with app.app_context():
        return db.session.get(AvanceElementoProceso, progress_id)


def test_opening_a_session_dates_the_start_of_the_step(app, live):
    from db_config import db
    from services.production_execution_service import ProductionExecutionService

    with app.app_context():
        ProductionExecutionService.open_session(
            live['assignment'], 'clave-1', 'Operario de prueba',
        )
        db.session.commit()

    assert _progress(app, live['progress']).fecha_inicio == plant_day()


def test_recording_progress_without_a_session_still_dates_the_start(app, live):
    """Hay avance registrado sin sesión abierta; también es trabajo hecho."""
    from db_config import db
    from services.production_execution_service import ProductionExecutionService

    with app.app_context():
        ProductionExecutionService.record_progress(
            live['progress'], 1, 'clave-2', 'Operario de prueba',
        )
        db.session.commit()

    assert _progress(app, live['progress']).fecha_inicio == plant_day()


def test_completing_the_step_dates_its_end(app, live, ids):
    from db_config import db
    from models.produccion import ComponenteOT
    from services.production_execution_service import ProductionExecutionService

    with app.app_context():
        quantity = db.session.get(ComponenteOT, ids['component']).cantidad
        ProductionExecutionService.record_progress(
            live['progress'], quantity, 'clave-3', 'Operario de prueba',
        )
        ProductionExecutionService.complete_process(
            live['progress'], 'clave-4', 'Operario de prueba',
        )
        db.session.commit()

    progress = _progress(app, live['progress'])
    assert progress.fecha_fin == plant_day()
    assert progress.fecha_inicio == plant_day()


def test_a_declared_date_is_never_overwritten_by_a_live_event(app, live):
    """Si alguien declaró el día, el evento en vivo no lo corrige."""
    from db_config import db
    from models.produccion import AvanceElementoProceso
    from services.production_execution_service import ProductionExecutionService

    declared = date.today() - timedelta(days=4)
    with app.app_context():
        row = db.session.get(AvanceElementoProceso, live['progress'])
        row.fecha_inicio = declared
        db.session.commit()

        ProductionExecutionService.record_progress(
            live['progress'], 1, 'clave-5', 'Operario de prueba',
        )
        db.session.commit()

    assert _progress(app, live['progress']).fecha_inicio == declared
