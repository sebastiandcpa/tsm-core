"""Cuándo terminó la producción y cuándo se cerró la OT.

``ot_ciclo_vida`` sabía en qué estado terminó una OT pero no desde cuándo, así
que «la producción terminó cuatro días tarde» no era una consulta: había que
leer la bitácora a ojo. Y el cierre no dejaba fecha en ninguna parte, de modo
que el tramo entre terminar de fabricar y cerrar —el que ocupan Calidad,
Almacén y Despacho— no era medible en absoluto.

Lo que estas pruebas fijan es que las escribe la transición y nadie más, que se
sellan una sola vez, y que se publican en día de planta: un cierre a las 20:00
de Lima es el día siguiente en UTC, y publicar el instante crudo adelantaría un
día todos los finales del turno tarde.
"""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import text

from db_config import db
from models.catalogo_ot import CatalogoOTV5, EventoAuditoria
from models.produccion import BitacoraOT
from services.production_lifecycle import closure_dates
from test_production_lifecycle import command, fill, lifecycle  # noqa: F401
from utils.schema_capabilities import reset_schema_capabilities


@pytest.fixture()
def migrated(app, lifecycle):  # noqa: F811
    """El fixture de ciclo de vida sella la 0025; aquí hace falta la cabeza.

    Sin esto ``supports_ot_fechas_de_cierre`` es falso y las pruebas
    ejercerían la rama degradada creyendo que ejercen la real.
    """
    from conftest import ALEMBIC_HEAD

    with app.app_context():
        db.session.execute(text('DELETE FROM alembic_version'))
        db.session.execute(
            text('INSERT INTO alembic_version (version_num) VALUES (:r)'),
            {'r': ALEMBIC_HEAD},
        )
        db.session.commit()
        reset_schema_capabilities()
    yield ALEMBIC_HEAD
    with app.app_context():
        db.session.execute(text('DROP TABLE IF EXISTS alembic_version'))
        db.session.commit()
        reset_schema_capabilities()


def _row(app, order_id):
    with app.app_context():
        return db.session.get(CatalogoOTV5, order_id)


# --- las escribe la transición -----------------------------------------------

def test_completing_production_records_when(
    app, client, login, ids, lifecycle, migrated,  # noqa: F811
):
    fill(app, lifecycle)
    login('editor')

    assert command(client, ids, 'complete-production').status_code == 200

    row = _row(app, ids['ot'])
    assert row.fecha_produccion_terminada is not None
    # Cerrar es otro final, y todavía no ocurrió.
    assert row.fecha_cierre is None


def test_closing_records_its_own_date(
    app, client, login, ids, lifecycle, migrated,  # noqa: F811
):
    """Los dos finales son dos fechas: entre ellos pasan Calidad y Despacho."""
    fill(app, lifecycle)
    login('editor')
    command(client, ids, 'complete-production')

    assert command(client, ids, 'close', 2).status_code == 200

    row = _row(app, ids['ot'])
    assert row.fecha_cierre is not None
    assert row.fecha_produccion_terminada is not None


def test_an_order_that_never_finished_has_neither(
    app, client, login, ids, lifecycle, migrated,  # noqa: F811
):
    row = _row(app, ids['ot'])
    if row is not None:
        assert row.fecha_produccion_terminada is None
        assert row.fecha_cierre is None
    with app.app_context():
        assert closure_dates(ids['ot']) == {
            'production_completed_on': None, 'closed_on': None,
        }


def test_a_refused_completion_records_no_date(
    app, client, login, ids, lifecycle, migrated,  # noqa: F811
):
    """Sin el 100% no hay transición, y por tanto tampoco fecha."""
    login('editor')

    assert command(client, ids, 'complete-production').status_code == 409

    with app.app_context():
        assert closure_dates(ids['ot'])['production_completed_on'] is None


# --- se sellan una sola vez --------------------------------------------------

def test_repeating_the_command_does_not_move_the_date(
    app, client, login, ids, lifecycle, migrated,  # noqa: F811
):
    """La transición es idempotente; la fecha del final también.

    Si repetir la orden reescribiera la marca, bastaría un doble clic para que
    una OT terminada el martes constara como terminada el jueves.
    """
    fill(app, lifecycle)
    login('editor')
    command(client, ids, 'complete-production')
    first = _row(app, ids['ot']).fecha_produccion_terminada

    assert command(client, ids, 'complete-production').get_json()['data']['replayed']

    assert _row(app, ids['ot']).fecha_produccion_terminada == first


def test_closing_never_touches_when_production_ended(
    app, client, login, ids, lifecycle, migrated,  # noqa: F811
):
    fill(app, lifecycle)
    login('editor')
    command(client, ids, 'complete-production')
    finished = _row(app, ids['ot']).fecha_produccion_terminada

    command(client, ids, 'close', 2)

    assert _row(app, ids['ot']).fecha_produccion_terminada == finished


# --- lo que se publica -------------------------------------------------------

def test_the_lifecycle_resource_publishes_both_dates(
    app, client, login, ids, lifecycle, migrated,  # noqa: F811
):
    """Sin esto la fecha existiría en la base y en ninguna pantalla."""
    fill(app, lifecycle)
    login('editor')
    command(client, ids, 'complete-production')

    data = client.get(f"/api/v1/orders/{ids['ot']}/lifecycle").get_json()['data']

    from utils.plant_time import plant_day

    assert data['production_completed_on'] == plant_day().isoformat()
    assert data['closed_on'] is None


def test_the_published_day_is_the_plant_day_and_not_utc(
    app, client, login, ids, lifecycle, migrated,  # noqa: F811
):
    """El caso que rompía todo lo demás: el turno tarde.

    Las 20:00 de Lima son la 01:00 UTC del día siguiente. Publicar el instante
    crudo contaría como terminada al día siguiente toda OT cerrada por la
    tarde, que es cuando se cierran casi todas.
    """
    fill(app, lifecycle)
    login('editor')
    command(client, ids, 'complete-production')

    with app.app_context():
        row = db.session.get(CatalogoOTV5, ids['ot'])
        row.fecha_produccion_terminada = datetime(2026, 9, 11, 1, 0, 0)  # UTC
        db.session.commit()
        published = closure_dates(ids['ot'])

    assert published['production_completed_on'] == '2026-09-10'


# --- el rastro ---------------------------------------------------------------

def test_the_transition_leaves_an_audit_event_too(
    app, client, login, ids, lifecycle, migrated,  # noqa: F811
):
    """La bitácora dice la frase; el evento dice desde qué estado."""
    fill(app, lifecycle)
    login('editor')
    command(client, ids, 'complete-production')
    command(client, ids, 'close', 2)

    with app.app_context():
        acciones = [
            (e.accion, e.antes_json, e.despues_json)
            for e in EventoAuditoria.query.order_by(EventoAuditoria.id.asc()).all()
        ]
        assert BitacoraOT.query.filter_by(tipo='lifecycle').count() == 2

    assert acciones == [
        ('OT_ESTADO_CAMBIADO', {'estado_operacional': None},
         {'estado_operacional': 'COMPLETADA'}),
        ('OT_CERRADA', {'estado_operacional': 'COMPLETADA'},
         {'estado_operacional': 'CERRADA'}),
    ]


# --- esquema anterior --------------------------------------------------------

def test_without_the_columns_the_resource_still_answers(
    app, client, login, ids, lifecycle,  # noqa: F811
):
    """El fixture sella la 0025: las fechas no existen y nada puede romperse."""
    fill(app, lifecycle)
    login('editor')

    data = client.get(f"/api/v1/orders/{ids['ot']}/lifecycle").get_json()['data']

    assert data['production_completed_on'] is None
    assert data['closed_on'] is None


# --- el relleno de la migración ---------------------------------------------

def test_the_backfill_reads_the_real_instant_from_the_lifecycle_log(
    app, client, login, ids, lifecycle, migrated,  # noqa: F811
):
    """El relleno de la 0041 es exacto, no estimado, y esto explica por qué.

    La transición escribe su línea de bitácora en la misma transacción que el
    cambio de estado, así que ``fecha_creacion`` es el instante del hecho. Se
    comprueba aquí que ambos coinciden: si algún día dejaran de escribirse
    juntos, el relleno de la migración pasaría a ser una aproximación sin que
    nadie se enterara.
    """
    fill(app, lifecycle)
    login('editor')
    command(client, ids, 'complete-production')

    with app.app_context():
        row = db.session.get(CatalogoOTV5, ids['ot'])
        linea = BitacoraOT.query.filter(
            BitacoraOT.tipo == 'lifecycle',
            BitacoraOT.mensaje.like('PRODUCTION_COMPLETED:%'),
        ).one()

    assert abs(
        row.fecha_produccion_terminada - linea.fecha_creacion
    ) < timedelta(seconds=5)
