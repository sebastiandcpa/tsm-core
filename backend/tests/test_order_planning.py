"""Lo que la planta decide hacer con la OT: cuándo, y con qué prioridad.

``ot_produccion_meta`` guardaba dos fechas cuyo significado nadie declaraba: el
endpoint se llamaba ``fabrication-dates`` a secas, y su único consumidor —el
filtro de periodo del Dashboard— las usa como la ventana en la que se espera
fabricar. Eso es un plan, y ahora el nombre lo dice.

La prioridad se guarda como entero con su catálogo aparte, de modo que cambiar
el número de niveles sea insertar filas y no alterar un CHECK.
"""

import pytest

from db_config import db
from models.catalogo_ot import (
    PRIORIDAD_POR_DEFECTO, OTPlanificacion, PrioridadNivel,
)
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema


@pytest.fixture()
def admin(app, ids):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        db.session.commit()
    return ids['users']['admin']


def _plan(app, order_id):
    with app.app_context():
        return OTPlanificacion.query.filter_by(ot_id=order_id).first()


# --- los nombres -------------------------------------------------------------

def test_the_endpoint_publishes_the_plan_under_its_own_name(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    session.patch(
        f"/api/v1/production/orders/{ids['ot']}/plan-dates",
        json={
            'plan_inicio_fabricacion': '2026-09-12',
            'plan_termino_fabricacion': '2026-09-15',
        },
    )

    data = session.get(
        f"/api/v1/production/orders/{ids['ot']}/plan-dates"
    ).get_json()['data']

    assert data['plan_inicio_fabricacion'] == '2026-09-12'
    assert data['plan_termino_fabricacion'] == '2026-09-15'


def test_the_old_names_keep_working_for_whoever_still_reads_them(
    app, client, login, ids, admin, migrated_schema,
):
    """Renombrar no puede romper a un cliente que no se ha enterado."""
    session = login('admin')
    response = session.patch(
        f"/api/v1/production/orders/{ids['ot']}/fabrication-dates",
        json={
            'fecha_inicio_fabricacion': '2026-09-12',
            'fecha_fin_produccion': '2026-09-15',
        },
    )

    assert response.status_code == 200, response.get_data(as_text=True)
    data = response.get_json()['data']
    assert data['fecha_inicio_fabricacion'] == '2026-09-12'
    assert data['plan_inicio_fabricacion'] == '2026-09-12'
    assert _plan(app, ids['ot']).plan_inicio_fabricacion.isoformat() == '2026-09-12'


def test_an_end_before_the_start_is_refused(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    session.patch(
        f"/api/v1/production/orders/{ids['ot']}/plan-dates",
        json={'plan_inicio_fabricacion': '2026-09-12'},
    )

    response = session.patch(
        f"/api/v1/production/orders/{ids['ot']}/plan-dates",
        json={'plan_termino_fabricacion': '2026-09-09'},
    )

    assert response.status_code == 409


def test_a_field_left_out_keeps_its_value_and_an_explicit_null_clears_it(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    url = f"/api/v1/production/orders/{ids['ot']}/plan-dates"
    session.patch(url, json={
        'plan_inicio_fabricacion': '2026-09-12',
        'plan_termino_fabricacion': '2026-09-15',
    })

    session.patch(url, json={'plan_termino_fabricacion': '2026-09-16'})
    assert _plan(app, ids['ot']).plan_inicio_fabricacion.isoformat() == '2026-09-12'

    session.patch(url, json={'plan_inicio_fabricacion': None, 'plan_termino_fabricacion': None})
    assert _plan(app, ids['ot']).plan_inicio_fabricacion is None


# --- auditoría ---------------------------------------------------------------

def test_changing_the_plan_leaves_an_event(
    app, client, login, ids, admin, migrated_schema,
):
    from models.catalogo_ot import EventoAuditoria

    session = login('admin')
    session.patch(
        f"/api/v1/production/orders/{ids['ot']}/plan-dates",
        json={'plan_inicio_fabricacion': '2026-09-12'},
    )

    with app.app_context():
        events = EventoAuditoria.query.filter_by(accion='OT_PLAN_MODIFICADO').all()

    assert len(events) == 1
    assert events[0].despues_json == {'plan_inicio_fabricacion': '2026-09-12'}
    assert events[0].ot_id == ids['ot']


def test_saving_the_same_plan_writes_no_event(
    app, client, login, ids, admin, migrated_schema,
):
    from models.catalogo_ot import EventoAuditoria

    session = login('admin')
    url = f"/api/v1/production/orders/{ids['ot']}/plan-dates"
    session.patch(url, json={'plan_inicio_fabricacion': '2026-09-12'})
    session.patch(url, json={'plan_inicio_fabricacion': '2026-09-12'})

    with app.app_context():
        assert EventoAuditoria.query.filter_by(accion='OT_PLAN_MODIFICADO').count() == 1


# --- prioridad ---------------------------------------------------------------

def test_the_priority_catalog_is_data_and_not_an_enum(app, migrated_schema):
    """Pasar de dos niveles a cuatro debe ser insertar filas, no migrar."""
    with app.app_context():
        # La suite ya siembra los cuatro niveles de la migración; aquí se
        # parte de cero para demostrar que el catálogo se arma con filas.
        PrioridadNivel.query.delete()
        db.session.add_all([
            PrioridadNivel(nivel=nivel, etiqueta=etiqueta, tono=tono)
            for nivel, etiqueta, tono in (
                (10, 'Crítica', 'critical'), (20, 'Alta', 'high'),
                (30, 'Media', 'medium'), (40, 'Normal', 'normal'),
            )
        ])
        db.session.commit()

        niveles = PrioridadNivel.query.order_by(PrioridadNivel.nivel.asc()).all()

    # Menor ordena primero, como una cola de planificador.
    assert [n.etiqueta for n in niveles] == ['Crítica', 'Alta', 'Media', 'Normal']


def test_an_order_without_a_priority_is_normal(app, ids, admin, migrated_schema):
    """El valor por defecto vive en el código, no en qué filas estén sembradas."""
    with app.app_context():
        plan = OTPlanificacion(ot_id=ids['ot'])
        db.session.add(plan)
        db.session.flush()

        assert plan.prioridad_nivel == PRIORIDAD_POR_DEFECTO
        db.session.rollback()


def test_nothing_caps_how_many_orders_can_be_prioritised(
    app, client, login, ids, admin, migrated_schema,
):
    """La prioridad es un atributo, no una posición en una cola.

    Tres OT prioritarias hoy y cinco mañana tienen que poder avanzar a la vez;
    priorizar una nunca bloquea a las demás.
    """
    from models.catalogo_ot import CatalogoOT
    from datetime import date

    with app.app_context():
        for index in range(4):
            order = CatalogoOT(
                ot=f'2026-P{index:03d}', cliente='Cliente', estado='En Proceso',
                fecha_iniciado=date(2026, 9, 1), fecha_termino=date(2026, 9, 30),
            )
            db.session.add(order)
            db.session.flush()
            db.session.add(OTPlanificacion(ot_id=order.item, prioridad_nivel=20))
        db.session.commit()

        prioritised = OTPlanificacion.query.filter_by(prioridad_nivel=20).count()

    assert prioritised == 4
