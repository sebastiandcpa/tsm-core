"""Stand By: una condición de la OT, no un estado ni un booleano.

``bloqueos_ot`` llevaba desde la revisión 0020 con alcance, motivo obligatorio,
severidad con CHECK, actor en los dos extremos y las dos fechas, sin una sola
escritura. Estas pruebas fijan lo que ahora garantiza: que una parada exige
explicación, que conserva quién la pidió, que su duración se deriva en vez de
guardarse, y sobre todo que **no reemplaza al estado de la OT** — una OT puede
estar en ejecución y detenida a la vez, que es justamente la situación que
hasta ahora no se podía representar.
"""

from datetime import datetime, timedelta

import pytest

from db_config import db
from models.catalogo_ot import BloqueoOT, CatalogoOTV5
from models.usuario import RolSistema, Usuario
from services import standby_service
from utils.production_schema import ensure_production_storage_schema


@pytest.fixture()
def admin(app, ids):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        db.session.commit()
    return ids['users']['admin']


def _open(session, order_id, **body):
    payload = {'motivo': 'Falta de material en habilitado.', **body}
    return session.post(f'/api/v1/orders/{order_id}/standby', json=payload)


# --- abrir -------------------------------------------------------------------

def test_a_standby_keeps_who_asked_for_it_and_why(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')

    response = _open(
        session, ids['ot'], severidad='ALTA', area_solicitante='Almacén',
    )

    assert response.status_code == 201, response.get_data(as_text=True)
    row = response.get_json()['data']
    assert row['motivo'] == 'Falta de material en habilitado.'
    assert row['severidad'] == 'ALTA'
    assert row['area_solicitante'] == 'Almacén'
    assert row['iniciado_por'] == 'Admin'
    assert row['resuelto'] is False


def test_a_standby_without_a_reason_is_refused(
    app, client, login, ids, admin, migrated_schema,
):
    """Sin motivo, el análisis de causas de parada no puede decir nada."""
    session = login('admin')

    response = _open(session, ids['ot'], motivo='   ')

    assert response.status_code == 400
    assert 'motivo' in response.get_json()['error']['message'].lower()
    with app.app_context():
        assert BloqueoOT.query.count() == 0


def test_an_unknown_severity_is_refused_before_the_check_constraint(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')

    response = _open(session, ids['ot'], severidad='URGENTISIMA')

    assert response.status_code == 400
    assert 'severidad' in response.get_json()['error']['message'].lower()


# --- ortogonalidad, que es el punto ------------------------------------------

def test_a_standby_does_not_replace_the_operational_state(
    app, client, login, ids, admin, migrated_schema,
):
    """Una OT detenida sigue estando donde estaba. Ése es todo el diseño."""
    with app.app_context():
        db.session.add(CatalogoOTV5(ot_id=ids['ot'], estado_operacional='EN_EJECUCION'))
        db.session.commit()
    session = login('admin')

    assert _open(session, ids['ot']).status_code == 201

    with app.app_context():
        lifecycle = db.session.get(CatalogoOTV5, ids['ot'])
        assert lifecycle.estado_operacional == 'EN_EJECUCION'
        assert standby_service.is_on_standby(ids['ot']) is True


def test_several_standbys_can_coexist(
    app, client, login, ids, admin, migrated_schema,
):
    """Dos áreas distintas pueden detener la misma OT por motivos distintos."""
    session = login('admin')

    assert _open(
        session, ids['ot'], motivo='Falta de material.', area_solicitante='Almacén',
    ).status_code == 201
    assert _open(
        session, ids['ot'], motivo='Observación de calidad.',
        area_solicitante='Calidad', alcance='PROCESO',
    ).status_code == 201

    listing = session.get(f"/api/v1/orders/{ids['ot']}/standby").get_json()
    assert listing['meta']['open'] == 2
    assert listing['meta']['on_standby'] is True
    assert {row['area_solicitante'] for row in listing['data']} == {'Almacén', 'Calidad'}


# --- cerrar ------------------------------------------------------------------

def test_closing_a_standby_needs_to_say_how_it_was_resolved(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    standby_id = _open(session, ids['ot']).get_json()['data']['id']

    response = session.post(
        f"/api/v1/orders/{ids['ot']}/standby/{standby_id}/resolve", json={},
    )

    assert response.status_code == 400
    with app.app_context():
        assert db.session.get(BloqueoOT, standby_id).resuelto is False


def test_a_resolved_standby_stops_counting_as_open(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    standby_id = _open(session, ids['ot']).get_json()['data']['id']

    response = session.post(
        f"/api/v1/orders/{ids['ot']}/standby/{standby_id}/resolve",
        json={'resolucion': 'Llegó el material el jueves.'},
    )

    assert response.status_code == 200, response.get_data(as_text=True)
    assert response.get_json()['data']['resuelto'] is True
    listing = session.get(f"/api/v1/orders/{ids['ot']}/standby").get_json()
    assert listing['meta']['open'] == 0
    assert listing['meta']['on_standby'] is False


def test_resolving_the_same_standby_twice_is_refused(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    standby_id = _open(session, ids['ot']).get_json()['data']['id']
    url = f"/api/v1/orders/{ids['ot']}/standby/{standby_id}/resolve"
    body = {'resolucion': 'Resuelto.'}

    assert session.post(url, json=body).status_code == 200
    assert session.post(url, json=body).status_code == 400


# --- la duración se deriva ---------------------------------------------------

def test_the_duration_is_computed_and_not_stored(app, ids, admin, migrated_schema):
    """Una duración guardada discrepa de sus extremos en cuanto se corrige uno."""
    with app.app_context():
        standby = BloqueoOT(
            ot_id=ids['ot'], alcance='OT', motivo='Parada de prueba',
            severidad='MEDIA',
            fecha_bloqueo=datetime(2026, 9, 10, 8, 0),
            resuelto=True, resolucion='Resuelta',
            fecha_resolucion=datetime(2026, 9, 11, 14, 30),
        )
        db.session.add(standby)
        db.session.commit()

        assert standby_service.duration_hours(standby) == pytest.approx(30.5)


def test_an_open_standby_keeps_accumulating(app, ids, admin, migrated_schema):
    """Es el dato que hace visible el coste de dejarla sin resolver."""
    now = datetime(2026, 9, 12, 10, 0)
    with app.app_context():
        standby = BloqueoOT(
            ot_id=ids['ot'], alcance='OT', motivo='Sigue abierta',
            severidad='ALTA', fecha_bloqueo=now - timedelta(hours=6), resuelto=False,
        )
        db.session.add(standby)
        db.session.commit()

        assert standby_service.duration_hours(standby, now=now) == pytest.approx(6.0)


def test_standby_hours_can_be_clipped_to_the_fabrication_window(
    app, ids, admin, migrated_schema,
):
    """Una parada anterior al inicio real no descuenta fabricación."""
    with app.app_context():
        db.session.add(BloqueoOT(
            ot_id=ids['ot'], alcance='OT', motivo='Antes de empezar',
            severidad='BAJA',
            fecha_bloqueo=datetime(2026, 9, 1, 8, 0),
            resuelto=True, resolucion='Resuelta',
            fecha_resolucion=datetime(2026, 9, 3, 8, 0),
        ))
        db.session.commit()

        whole = standby_service.total_standby_hours(ids['ot'])
        inside = standby_service.total_standby_hours(
            ids['ot'], since=datetime(2026, 9, 5, 0, 0),
        )

    assert whole == pytest.approx(48.0)
    assert inside == 0.0


# --- auditoría ---------------------------------------------------------------

def test_both_ends_of_a_standby_leave_an_audit_event(
    app, client, login, ids, admin, migrated_schema,
):
    from models.catalogo_ot import EventoAuditoria

    session = login('admin')
    standby_id = _open(session, ids['ot']).get_json()['data']['id']
    session.post(
        f"/api/v1/orders/{ids['ot']}/standby/{standby_id}/resolve",
        json={'resolucion': 'Llegó el material.'},
    )

    with app.app_context():
        actions = [
            event.accion for event in EventoAuditoria.query.order_by(
                EventoAuditoria.id.asc()
            ).all()
        ]

    assert 'OT_STANDBY_INICIADO' in actions
    assert 'OT_STANDBY_FINALIZADO' in actions


# --- permisos ----------------------------------------------------------------

def test_reading_follows_ot_view_and_writing_follows_ot_edit(
    app, client, login, ids, migrated_schema,
):
    """El visor consulta las paradas pero no puede abrirlas."""
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['viewer'])
        user.roles = [RolSistema.query.filter_by(clave='comercial').one()]
        db.session.commit()
    session = login('viewer')

    assert session.get(f"/api/v1/orders/{ids['ot']}/standby").status_code == 200
    assert _open(session, ids['ot']).status_code == 403
