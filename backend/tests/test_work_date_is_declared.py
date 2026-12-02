"""Cuándo se hizo el trabajo, frente a cuándo se tecleó.

``_sync_normalized_process_progress`` estampaba ``date.today()`` en
``avance_elemento_proceso.fecha_inicio`` y ``fecha_fin``. Eso no es la fecha del
trabajo: es la fecha del servidor en el momento del registro. Como el registro
de planta es retrospectivo, quedaba desplazada de forma sistemática — y el
servidor corre en UTC, así que un avance registrado después de las 19:00 de
Lima se estampaba con la fecha del día siguiente.

Ahora quien registra puede declarar el día en que se hizo el trabajo, y esa es
la fecha que se guarda.
"""

from datetime import date, datetime, timedelta, timezone

import pytest

from db_config import db
from models.produccion import (
    AvanceElementoProceso, AvanceElementoProcesoV5, ComponenteOT, ProcesoProduccion,
)
from utils.production_schema import ensure_production_storage_schema
from utils.plant_time import plant_day


@pytest.fixture()
def matrix(app, client, login, ids):
    """La matriz V1, que es la que estampaba la fecha del servidor.

    El elemento de prueba nace sin filas de avance normalizado —las crea la
    importación de un Packing List—, y sin ellas la réplica V1 sale por la
    puerta de atrás sin escribir ninguna fecha: una prueba escrita sin esto
    pasaría sin ejercer nada.
    """
    with app.app_context():
        ensure_production_storage_schema()
        for order, process in enumerate(
            ProcesoProduccion.query.order_by(ProcesoProduccion.orden.asc()).all()
        ):
            db.session.add(AvanceElementoProceso(
                componente_id=ids['component'],
                proceso_id=process.id,
                orden=order,
                aplica=True,
            ))
        db.session.commit()
    login('editor')
    return client


def _progress(app, component_id, process_code):
    """Se lee por la clase V5: es la única que expone `origen_fecha`.

    Las columnas añadidas a la tabla después de declarar la clase base no
    quedan mapeadas en ella; la V5, declarada después, las tiene todas.
    """
    with app.app_context():
        process = ProcesoProduccion.query.filter_by(codigo=process_code).one()
        return AvanceElementoProcesoV5.query.filter_by(
            componente_id=component_id, proceso_id=process.id,
        ).one()


def _update(client, ids, *, field, value, version, **extra):
    return client.post('/api/produccion/actualizar_celda', json={
        'id': ids['component'], 'campo': field, 'valor': value,
        'expected_version': version, **extra,
    })


def test_a_declared_work_date_is_what_gets_stored(matrix, app, ids):
    """El caso real: se suelda el jueves y se registra el viernes."""
    worked_on = plant_day() - timedelta(days=1)

    response = _update(
        matrix, ids, field='hab_real', value=3, version=1,
        fecha_trabajo=worked_on.isoformat(),
    )

    assert response.status_code == 200, response.get_json()
    assert _progress(app, ids['component'], 'hab').fecha_inicio == worked_on


def test_completing_a_process_dates_the_end_on_the_declared_day(matrix, app, ids):
    worked_on = plant_day() - timedelta(days=3)
    with app.app_context():
        quantity = db.session.get(ComponenteOT, ids['component']).cantidad

    response = _update(
        matrix, ids, field='hab_real', value=quantity, version=1,
        fecha_trabajo=worked_on.isoformat(),
    )

    assert response.status_code == 200, response.get_json()
    progress = _progress(app, ids['component'], 'hab')
    assert progress.fecha_fin == worked_on
    assert progress.fecha_inicio == worked_on


def test_each_step_of_the_same_record_keeps_the_declared_day(matrix, app, ids):
    """Los pasos que se registran juntos pertenecen al mismo día declarado.

    Si tomaran la fecha del servidor, un armado declarado para el lunes
    quedaría fechado hoy. Desde 0c31e52 un paso posterior no puede superar al
    anterior —ya no se eleva solo—, así que primero se declara habilitado.
    """
    worked_on = plant_day() - timedelta(days=2)

    first = _update(
        matrix, ids, field='hab_real', value=5, version=1,
        fecha_trabajo=worked_on.isoformat(),
    )
    assert first.status_code == 200, first.get_data(as_text=True)
    second = _update(
        matrix, ids, field='arm_real', value=5, version=2,
        fecha_trabajo=worked_on.isoformat(),
    )
    assert second.status_code == 200, second.get_data(as_text=True)

    assert _progress(app, ids['component'], 'hab').fecha_inicio == worked_on
    assert _progress(app, ids['component'], 'arm').fecha_inicio == worked_on


def test_a_future_work_date_is_refused(matrix, ids):
    """El trabajo no se hizo mañana: es una errata, y contamina la duración."""
    tomorrow = plant_day() + timedelta(days=1)

    response = _update(
        matrix, ids, field='hab_real', value=1, version=1,
        fecha_trabajo=tomorrow.isoformat(),
    )

    assert response.status_code == 400
    assert 'futura' in response.get_json()['error']


def test_a_malformed_work_date_is_refused_with_the_expected_format(matrix, ids):
    response = _update(
        matrix, ids, field='hab_real', value=1, version=1,
        fecha_trabajo='11-09-2026',
    )

    assert response.status_code == 400
    assert 'AAAA-MM-DD' in response.get_json()['error']


@pytest.mark.parametrize(('instant', 'expected_day'), [
    (datetime(2026, 10, 4, 2, 30, tzinfo=timezone.utc), date(2026, 10, 3)),
    (datetime(2026, 10, 4, 5, 30, tzinfo=timezone.utc), date(2026, 10, 4)),
])
def test_without_a_declared_date_uses_the_plant_day(
    matrix, app, ids, monkeypatch, instant, expected_day,
):
    """Ningún cliente existente se rompe por no mandar el campo.

    La fecha asumida pertenece a la planta, incluso después de medianoche
    UTC. El reloj fijo evita depender de la zona del runner o de la hora.
    """
    class FixedDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return instant.astimezone(tz) if tz else instant.replace(tzinfo=None)

    # El reloj de la aplicación vive en utils.clock (TSM-DB-001).
    monkeypatch.setattr('utils.clock.datetime', FixedDatetime)
    response = _update(matrix, ids, field='hab_real', value=3, version=1)

    assert response.status_code == 200, response.get_json()
    assert _progress(app, ids['component'], 'hab').fecha_inicio == expected_day


# --- de dónde salió la fecha -------------------------------------------------

def test_a_declared_date_is_marked_as_declared(matrix, app, ids, migrated_schema):
    """Una fecha declarada y una asumida no valen lo mismo.

    Hasta ahora la fila no decía cuál era: el camino retrospectivo guardaba el
    día del operador y la matriz el del servidor, en las mismas dos columnas y
    sin ninguna marca que las distinguiera.
    """
    worked_on = plant_day() - timedelta(days=1)

    _update(
        matrix, ids, field='hab_real', value=3, version=1,
        fecha_trabajo=worked_on.isoformat(),
    )

    assert _progress(app, ids['component'], 'hab').origen_fecha == 'DECLARADA'


def test_a_date_nobody_declared_is_marked_as_assumed(matrix, app, ids, migrated_schema):
    _update(matrix, ids, field='hab_real', value=3, version=1)

    assert _progress(app, ids['component'], 'hab').origen_fecha == 'ASUMIDA'


def test_a_live_event_does_not_downgrade_a_declared_date(
    matrix, app, ids, migrated_schema,
):
    """Si alguien indicó el día, un evento posterior no lo vuelve derivado."""
    from db_config import db
    from services.production_execution_service import _stamp_started

    worked_on = plant_day() - timedelta(days=2)
    _update(
        matrix, ids, field='hab_real', value=1, version=1,
        fecha_trabajo=worked_on.isoformat(),
    )

    with app.app_context():
        row = _progress(app, ids['component'], 'hab')
        _stamp_started(row)
        db.session.commit()

    assert _progress(app, ids['component'], 'hab').origen_fecha == 'DECLARADA'
