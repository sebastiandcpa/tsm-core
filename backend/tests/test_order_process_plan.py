"""El plan de fabricación de una OT, proceso a proceso.

``ot_planificacion`` dice entre qué fechas se espera fabricar la OT entera.
Eso alcanza para filtrar un periodo, pero no para planificar: la pregunta de
taller es «¿qué entra a soldadura el lunes?».

Lo que estas pruebas fijan es sobre todo lo que la tabla **no** guarda. La
secuencia vive en la ruta y se deriva; los kg salen del Packing List. Guardar
copias de ambas crearía dos cifras que pueden contradecirse sin ninguna regla
que diga cuál manda, que es exactamente el problema del que venimos.
"""

from datetime import date, datetime, timezone

import pytest

from db_config import db
from models.catalogo_ot import OTPlanProceso
from models.produccion import (
    ComponenteOT, ProcesoProduccion, RutaProceso, RutaProduccion,
    RutaProduccionOT, RutaVersion, RutaVersionProceso,
)
from models.usuario import RolSistema, Usuario
from services.process_plan import process_plan
from utils.production_schema import ensure_production_storage_schema


@pytest.fixture()
def admin(app, ids):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        db.session.commit()
    return ids['users']['admin']


@pytest.fixture()
def routed(app, ids, admin):
    """Una OT con ruta de tres procesos y un componente de 100 kg.

    Los códigos son los reales de la planta; el orden, el que tienen en la
    ruta: habilitado entra antes que armado, y armado antes que soldadura.
    """
    with app.app_context():
        route = RutaProduccion(codigo='RT-PRUEBA', nombre='Ruta de prueba')
        db.session.add(route)
        db.session.flush()
        for order, code, name in (
            (30, 'sol', 'Soldadura'), (10, 'hab', 'Habilitado'), (20, 'arm', 'Armado'),
        ):
            process = ProcesoProduccion.query.filter_by(codigo=code).first()
            if process is None:
                process = ProcesoProduccion(codigo=code, nombre=name, orden=order)
                db.session.add(process)
                db.session.flush()
            db.session.add(RutaProceso(
                ruta_id=route.id, proceso_id=process.id, orden=order,
            ))
        component = db.session.get(ComponenteOT, ids['component'])
        component.ruta_id = route.id
        component.peso_total_kg = 100
        db.session.commit()
        return route.id


def _codes(app, order_id):
    with app.app_context():
        return [item['code'] for item in process_plan(order_id)['items']]


# --- el alcance, haya plan o no ----------------------------------------------

def test_an_order_without_a_plan_still_shows_what_it_must_go_through(
    app, ids, routed, migrated_schema,
):
    """Una lista vacía diría que no hay nada que fabricar, y es falso."""
    with app.app_context():
        plan = process_plan(ids['ot'])

    assert [item['code'] for item in plan['items']] == ['hab', 'arm', 'sol']
    assert all(item['plan_inicio'] is None for item in plan['items'])
    assert plan['complete'] is False


def test_the_sequence_comes_from_the_route_and_is_not_stored(
    app, ids, routed, migrated_schema,
):
    """Cambiar el orden en la ruta cambia el plan, sin tocar ot_plan_proceso."""
    assert _codes(app, ids['ot']) == ['hab', 'arm', 'sol']

    with app.app_context():
        soldadura = ProcesoProduccion.query.filter_by(codigo='sol').one()
        step = RutaProceso.query.filter_by(
            ruta_id=routed, proceso_id=soldadura.id,
        ).one()
        step.orden = 5  # Ahora soldadura va primero.
        db.session.commit()

    assert _codes(app, ids['ot']) == ['sol', 'hab', 'arm']


def test_the_kg_come_from_the_packing_list(app, ids, routed, migrated_schema):
    with app.app_context():
        plan = process_plan(ids['ot'])

    assert {item['code']: item['kg'] for item in plan['items']} == {
        'hab': 100.0, 'arm': 100.0, 'sol': 100.0,
    }
    assert all(item['kg_origen'] == 'ALCANCE' for item in plan['items'])


def test_correcting_the_packing_list_moves_the_kg_with_it(
    app, ids, routed, migrated_schema,
):
    """Es la razón de no persistirlos: una copia se habría quedado en 100."""
    with app.app_context():
        db.session.get(ComponenteOT, ids['component']).peso_total_kg = 250
        db.session.commit()
        plan = process_plan(ids['ot'])

    assert plan['items'][0]['kg'] == 250.0


def test_a_component_without_a_route_adds_no_process(
    app, ids, routed, migrated_schema,
):
    with app.app_context():
        db.session.get(ComponenteOT, ids['component']).ruta_id = None
        db.session.commit()
        plan = process_plan(ids['ot'])

    assert plan['items'] == []
    # Sin alcance no hay plan que completar; decir lo contrario sería peor.
    assert plan['complete'] is False


def _own_route(order_id, codes, *, state='PUBLICADA'):
    """La ruta propia de la OT, con los procesos en el orden dado."""
    route = RutaProduccionOT(codigo=f'OT-{order_id}', nombre='Ruta de la OT', ot_id=order_id)
    db.session.add(route)
    db.session.flush()
    published = state == 'PUBLICADA'
    version = RutaVersion(
        ruta_id=route.id, numero_version=1, estado=state, es_actual=published,
        fecha_publicacion=datetime.now(timezone.utc) if published else None,
    )
    db.session.add(version)
    db.session.flush()
    for index, code in enumerate(codes, start=1):
        process = ProcesoProduccion.query.filter_by(codigo=code).first()
        if process is None:
            process = ProcesoProduccion(codigo=code, nombre=code.upper(), orden=index * 10)
            db.session.add(process)
            db.session.flush()
        db.session.add(RutaVersionProceso(
            ruta_version_id=version.id, proceso_id=process.id, orden=index * 10, peso=10,
        ))
    db.session.commit()


def test_the_orders_own_route_wins_over_the_component_route(
    app, ids, routed, migrated_schema,
):
    """La OT 126 sólo lleva cinco procesos: su ruta propia es el alcance.

    La ruta genérica de los componentes puede traer procesos que esta OT no
    hace; el reporte fotográfico y el plan los mostraban igual.
    """
    with app.app_context():
        _own_route(ids['ot'], ['hab', 'arm', 'sol', 'lim', 'gal'])
        plan = process_plan(ids['ot'])

    assert [item['code'] for item in plan['items']] == ['hab', 'arm', 'sol', 'lim', 'gal']
    assert {item['kg'] for item in plan['items']} == {100.0}


def test_an_unpublished_own_route_still_says_what_the_order_carries(
    app, ids, routed, migrated_schema,
):
    with app.app_context():
        _own_route(ids['ot'], ['arm', 'sol'], state='BORRADOR')

    assert _codes(app, ids['ot']) == ['arm', 'sol']


# --- el plan tecleado --------------------------------------------------------

def test_typed_dates_appear_against_their_process(
    app, ids, routed, migrated_schema,
):
    with app.app_context():
        habilitado = ProcesoProduccion.query.filter_by(codigo='hab').one()
        db.session.add(OTPlanProceso(
            ot_id=ids['ot'], proceso_id=habilitado.id,
            plan_inicio=date(2026, 9, 14), plan_fin=date(2026, 9, 16),
        ))
        db.session.commit()
        items = {item['code']: item for item in process_plan(ids['ot'])['items']}

    assert items['hab']['plan_inicio'] == '2026-09-14'
    assert items['hab']['plan_fin'] == '2026-09-16'
    assert items['arm']['plan_inicio'] is None


def test_a_half_typed_plan_is_not_a_complete_plan(
    app, ids, routed, migrated_schema,
):
    with app.app_context():
        habilitado = ProcesoProduccion.query.filter_by(codigo='hab').one()
        db.session.add(OTPlanProceso(
            ot_id=ids['ot'], proceso_id=habilitado.id, plan_inicio=date(2026, 9, 14),
        ))
        db.session.commit()

        assert process_plan(ids['ot'])['complete'] is False


def test_a_planned_load_overrides_the_scope_and_says_so(
    app, ids, routed, migrated_schema,
):
    """La carga planificada lleva margen sobre el peso nominal del PL.

    Por eso la columna existe: no es una copia del alcance sino otra cifra. El
    resultado declara cuál de las dos informa, para que la pantalla no tenga
    que adivinar si alguien la escribió o la calculó el sistema.
    """
    with app.app_context():
        soldadura = ProcesoProduccion.query.filter_by(codigo='sol').one()
        db.session.add(OTPlanProceso(
            ot_id=ids['ot'], proceso_id=soldadura.id, kg_planificados=112.5,
        ))
        db.session.commit()
        items = {item['code']: item for item in process_plan(ids['ot'])['items']}

    assert items['sol']['kg'] == 112.5
    assert items['sol']['kg_origen'] == 'PLANIFICADO'
    assert items['arm']['kg_origen'] == 'ALCANCE'


def test_one_row_per_order_and_process(app, ids, routed, migrated_schema):
    """El nivel elegido: dos planes del mismo proceso serían ambiguos."""
    from sqlalchemy.exc import IntegrityError

    with app.app_context():
        habilitado = ProcesoProduccion.query.filter_by(codigo='hab').one()
        db.session.add(OTPlanProceso(ot_id=ids['ot'], proceso_id=habilitado.id))
        db.session.commit()
        db.session.add(OTPlanProceso(ot_id=ids['ot'], proceso_id=habilitado.id))
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


def test_an_end_before_the_start_is_refused(app, ids, routed, migrated_schema):
    from sqlalchemy.exc import IntegrityError

    with app.app_context():
        habilitado = ProcesoProduccion.query.filter_by(codigo='hab').one()
        db.session.add(OTPlanProceso(
            ot_id=ids['ot'], proceso_id=habilitado.id,
            plan_inicio=date(2026, 9, 16), plan_fin=date(2026, 9, 14),
        ))
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


# --- el endpoint -------------------------------------------------------------

def test_the_endpoint_publishes_the_plan(
    app, client, login, ids, routed, migrated_schema,
):
    session = login('admin')

    response = session.get(f"/api/v1/production/orders/{ids['ot']}/process-plan")

    assert response.status_code == 200, response.get_data(as_text=True)
    data = response.get_json()['data']
    assert [item['code'] for item in data['items']] == ['hab', 'arm', 'sol']
    assert data['order_id'] == ids['ot']


def test_an_unknown_order_is_not_found(
    app, client, login, ids, routed, migrated_schema,
):
    session = login('admin')

    assert session.get(
        '/api/v1/production/orders/999999/process-plan'
    ).status_code == 404


# --- esquema anterior --------------------------------------------------------

def test_without_the_table_the_scope_still_answers(app, ids, routed):
    """Sin la revisión 0042 no hay plan, pero el alcance no depende de ella."""
    with app.app_context():
        plan = process_plan(ids['ot'])

    assert [item['code'] for item in plan['items']] == ['hab', 'arm', 'sol']
    assert all(item['plan_inicio'] is None for item in plan['items'])
