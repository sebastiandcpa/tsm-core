"""Dashboard V2: real production analytics over one global period.

Nothing here is synthesized. Every metric is asserted against rows written
through the real persistence path, and the vocabulary is kept strictly
distinct: calendar days, effective production days, worker-days and man-hours
are four different questions with four different answers.
"""

from datetime import date, timedelta
from decimal import Decimal

import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT, OTProduccionMeta
from models.produccion import (
    AvanceElementoProceso,
    ComponenteOT,
    PackingList,
    PersonalProduccion,
    ProcesoProduccion,
    PuestoProduccion,
    RegistroTareoProduccion,
)
from models.usuario import RolSistema, Usuario
from read_models.dashboard_read_model import (
    DashboardPeriodError,
    DEFAULT_PERIOD_DAYS,
    resolve_period,
)
from utils.production_schema import ensure_production_storage_schema
from utils.schema_capabilities import reset_schema_capabilities


TODAY = date(2026, 9, 6)


def _assign(app, ids, *role_keys):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [
            RolSistema.query.filter_by(clave=key).one() for key in role_keys
        ]
        db.session.commit()


def _declare_revision(revision='20260905_0027'):
    db.session.execute(db.text(
        'CREATE TABLE IF NOT EXISTS alembic_version '
        '(version_num VARCHAR(32) NOT NULL)'
    ))
    db.session.execute(db.text('DELETE FROM alembic_version'))
    db.session.execute(db.text(
        'INSERT INTO alembic_version VALUES (:r)'
    ), {'r': revision})
    db.session.commit()
    reset_schema_capabilities()


def _clear_revision():
    db.session.execute(db.text('DROP TABLE IF EXISTS alembic_version'))
    db.session.commit()
    reset_schema_capabilities()


@pytest.fixture()
def production(app, ids):
    """Two OTs with real fabrication metadata, components and Tareo."""
    with app.app_context():
        ensure_production_storage_schema()
        _declare_revision()

        inside = CatalogoOT(
            ot='2026-IN', cliente='Cliente dentro', estado='En Proceso',
            fecha_iniciado=TODAY - timedelta(days=40),
            fecha_termino=TODAY - timedelta(days=2),  # overdue -> delayed
            descripcion='OT dentro del periodo',
        )
        outside = CatalogoOT(
            ot='2026-OUT', cliente='Cliente fuera', estado='En Proceso',
            fecha_iniciado=TODAY - timedelta(days=200),
            fecha_termino=TODAY + timedelta(days=60),
            descripcion='OT fuera del periodo',
        )
        db.session.add_all([inside, outside])
        db.session.flush()

        db.session.add(OTProduccionMeta(
            ot_id=inside.item,
            fecha_inicio_fabricacion=TODAY - timedelta(days=5),
        ))
        # Finished long before the window: must be excluded by the overlap rule.
        db.session.add(OTProduccionMeta(
            ot_id=outside.item,
            fecha_inicio_fabricacion=TODAY - timedelta(days=180),
            fecha_fin_produccion=TODAY - timedelta(days=120),
        ))

        position = PuestoProduccion(codigo='HAB', nombre='Habilitador')
        db.session.add(position)
        people = [
            PersonalProduccion(
                nombre=name, nombre_clave=name.lower(), activo=True,
                jornal_actual=Decimal('120.00'), horas_base_jornal=Decimal('8'),
            )
            for name in ('Ana Torres', 'Luis Prado', 'Sin Tareo')
        ]
        db.session.add_all(people)
        db.session.flush()
        for person in people:
            person.puesto_principal_id = position.id

        packing = PackingList(ot_id=inside.item, nombre='LOTE 1', orden=0)
        db.session.add(packing)
        db.session.flush()
        component = ComponenteOT(
            pl_id=packing.id, marca='EL-1', cantidad=10,
            descripcion='Elemento', tipo='fabricacion', categoria='FABRICACION',
            estado_suministro='No requerido', peso_total_kg=Decimal('250.5'),
        )
        db.session.add(component)
        db.session.flush()

        processes = {
            code: ProcesoProduccion.query.filter_by(codigo=code).one()
            for code in ('hab', 'arm')
        }
        progress = {}
        for order_index, (code, process) in enumerate(processes.items()):
            row = AvanceElementoProceso(
                componente_id=component.id, proceso_id=process.id,
                orden=order_index, aplica=True, cantidad_completada=0,
            )
            db.session.add(row)
            db.session.flush()
            progress[code] = row

        # Ana: 3 records on 2 distinct dates. Luis: 1 record, 1 date.
        # => effective_days 2, worker_days 3, man_hours 4+4+2+3 = 13.
        tareo = [
            (people[0], progress['hab'], TODAY - timedelta(days=1), '4.000'),
            (people[0], progress['hab'], TODAY - timedelta(days=1), '4.000'),
            (people[0], progress['arm'], TODAY - timedelta(days=3), '2.000'),
            (people[1], progress['hab'], TODAY - timedelta(days=1), '3.000'),
            # Far outside the default window: must never be counted.
            (people[1], progress['hab'], TODAY - timedelta(days=90), '99.000'),
        ]
        for person, row, work_date, hours in tareo:
            db.session.add(RegistroTareoProduccion(
                avance_id=row.id, personal_id=person.id,
                puesto_ejecutado_id=position.id, fecha_trabajo=work_date,
                horas_trabajadas=Decimal(hours), origen='MANUAL_VALIDADO',
                activo=True, jornal_snapshot=Decimal('120.00'),
                horas_base_snapshot=Decimal('8'),
                costo_hora_snapshot=Decimal('15.0000'),
                costo_mano_obra_snapshot=Decimal(hours) * Decimal('15'),
            ))
        db.session.commit()
        identifiers = {'inside': inside.item, 'outside': outside.item}
    yield identifiers
    with app.app_context():
        _clear_revision()


def _dashboard(session, **params):
    query = '&'.join(f'{k}={v}' for k, v in params.items())
    response = session.get(f'/api/v1/dashboard{"?" + query if query else ""}')
    assert response.status_code == 200, response.get_data(as_text=True)
    return response.get_json()['data']


# --------------------------------------------------------------------------
# Global period filter
# --------------------------------------------------------------------------

def test_default_period_is_the_last_fourteen_days():
    period = resolve_period(today=TODAY)
    assert period.end == TODAY
    assert period.days == DEFAULT_PERIOD_DAYS
    assert period.start == TODAY - timedelta(days=13)


def test_seven_day_and_custom_ranges_are_honoured():
    seven = resolve_period('2026-09-01', '2026-09-07')
    assert seven.days == 7
    custom = resolve_period('2026-03-01', '2026-03-31')
    assert (custom.start, custom.end) == (date(2026, 3, 1), date(2026, 3, 31))


def test_a_single_day_range_is_valid():
    period = resolve_period('2026-09-06', '2026-09-06')
    assert period.days == 1


@pytest.mark.parametrize('raw_from,raw_to', [
    ('2026-09-10', '2026-09-01'),
    ('2026-12-31', '2026-01-01'),
])
def test_from_after_to_is_rejected(raw_from, raw_to):
    with pytest.raises(DashboardPeriodError):
        resolve_period(raw_from, raw_to)


@pytest.mark.parametrize('raw_from,raw_to', [
    ('06/09/2026', None), (None, 'ayer'), ('2026-13-01', None),
])
def test_malformed_dates_are_rejected(raw_from, raw_to):
    with pytest.raises(DashboardPeriodError):
        resolve_period(raw_from, raw_to)


def test_invalid_period_is_a_400_not_a_500(app, client, ids, login, production):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    response = session.get('/api/v1/dashboard?from=2026-09-30&to=2026-09-01')
    assert response.status_code == 400
    assert response.get_json()['error']['code'] == 'INVALID_PERIOD'


# --------------------------------------------------------------------------
# OT overlap
# --------------------------------------------------------------------------

def test_overlap_includes_ongoing_and_excludes_finished_before_the_window(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    data = _dashboard(
        session, **{'from': '2026-08-24', 'to': '2026-09-06'}
    )
    order_codes = {order['ot'] for order in data['orders']}
    # Started 5 days ago and still open -> overlaps.
    assert '2026-IN' in order_codes
    # Production ended 120 days ago -> entirely outside the window.
    assert '2026-OUT' not in order_codes
    assert data['kpis']['orders_in_fabrication'] == 1


def test_an_order_starting_after_the_window_is_excluded(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-01-01', 'to': '2026-01-31'})
    assert data['orders'] == []
    assert data['kpis']['orders_in_fabrication'] == 0


def test_the_frozen_scheduled_start_is_not_used_as_fabrication_start(
    app, client, ids, login, production
):
    """catalogo_ot.fecha_iniciado is the SCHEDULED start, never fabrication."""
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    order = next(o for o in data['orders'] if o['ot'] == '2026-IN')
    assert order['fabrication_start'] == (TODAY - timedelta(days=5)).isoformat()
    with app.app_context():
        scheduled = db.session.get(CatalogoOT, production['inside']).fecha_iniciado
    assert order['fabrication_start'] != scheduled.isoformat()


# --------------------------------------------------------------------------
# KPIs and the four distinct duration concepts
# --------------------------------------------------------------------------

def test_kpis_come_from_real_tareo_inside_the_window(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    kpis = data['kpis']
    # 4 + 4 + 2 + 3; the 99h record 90 days ago is outside the window.
    assert kpis['man_hours'] == '13.000'
    # Two workers recorded Tareo; the third exists but never participated.
    assert kpis['participating_workers'] == 2
    assert kpis['orders_in_fabrication'] == 1
    assert kpis['delayed_orders'] == 1


def test_calendar_effective_and_worker_days_are_distinct(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    order = next(o for o in data['orders'] if o['ot'] == '2026-IN')
    # Fabrication opened 5 days ago and is still open: bounded by today.
    assert order['calendar_days'] == 6
    # Work happened on two distinct dates only.
    assert order['effective_days'] == 2
    # Ana on 2 dates + Luis on 1 = 3 worker-days, not 3 production days.
    assert order['worker_days'] == 3
    assert order['participating_workers'] == 2
    assert order['man_hours'] == '13.000'
    assert order['effective_days'] != order['worker_days']


def test_delayed_uses_the_existing_scheduled_end_rule(
    app, client, ids, login, production
):
    """In progress + catalogo_ot.fecha_termino in the past. No new rule."""
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    order = next(o for o in data['orders'] if o['ot'] == '2026-IN')
    assert order['delayed'] is True

    with app.app_context():
        db.session.get(CatalogoOT, production['inside']).estado = 'Terminado'
        db.session.commit()
    refreshed = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    assert refreshed['kpis']['delayed_orders'] == 0


# --------------------------------------------------------------------------
# Charts
# --------------------------------------------------------------------------

def test_man_hours_by_process_uses_real_processes(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    chart = _dashboard(
        session, **{'from': '2026-08-24', 'to': '2026-09-06'}
    )['charts']['man_hours_by_process']
    by_code = {row['code']: row for row in chart}
    assert by_code['hab']['man_hours'] == '11.000'   # 4 + 4 + 3
    assert by_code['arm']['man_hours'] == '2.000'
    assert by_code['hab']['name'] == 'Habilitado'
    # Sorted by hours descending, and no invented percentages.
    assert [row['code'] for row in chart] == ['hab', 'arm']
    assert all('percentage' not in row for row in chart)


def test_man_hours_by_order_is_sorted_descending(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    chart = _dashboard(
        session, **{'from': '2026-08-24', 'to': '2026-09-06'}
    )['charts']['man_hours_by_order']
    assert [row['ot'] for row in chart] == ['2026-IN']
    assert chart[0]['man_hours'] == '13.000'
    assert chart[0]['client'] == 'Cliente dentro'
    values = [Decimal(row['man_hours']) for row in chart]
    assert values == sorted(values, reverse=True)


def test_a_window_without_tareo_returns_honest_zeroes(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-05-01', 'to': '2026-05-31'})
    assert data['kpis']['man_hours'] == '0.000'
    assert data['kpis']['participating_workers'] == 0
    assert data['charts']['man_hours_by_process'] == []
    assert data['charts']['man_hours_by_order'] == []


# --------------------------------------------------------------------------
# Summary table, kg vocabulary and data quality
# --------------------------------------------------------------------------

def test_summary_table_reuses_physical_progress_and_real_kg(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    order = next(
        o for o in _dashboard(
            session, **{'from': '2026-08-24', 'to': '2026-09-06'}
        )['orders'] if o['ot'] == '2026-IN'
    )
    assert order['physical_progress'] is not None
    assert order['related_kg'] == 250.5
    # kg is never presented as a rate or a productivity figure.
    assert 'productivity' not in order
    assert 'productivity_kg_day' not in order
    assert not any('productivity' in key for key in order)


def test_missing_fabrication_metadata_is_reported_not_invented(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    quality = data['data_quality']
    # The conftest OT has no ot_produccion_meta row at all.
    assert quality['orders_without_fabrication_dates'] >= 1
    assert quality['tareo_available'] is True
    assert any('fecha de inicio de fabricación' in note for note in quality['notes'])
    assert any(
        alert['code'] == 'MISSING_FABRICATION_DATES' for alert in data['alerts']
    )


def test_alerts_only_describe_real_exceptions(app, client, ids, login, production):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    codes = {alert['code'] for alert in data['alerts']}
    assert 'ORDER_DELAYED' in codes
    for alert in data['alerts']:
        assert alert['message'] and alert['severity']


def test_supply_analytics_are_not_part_of_the_dashboard_contract(
    app, client, ids, login, production
):
    """Abastecimiento belongs to Warehouse, not to Dashboard analytics."""
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    assert 'supplies' not in data
    assert set(data) >= {
        'period', 'kpis', 'charts', 'orders', 'alerts', 'data_quality',
    }
    assert set(data['kpis']) == {
        'orders_in_fabrication', 'man_hours', 'participating_workers',
        'delayed_orders',
    }


# --------------------------------------------------------------------------
# Old schema: degrade honestly, never fake
# --------------------------------------------------------------------------

def test_pre_0027_schema_reports_unavailable_instead_of_crashing(
    app, client, ids, login
):
    _assign(app, ids, 'administrador_sistema')
    with app.app_context():
        _declare_revision('20260824_0014')
    session = login('admin')
    data = _dashboard(session)
    assert data['data_quality']['tareo_available'] is False
    assert data['data_quality']['required_revision'] == '20260905_0027'
    assert data['kpis']['man_hours'] == '0.000'
    assert data['kpis']['orders_in_fabrication'] == 0
    assert data['charts']['man_hours_by_process'] == []
    assert data['orders'] == []
    with app.app_context():
        _clear_revision()


# --------------------------------------------------------------------------
# Access and Gerencia confidential cost
# --------------------------------------------------------------------------

@pytest.mark.parametrize('role', [
    'administrador_sistema', 'produccion_oficina', 'comercial', 'gerencia',
    'administracion',
])
def test_every_dashboard_role_may_consult(app, client, ids, login, role, production):
    _assign(app, ids, role)
    session = login('admin')
    assert session.get('/api/v1/dashboard').status_code == 200


def test_warehouse_alone_has_no_dashboard(app, client, ids, login, production):
    _assign(app, ids, 'almacen')
    session = login('admin')
    assert session.get('/api/v1/dashboard').status_code == 403


@pytest.mark.parametrize('roles', [
    ('administrador_sistema',),
    ('produccion_oficina',),
    ('comercial',),
    ('administracion',),
    ('administrador_sistema', 'produccion_oficina'),
])
def test_confidential_labor_cost_is_withheld_without_the_capability(
    app, client, ids, login, roles, production
):
    _assign(app, ids, *roles)
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    assert 'confidential' not in data
    # And no cost leaks through any other section.
    assert not any('cost' in key for key in data['kpis'])
    for order in data['orders']:
        assert not any('cost' in key for key in order)


def test_gerencia_receives_the_confidential_labor_cost(
    app, client, ids, login, production
):
    _assign(app, ids, 'gerencia')
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    confidential = data['confidential']
    # 13 man-hours at the snapshotted 15.00 per hour.
    assert confidential['labor_cost_total'] == '195.00'
    by_order = confidential['labor_cost_by_order']
    assert [row['ot'] for row in by_order] == ['2026-IN']
    assert by_order[0]['labor_cost'] == '195.00'
    # Cost is never promoted into the universal KPIs.
    assert set(data['kpis']) == {
        'orders_in_fabrication', 'man_hours', 'participating_workers',
        'delayed_orders',
    }


def test_the_previous_contract_is_preserved_alongside_the_analytics(
    app, client, ids, login, production
):
    """Evolving one resource, not forking a parallel Dashboard API.

    The catalog/operations payload existing consumers already read stays at the
    top level of ``data`` while the analytics contract is added beside it.
    """
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    data = _dashboard(session)
    assert 'summary' in data and 'operations' in data
    assert {'period', 'kpis', 'charts', 'orders', 'alerts', 'data_quality'} <= set(data)


def test_dashboard_answers_the_whole_period_in_one_request(
    app, client, ids, login, production
):
    """One request per period, and a client revalidation window."""
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    response = session.get('/api/v1/dashboard?from=2026-08-24&to=2026-09-06')
    assert response.status_code == 200
    assert 'max-age' in (response.headers.get('Cache-Control') or '')
    data = response.get_json()['data']
    # Everything the panel needs arrives together; no follow-up calls.
    assert data['charts']['man_hours_by_process']
    assert data['charts']['man_hours_by_order']
    assert data['orders']
    assert data['kpis']['man_hours'] == '13.000'
