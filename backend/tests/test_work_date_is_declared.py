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

from datetime import date, timedelta

import pytest

from db_config import db
from models.produccion import AvanceElementoProceso, ComponenteOT, ProcesoProduccion
from utils.production_schema import ensure_production_storage_schema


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
    with app.app_context():
        process = ProcesoProduccion.query.filter_by(codigo=process_code).one()
        return AvanceElementoProceso.query.filter_by(
            componente_id=component_id, proceso_id=process.id,
        ).one()


def _update(client, ids, *, field, value, version, **extra):
    return client.post('/api/produccion/actualizar_celda', json={
        'id': ids['component'], 'campo': field, 'valor': value,
        'expected_version': version, **extra,
    })


def test_a_declared_work_date_is_what_gets_stored(matrix, app, ids):
    """El caso real: se suelda el jueves y se registra el viernes."""
    worked_on = date.today() - timedelta(days=1)

    response = _update(
        matrix, ids, field='hab_real', value=3, version=1,
        fecha_trabajo=worked_on.isoformat(),
    )

    assert response.status_code == 200, response.get_json()
    assert _progress(app, ids['component'], 'hab').fecha_inicio == worked_on


def test_completing_a_process_dates_the_end_on_the_declared_day(matrix, app, ids):
    worked_on = date.today() - timedelta(days=3)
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


def test_the_continuity_rule_carries_the_same_day(matrix, app, ids):
    """Los pasos anteriores que la regla eleva pertenecen al mismo registro.

    Si tomaran la fecha del servidor, un habilitado declarado para el lunes
    quedaría fechado hoy sólo por haberse elevado desde armado.
    """
    worked_on = date.today() - timedelta(days=2)

    assert _update(
        matrix, ids, field='hab_real', value=2, version=1,
        fecha_trabajo=worked_on.isoformat(),
    ).status_code == 200
    assert _update(
        matrix, ids, field='arm_real', value=5, version=2,
        fecha_trabajo=worked_on.isoformat(),
    ).status_code == 200

    # Armado en 5 eleva habilitado de 2 a 5; esa escritura no debe refechar.
    assert _progress(app, ids['component'], 'hab').fecha_inicio == worked_on


def test_a_future_work_date_is_refused(matrix, ids):
    """El trabajo no se hizo mañana: es una errata, y contamina la duración."""
    tomorrow = date.today() + timedelta(days=1)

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


def test_without_a_declared_date_the_previous_behaviour_is_kept(matrix, app, ids):
    """Ningún cliente existente se rompe por no mandar el campo.

    Lo que queda es un dato asumido, no declarado. Distinguir una cosa de la
    otra necesita la columna ``origen_fecha``, que llega con su migración.
    """
    response = _update(matrix, ids, field='hab_real', value=3, version=1)

    assert response.status_code == 200, response.get_json()
    assert _progress(app, ids['component'], 'hab').fecha_inicio == date.today()
