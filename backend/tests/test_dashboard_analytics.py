"""Dashboard V2: real production analytics over one global period.

Nothing here is synthesized. Every metric is asserted against rows written
through the real persistence path, and the vocabulary is kept strictly
distinct: calendar days, effective production days, worker-days and man-hours
are four different questions with four different answers.
"""

from datetime import date, datetime, timedelta
from decimal import Decimal

import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT, CatalogoOTV5, OTPlanificacion
from models.produccion import (
    AvanceElementoProceso,
    BitacoraOT,
    ComponenteOT,
    EventoProduccion,
    FotoSeguimiento,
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

        db.session.add(OTPlanificacion(
            ot_id=inside.item,
            plan_inicio_fabricacion=TODAY - timedelta(days=5),
        ))
        # Finished long before the window: must be excluded by the overlap rule.
        db.session.add(OTPlanificacion(
            ot_id=outside.item,
            plan_inicio_fabricacion=TODAY - timedelta(days=180),
            plan_termino_fabricacion=TODAY - timedelta(days=120),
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
        completion = {'hab': 10, 'arm': 5}
        for order_index, (code, process) in enumerate(processes.items()):
            row = AvanceElementoProceso(
                componente_id=component.id, proceso_id=process.id,
                orden=order_index, aplica=True,
                cantidad_completada=completion[code],
            )
            db.session.add(row)
            db.session.flush()
            progress[code] = row

        # A real manual-route "No aplica" row must never enter Dashboard
        # process counts or percentages.
        galvanizing = ProcesoProduccion.query.filter_by(codigo='gal').one()
        db.session.add(AvanceElementoProceso(
            componente_id=component.id, proceso_id=galvanizing.id,
            orden=3, aplica=False, cantidad_completada=10,
        ))
        db.session.add(FotoSeguimiento(
            ot_id=inside.item, drive_file_id='dashboard-real-photo',
            nombre='avance-armado.jpg', orden=0,
        ))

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


def test_current_state_is_not_restricted_by_the_temporal_window(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-01-01', 'to': '2026-01-31'})
    current_codes = {order['ot'] for order in data['current']['orders']}
    assert {'2026-IN', '2026-OUT'} <= current_codes
    # Period-bound manufacturing rows remain empty for the same request.
    assert data['orders'] == []


def test_current_processes_exclude_no_aplica_and_keep_real_tracking(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    current = _dashboard(session)['current']
    order = next(row for row in current['orders'] if row['ot'] == '2026-IN')
    by_code = {row['code']: row for row in order['processes']}
    assert by_code['hab']['status'] == 'completed'
    assert by_code['arm']['status'] == 'in_progress'
    assert 'gal' not in by_code
    assert order['production_started'] is True
    assert order['photo_count'] == 1
    assert order['tracking_count'] == 1
    assert current['tracking']['process_breakdown_available'] is False
    assert current['tracking']['by_process'] == []


def test_current_kpis_and_distribution_use_the_same_active_population(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    current = _dashboard(session)['current']
    active = [order for order in current['orders'] if order['active']]
    assert current['kpis']['active_orders'] == len(active)
    assert current['kpis']['with_tracking'] == 1
    assert current['kpis']['in_production'] >= 1
    distribution = current['progress_distribution']
    assert sum(distribution[key] for key in (
        'not_started', 'between_1_49', 'between_50_99', 'completed',
    )) == distribution['total'] == len(active)


def test_production_completion_timestamp_and_pending_close_are_explicit(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    completed_at = datetime(2026, 9, 5, 17, 30, 0)
    with app.app_context():
        inside_meta = OTPlanificacion.query.filter_by(
            ot_id=production['inside']
        ).one()
        inside_meta.plan_termino_fabricacion = date(2026, 9, 5)
        db.session.add_all([
            CatalogoOTV5(
                ot_id=production['inside'],
                estado_operacional='COMPLETADA',
            ),
            CatalogoOTV5(
                ot_id=production['outside'],
                estado_operacional='CERRADA',
            ),
            BitacoraOT(
                ot_id=production['inside'],
                usuario_nombre='Supervisión',
                tipo='lifecycle',
                mensaje='PRODUCTION_COMPLETED: validación de dashboard',
                fecha_creacion=completed_at,
            ),
        ])
        db.session.commit()

    current = _dashboard(login('admin'))['current']
    inside = next(row for row in current['orders'] if row['ot'] == '2026-IN')
    outside = next(row for row in current['orders'] if row['ot'] == '2026-OUT')
    assert inside['production_completed'] is True
    assert inside['closed'] is False
    assert inside['production_completed_at'] == '2026-09-05T17:30:00Z'
    assert inside['production_completion_source'] == 'lifecycle_event'
    assert outside['production_completed'] is True
    assert outside['closed'] is True
    assert current['kpis']['pending_close'] == 1


def test_recent_activity_uses_append_only_events_and_period_bounds(
    app, client, ids, login, production
):
    _assign(app, ids, 'administrador_sistema')
    with app.app_context():
        advance = (
            db.session.query(AvanceElementoProceso)
            .join(ComponenteOT, ComponenteOT.id == AvanceElementoProceso.componente_id)
            .join(PackingList, PackingList.id == ComponenteOT.pl_id)
            .filter(PackingList.ot_id == production['inside'])
            .first()
        )
        db.session.add_all([
            EventoProduccion(
                ot_id=production['inside'],
                avance_id=advance.id,
                tipo_evento='PROCESS_STARTED',
                actor_nombre='Operador',
                idempotency_key='dashboard-recent-inside',
                fecha_hora=datetime(2026, 9, 5, 14, 42, 0),
            ),
            EventoProduccion(
                ot_id=production['inside'],
                avance_id=advance.id,
                tipo_evento='PROCESS_COMPLETED',
                actor_nombre='Operador',
                idempotency_key='dashboard-recent-outside',
                fecha_hora=datetime(2026, 8, 1, 10, 0, 0),
            ),
            EventoProduccion(
                ot_id=production['inside'],
                avance_id=advance.id,
                tipo_evento='MIGRATION_SNAPSHOT',
                actor_nombre='Sistema',
                idempotency_key='dashboard-recent-snapshot',
                fecha_hora=datetime(2026, 9, 5, 15, 0, 0),
            ),
        ])
        db.session.commit()

    data = _dashboard(
        login('admin'), **{'from': '2026-09-01', 'to': '2026-09-06'}
    )
    activity = data['temporal']['recent_activity']
    assert activity['available'] is True
    assert [event['event_type'] for event in activity['events']] == [
        'PROCESS_STARTED'
    ]
    assert activity['events'][0]['ot'] == '2026-IN'
    assert activity['events'][0]['occurred_at'] == '2026-09-05T14:42:00Z'
    assert activity['truncated'] is False


def test_current_aggregates_do_not_drop_active_orders_after_five_hundred(
    app, client, ids, login
):
    _assign(app, ids, 'administrador_sistema')
    with app.app_context():
        _declare_revision()
        db.session.add_all([
            CatalogoOT(
                ot=f'SCALE-{index:04d}',
                cliente='Cliente de escala',
                estado='En Proceso',
                fecha_iniciado=TODAY,
                descripcion='Prueba de población exhaustiva',
            )
            for index in range(501)
        ])
        db.session.commit()

    try:
        session = login('admin')
        current = _dashboard(session)['current']
        active_codes = {
            order['ot'] for order in current['orders'] if order['active']
        }
        assert {'SCALE-0000', 'SCALE-0500'} <= active_codes
        assert current['kpis']['active_orders'] == len(active_codes)
        assert current['progress_distribution']['total'] == len(active_codes)
        assert 'Cliente de escala' in current['filters']['clients']
        assert current['truncated'] is False
    finally:
        with app.app_context():
            _clear_revision()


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


@pytest.mark.parametrize('state,completed', [('Despachado', True), ('Anulado', False)])
def test_final_catalog_states_distinguish_shipment_from_cancellation(state, completed):
    from read_models.dashboard_read_model import _is_active_order, _is_closed_order, _is_production_complete
    assert _is_production_complete(state, None, None) is completed
    assert _is_active_order(state, None) is False
    assert _is_closed_order(state, None) is False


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
    assert quality['orders_without_fabrication_dates'] == (
        data['current']['kpis']['without_fabrication_start']
    )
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


def test_a_role_without_dashboard_view_has_no_dashboard(app, client, ids, login, production):
    # Almacén consulta el dashboard desde la matriz del 11/09; Recursos Humanos
    # es el rol que no lo tiene.
    _assign(app, ids, 'recursos_humanos')
    session = login('admin')
    assert session.get('/api/v1/dashboard').status_code == 403


@pytest.mark.parametrize('roles', [
    ('produccion_oficina',),
    ('administracion',),
    ('logistica',),
    ('calidad',),
    ('comercial',),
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


@pytest.mark.parametrize('roles', [
    ('gerencia',),
    # El administrador registra las horas y responde por lo que cuestan;
    # Costos y presupuestos y Planeamiento cotizan contra ellas.
    ('administrador_sistema',),
    ('costos_presupuestos',),
    ('planeamiento',),
    ('administrador_sistema', 'produccion_oficina'),
])
def test_gerencia_receives_the_confidential_labor_cost(
    app, client, ids, login, production, roles
):
    _assign(app, ids, *roles)
    session = login('admin')
    data = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    confidential = data['confidential']
    # 13 man-hours at the snapshotted 15.00 per hour.
    assert confidential['labor_cost_total'] == '195.00'
    by_order = confidential['labor_cost_by_order']
    assert [row['ot'] for row in by_order] == ['2026-IN']
    assert by_order[0]['labor_cost'] == '195.00'
    assert confidential['labor_cost_by_day'] == [
        {'date': '2026-09-03', 'ot_id': production['inside'], 'labor_cost': '30.00'},
        {'date': '2026-09-05', 'ot_id': production['inside'], 'labor_cost': '165.00'},
    ]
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


def test_people_opening_the_dashboard_together_share_one_calculation(app, monkeypatch):
    """Cerca de un segundo de CPU por apertura: dentro del lapso se reutiliza."""
    from controllers import api_v1_controller
    from read_models.dashboard_read_model import resolve_period

    calls = []

    def fake_build(period, include_confidential):
        calls.append((period, include_confidential))
        return {'kpis': len(calls)}

    monkeypatch.setattr(api_v1_controller, 'build_dashboard', fake_build)
    monkeypatch.setattr(api_v1_controller, 'DASHBOARD_ANALYTICS_TTL_SECONDS', 30)
    monkeypatch.setattr(api_v1_controller, '_dashboard_analytics_cache', {})
    period = resolve_period(None, None)
    with app.app_context():
        monkeypatch.setitem(app.config, 'TESTING', False)
        first = api_v1_controller._dashboard_analytics(period, False)
        second = api_v1_controller._dashboard_analytics(period, False)
        confidential = api_v1_controller._dashboard_analytics(period, True)
    assert first is second
    # Gerencia ve el costo confidencial: nunca comparte cálculo con los demás.
    assert confidential is not first
    assert calls == [(period, False), (period, True)]


def test_commercial_hides_hours_without_mutating_shared_dashboard(app, client, ids, login, production, monkeypatch):
    from controllers import api_v1_controller
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    original = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    monkeypatch.setattr(api_v1_controller, '_dashboard_analytics', lambda *_: original)
    _assign(app, ids, 'comercial')
    data = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    assert 'confidential' not in data
    assert data['kpis']['man_hours'] is None
    assert data['kpis']['participating_workers'] is None
    assert all(not rows for rows in data['charts'].values())
    assert data['labor_quality']['overtime_hours'] is None
    assert all(row['man_hours'] is None for row in data['orders'])
    assert all(row['man_hours_period'] is None for row in data['current']['orders'])
    assert original['kpis']['man_hours'] == '13.000'
    _assign(app, ids, 'costos_presupuestos')
    data = _dashboard(session, **{'from': '2026-08-24', 'to': '2026-09-06'})
    assert data['kpis']['man_hours'] == '13.000'
    assert data['confidential']['labor_cost_total'] == '195.00'
