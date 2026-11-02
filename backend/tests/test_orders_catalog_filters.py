"""Filtros del catálogo de órdenes: los KPI se pueden aplicar al listado.

Cada KPI de la tira debe mostrar exactamente las OTs que ese número cuenta, y
«fuera de fecha» no es un estado almacenado sino la misma regla de negocio que
usa el resumen: en proceso con la fecha de término vencida.
"""

from datetime import date, timedelta

import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT


@pytest.fixture()
def catalog(app, ids):
    """Una OT por estado, más una en proceso ya vencida."""
    today = date.today()
    with app.app_context():
        base = db.session.get(CatalogoOT, ids['ot'])
        base.estado = 'En Proceso'
        base.fecha_termino = today + timedelta(days=30)
        db.session.add_all([
            CatalogoOT(
                ot='2026-NOEMP', cliente='Cliente A', estado='No Empezado',
                fecha_iniciado=today, fecha_termino=today + timedelta(days=10),
                descripcion='Sin iniciar',
            ),
            CatalogoOT(
                ot='2026-FIN', cliente='Cliente B', estado='Terminado',
                fecha_iniciado=today, fecha_termino=today - timedelta(days=1),
                descripcion='Terminada y vencida: NO es fuera de fecha',
            ),
            CatalogoOT(
                ot='2026-VENC', cliente='Cliente C', estado='En Proceso',
                fecha_iniciado=today, fecha_termino=today - timedelta(days=3),
                descripcion='En proceso y vencida',
            ),
            # Mayúsculas distintas: el estado es texto libre histórico.
            CatalogoOT(
                ot='2026-CASE', cliente='Cliente D', estado='no empezado',
                fecha_iniciado=today, fecha_termino=None,
                descripcion='Mismo estado, otra caja',
            ),
            CatalogoOT(ot='2026-DESP', cliente='Cliente E', estado='Despachado'),
            CatalogoOT(ot='2026-ANUL', cliente='Cliente F', estado='anulado'),
        ])
        db.session.commit()
    return ids


def _numbers(client, query=''):
    response = client.get(f'/api/v1/orders?page=1&page_size=50{query}')
    assert response.status_code == 200, response.get_data(as_text=True)
    payload = response.get_json()
    return {row['number'] for row in payload['data']}, payload['summary']


def test_status_filter_matches_what_each_kpi_counts(client, login, catalog):
    session = login('viewer')

    everything, summary = _numbers(session)
    assert {'2026-TEST', '2026-NOEMP', '2026-FIN', '2026-VENC', '2026-CASE'} <= everything

    not_started, _ = _numbers(session, '&status=No Empezado')
    assert not_started == {'2026-NOEMP', '2026-CASE'}
    assert len(not_started) == summary['no_empezada']

    in_progress, _ = _numbers(session, '&status=En Proceso')
    assert in_progress == {'2026-TEST', '2026-VENC'}
    assert len(in_progress) == summary['en_proceso']

    finished, _ = _numbers(session, '&status=Terminado')
    assert finished == {'2026-FIN'}
    assert len(finished) == summary['terminado']

    dispatched, _ = _numbers(session, '&status=Despachado')
    assert dispatched == {'2026-DESP'}
    assert len(dispatched) == summary['despachado']

    cancelled, _ = _numbers(session, '&status=Anulado')
    assert cancelled == {'2026-ANUL'}
    assert len(cancelled) == summary['anulado']
    assert sum(summary[k] for k in ('no_empezada', 'en_proceso', 'terminado', 'despachado', 'anulado')) == summary['total']


def test_overdue_filter_reuses_the_existing_business_rule(client, login, catalog):
    """Vencida sí, pero sólo si sigue en proceso: la terminada no cuenta."""
    session = login('viewer')
    overdue, summary = _numbers(session, '&status=fuera_de_fecha')
    assert overdue == {'2026-VENC'}
    assert len(overdue) == summary['fuera_de_fecha']


def test_kpi_numbers_are_catalog_wide_and_do_not_follow_the_filter(client, login, catalog):
    session = login('viewer')
    _, unfiltered = _numbers(session)
    _, filtered = _numbers(session, '&status=Terminado')
    assert filtered == unfiltered


def test_status_combines_with_search_and_date_range(client, login, catalog):
    session = login('viewer')
    today = date.today().isoformat()

    combined, _ = _numbers(session, '&status=En Proceso&search=Cliente C')
    assert combined == {'2026-VENC'}

    ranged, _ = _numbers(
        session, f'&status=No Empezado&start_from={today}&start_to={today}',
    )
    assert ranged == {'2026-NOEMP', '2026-CASE'}

    # Un rango que excluye todo no devuelve nada aunque el estado coincida.
    empty, _ = _numbers(session, '&status=No Empezado&start_from=2027-01-01')
    assert empty == set()


def test_unknown_status_filters_instead_of_failing(client, login, catalog):
    """Un estado que no existe devuelve vacío, no un error del listado."""
    session = login('viewer')
    unknown, _ = _numbers(session, '&status=INEXISTENTE')
    assert unknown == set()


def test_filtering_still_requires_the_orders_grant(client, catalog):
    assert client.get('/api/v1/orders?status=En Proceso').status_code == 401
