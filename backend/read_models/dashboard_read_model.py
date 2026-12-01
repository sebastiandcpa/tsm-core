"""Dashboard V2 analytics derived from real production facts.

This is a consultation read model: it mutates nothing and stores nothing.
Every number comes from existing rows - validated Tareo, production metadata,
packing lists and components.  No metric is synthesized to fill a panel.

Vocabulary kept deliberately distinct:

* ``calendar_days``   - elapsed calendar time of the fabrication window.
* ``effective_days``  - COUNT(DISTINCT work_date) of real Tareo for the OT.
* ``worker_days``     - COUNT(DISTINCT (worker, work_date)).
* ``man_hours``       - SUM of validated Tareo hours (never WorkSession time).
* ``related_kg``      - packing-list/component weight related to the OT.

``productivity`` is not a term this module produces: no accepted business
definition exists for it yet.
"""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal

from sqlalchemy import String, func, or_, select
from sqlalchemy.orm import joinedload, selectinload

from db_config import db
from utils.plant_time import plant_day
from models.catalogo_ot import CatalogoOT, CatalogoOTV5, OTPlanificacion
from models.documento_seguimiento import DocumentoSeguimiento
from models.produccion import (
    AvanceElementoProceso,
    BitacoraOT,
    ComponenteOT,
    EventoProduccion,
    FotoSeguimiento,
    PackingList,
    PersonalProduccion,
    ProcesoProduccion,
    RegistroTareoProduccion,
    RutaProceso,
    RutaProduccion,
)
from services.production_labor_service import COST_CENTERS
from utils.schema_capabilities import get_schema_capabilities


#: Default window when the caller does not supply one.
DEFAULT_PERIOD_DAYS = 14
#: Guard against an unbounded scan; the UI shows a top-N slice anyway.
MAX_ORDER_ROWS = 200
MAX_CHART_ROWS = 100
MAX_ACTIVITY_ROWS = 100

# Quality release, surface preparation and dispatch are intentionally outside
# the seven production stages requested for this supervision surface. A custom
# physical process (for example Materia Prima) is still included when it exists
# in the real process catalog and is part of an OT route.
DASHBOARD_PROCESS_EXCLUSIONS = frozenset({'lib', 'are', 'des'})


class DashboardPeriodError(ValueError):
    """The requested period is not a usable date range (HTTP 400)."""


@dataclass(frozen=True)
class DashboardPeriod:
    start: date
    end: date

    @property
    def days(self):
        return (self.end - self.start).days + 1

    def as_dict(self):
        return {'from': self.start.isoformat(), 'to': self.end.isoformat()}


@dataclass
class DataQuality:
    """Honest reporting of what the live schema and data can actually answer."""

    tareo_available: bool = True
    production_metadata_available: bool = True
    required_revision: str | None = None
    orders_without_fabrication_dates: int = 0
    orders_without_production_end: int = 0
    notes: list = field(default_factory=list)

    def as_dict(self):
        return {
            'tareo_available': self.tareo_available,
            'production_metadata_available': self.production_metadata_available,
            'required_revision': self.required_revision,
            'orders_without_fabrication_dates': self.orders_without_fabrication_dates,
            'orders_without_production_end': self.orders_without_production_end,
            'notes': list(self.notes),
        }


def _parse_date(raw, field_name):
    if raw is None or str(raw).strip() == '':
        return None
    try:
        return date.fromisoformat(str(raw).strip())
    except ValueError:
        raise DashboardPeriodError(
            f'{field_name} debe tener formato AAAA-MM-DD.'
        ) from None


def resolve_period(raw_from=None, raw_to=None, *, today=None):
    """Resolve the global date filter with date-only business semantics.

    The window is inclusive on both ends.  A caller that supplies neither bound
    gets the accepted default of the last 14 days, anchored on ``today`` rather
    than an arbitrary server timestamp.
    """
    reference = today or plant_day()
    start = _parse_date(raw_from, 'from')
    end = _parse_date(raw_to, 'to')

    if start is None and end is None:
        end = reference
        start = end - timedelta(days=DEFAULT_PERIOD_DAYS - 1)
    elif start is None:
        start = end - timedelta(days=DEFAULT_PERIOD_DAYS - 1)
    elif end is None:
        end = start + timedelta(days=DEFAULT_PERIOD_DAYS - 1)

    if start > end:
        raise DashboardPeriodError(
            'El inicio del periodo no puede ser posterior al final.'
        )
    return DashboardPeriod(start=start, end=end)


def _decimal(value):
    return Decimal(value or 0)


def _money(value):
    return f'{_decimal(value):.2f}'


def _hours(value):
    return f'{_decimal(value):.3f}'


def _tareo_available():
    return bool(get_schema_capabilities().supports_v6_production_labor)


def _overlapping_orders(period):
    """OTs whose fabrication window overlaps the period.

    Overlap is expressed on ``ot_produccion_meta`` - the explicit production
    metadata - because ``catalogo_ot`` is structurally frozen and its
    ``fecha_iniciado`` is the SCHEDULED start, not the fabrication start:

        fabrication_start <= period.end
        AND (production_end >= period.start OR production_end IS NULL)

    An OT without production metadata cannot be placed in time, so it is not
    counted here.  That gap is reported through ``data_quality`` instead of
    being papered over with an invented date.
    """
    statement = (
        select(
            CatalogoOT.item,
            CatalogoOT.ot,
            CatalogoOT.cliente,
            CatalogoOT.descripcion,
            CatalogoOT.estado,
            CatalogoOT.fecha_termino,
            OTPlanificacion.plan_inicio_fabricacion,
            OTPlanificacion.plan_termino_fabricacion,
        )
        .join(OTPlanificacion, OTPlanificacion.ot_id == CatalogoOT.item)
        .where(
            CatalogoOT.archivado.is_(False),
            OTPlanificacion.plan_inicio_fabricacion.isnot(None),
            OTPlanificacion.plan_inicio_fabricacion <= period.end,
            or_(
                OTPlanificacion.plan_termino_fabricacion.is_(None),
                OTPlanificacion.plan_termino_fabricacion >= period.start,
            ),
        )
        .order_by(CatalogoOT.item)
        .limit(MAX_ORDER_ROWS)
    )
    from services.simple_production import available
    if not available():
        return db.session.execute(statement).all()
    from models.simple_production import SimpleProduction
    statement = statement.where(~CatalogoOT.item.in_(select(SimpleProduction.ot_id)))
    simple_statement = select(
        CatalogoOT.item, CatalogoOT.ot, CatalogoOT.cliente, CatalogoOT.descripcion,
        CatalogoOT.estado, CatalogoOT.fecha_termino,
        SimpleProduction.started_on.label('plan_inicio_fabricacion'),
        SimpleProduction.finished_on.label('plan_termino_fabricacion'),
    ).join(SimpleProduction, SimpleProduction.ot_id == CatalogoOT.item).where(
        CatalogoOT.archivado.is_(False), SimpleProduction.started_on <= period.end,
        or_(SimpleProduction.finished_on.is_(None), SimpleProduction.finished_on >= period.start),
    ).order_by(CatalogoOT.item).limit(MAX_ORDER_ROWS)
    return sorted([*db.session.execute(statement).all(), *db.session.execute(simple_statement).all()], key=lambda row: row.item)[:MAX_ORDER_ROWS]


def _tareo_scope(period):
    """Filas de tareo del período, con su OT y proceso. Una sola consulta.

    La OT y el proceso se leen de la propia fila. Antes se deducían recorriendo
    elemento -> packing list -> OT, y ese camino dejaba fuera todo el tareo de
    planta, que se imputa a la OT sin conocer el elemento: el dashboard habría
    seguido mostrando cero por más horas que registrara el coordinador.

    Las filas de un centro de costo entran con ``ot_id`` nulo. Son horas reales
    que no pertenecen a ninguna OT, así que cuentan en los totales del período
    y quedan fuera de los cortes por OT, que es donde no deben aparecer.
    """
    return (
        select(
            func.coalesce(
                RegistroTareoProduccion.ot_id, PackingList.ot_id,
            ).label('ot_id'),
            RegistroTareoProduccion.centro_costo.label('centro_costo'),
            RegistroTareoProduccion.personal_id.label('personal_id'),
            RegistroTareoProduccion.fecha_trabajo.label('fecha_trabajo'),
            RegistroTareoProduccion.horas_trabajadas.label('horas'),
            RegistroTareoProduccion.tipo_hora.label('tipo_hora'),
            RegistroTareoProduccion.costo_mano_obra_snapshot.label('costo'),
            func.coalesce(
                RegistroTareoProduccion.proceso_id, AvanceElementoProceso.proceso_id,
            ).label('proceso_id'),
        )
        .select_from(RegistroTareoProduccion)
        # Uniones opcionales: el tareo de planta no tiene avance, y el que sí
        # lo tiene conserva por ahí su OT aunque la columna esté vacía. Ningún
        # registro se pierde por el camino que haya usado para nacer.
        .join(
            AvanceElementoProceso,
            AvanceElementoProceso.id == RegistroTareoProduccion.avance_id,
            isouter=True,
        )
        .join(
            ComponenteOT,
            ComponenteOT.id == AvanceElementoProceso.componente_id,
            isouter=True,
        )
        .join(PackingList, PackingList.id == ComponenteOT.pl_id, isouter=True)
        .where(
            RegistroTareoProduccion.activo.is_(True),
            RegistroTareoProduccion.fecha_trabajo >= period.start,
            RegistroTareoProduccion.fecha_trabajo <= period.end,
        )
        .subquery()
    )


def _labor_quality(period):
    """Lo que el período dice de sí mismo: extras, sin valorizar y no-OT.

    Son tres cifras que el Excel nunca pudo dar y que se leen antes que
    cualquier gráfico: cuánto se fue en horas extra, cuántas horas siguen sin
    costo porque a alguien le falta el jornal, y cuánto trabajo no perteneció
    a ninguna OT.
    """
    scope = _tareo_scope(period)
    overtime = db.session.execute(select(
        func.coalesce(func.sum(scope.c.horas), 0)
    ).where(scope.c.tipo_hora == 'H.S.')).scalar()
    unpriced = db.session.execute(select(
        func.coalesce(func.sum(scope.c.horas), 0),
        func.count(),
    ).where(scope.c.costo.is_(None))).one()
    centers = db.session.execute(
        select(
            scope.c.centro_costo,
            func.coalesce(func.sum(scope.c.horas), 0).label('horas'),
        )
        .where(scope.c.centro_costo.isnot(None))
        .group_by(scope.c.centro_costo)
        .order_by(func.coalesce(func.sum(scope.c.horas), 0).desc())
    ).all()
    return {
        'overtime_hours': _hours(overtime),
        'unpriced_hours': _hours(unpriced[0]),
        'unpriced_records': int(unpriced[1] or 0),
        'cost_center_hours': [
            {
                'code': row.centro_costo,
                'name': COST_CENTERS.get(row.centro_costo, row.centro_costo),
                'man_hours': _hours(row.horas),
            }
            for row in centers
        ],
    }


def _tareo_by_order(period):
    """Per-OT man-hours, effective days, worker-days and workers. One query."""
    scope = _tareo_scope(period)
    statement = select(
        scope.c.ot_id,
        func.coalesce(func.sum(scope.c.horas), 0).label('man_hours'),
        func.count(func.distinct(scope.c.fecha_trabajo)).label('effective_days'),
        func.count(func.distinct(
            func.concat(
                func.cast(scope.c.personal_id, String), '|',
                func.cast(scope.c.fecha_trabajo, String),
            )
        )).label('worker_days'),
        func.count(func.distinct(scope.c.personal_id)).label('workers'),
    ).group_by(scope.c.ot_id)
    return {
        row.ot_id: {
            'man_hours': _decimal(row.man_hours),
            'effective_days': int(row.effective_days or 0),
            'worker_days': int(row.worker_days or 0),
            'participating_workers': int(row.workers or 0),
        }
        for row in db.session.execute(statement)
    }


def _period_totals(period):
    """Global man-hours and distinct participating workers. One query."""
    scope = _tareo_scope(period)
    row = db.session.execute(select(
        func.coalesce(func.sum(scope.c.horas), 0).label('man_hours'),
        func.count(func.distinct(scope.c.personal_id)).label('workers'),
    )).one()
    return _decimal(row.man_hours), int(row.workers or 0)


def _man_hours_by_process(period):
    """Real Tareo hours grouped by production process. One query."""
    scope = _tareo_scope(period)
    statement = (
        select(
            ProcesoProduccion.id,
            ProcesoProduccion.codigo,
            ProcesoProduccion.nombre,
            func.coalesce(func.sum(scope.c.horas), 0).label('man_hours'),
        )
        .select_from(scope)
        .join(ProcesoProduccion, ProcesoProduccion.id == scope.c.proceso_id)
        .group_by(ProcesoProduccion.id, ProcesoProduccion.codigo, ProcesoProduccion.nombre)
        .order_by(func.coalesce(func.sum(scope.c.horas), 0).desc(), ProcesoProduccion.codigo)
        .limit(MAX_CHART_ROWS)
    )
    return [
        {
            'process_id': row.id,
            'code': row.codigo,
            'name': row.nombre,
            'man_hours': _hours(row.man_hours),
        }
        for row in db.session.execute(statement)
    ]


def _man_hours_by_order(period):
    """Real Tareo hours grouped by OT, highest first. One query."""
    scope = _tareo_scope(period)
    statement = (
        select(
            CatalogoOT.item,
            CatalogoOT.ot,
            CatalogoOT.cliente,
            func.coalesce(func.sum(scope.c.horas), 0).label('man_hours'),
        )
        .select_from(scope)
        .join(CatalogoOT, CatalogoOT.item == scope.c.ot_id)
        .group_by(CatalogoOT.item, CatalogoOT.ot, CatalogoOT.cliente)
        .order_by(func.coalesce(func.sum(scope.c.horas), 0).desc(), CatalogoOT.ot)
        .limit(MAX_CHART_ROWS)
    )
    return [
        {
            'ot_id': row.item,
            'ot': row.ot,
            'client': row.cliente,
            'man_hours': _hours(row.man_hours),
        }
        for row in db.session.execute(statement)
    ]


def _man_hours_by_order_process(period):
    """Real Tareo grouped by OT and process for the compact labor panel."""
    scope = _tareo_scope(period)
    statement = (
        select(
            CatalogoOT.item,
            CatalogoOT.ot,
            ProcesoProduccion.codigo,
            ProcesoProduccion.nombre,
            func.coalesce(func.sum(scope.c.horas), 0).label('man_hours'),
        )
        .select_from(scope)
        .join(CatalogoOT, CatalogoOT.item == scope.c.ot_id)
        .join(ProcesoProduccion, ProcesoProduccion.id == scope.c.proceso_id)
        .group_by(
            CatalogoOT.item, CatalogoOT.ot,
            ProcesoProduccion.codigo, ProcesoProduccion.nombre,
        )
        .order_by(CatalogoOT.ot, ProcesoProduccion.codigo)
    )
    grouped = {}
    for row in db.session.execute(statement):
        order = grouped.setdefault(row.item, {
            'ot_id': row.item, 'ot': row.ot, 'processes': [],
        })
        order['processes'].append({
            'code': row.codigo,
            'name': row.nombre,
            'man_hours': _hours(row.man_hours),
        })
    return list(grouped.values())


def _normalized_state(value):
    return ' '.join(str(value or '').strip().casefold().split())


def _is_active_order(catalog_state, lifecycle_state):
    """Open/not-cancelled OT semantics, preserving the legacy fallback."""
    if lifecycle_state in {'CERRADA', 'CANCELADA'}:
        return False
    if lifecycle_state is not None:
        return True
    return _normalized_state(catalog_state) == 'en proceso'


def _is_production_complete(catalog_state, lifecycle_state, production_end):
    return bool(
        lifecycle_state in {'COMPLETADA', 'CERRADA'}
        or production_end is not None
        or _normalized_state(catalog_state) in {
            'terminado', 'terminada', 'completado', 'completada',
            'finalizado', 'finalizada',
            'despachado',
        }
    )


def _is_closed_order(catalog_state, lifecycle_state):
    """OT closure is explicit and remains distinct from production completion."""
    if lifecycle_state is not None:
        return lifecycle_state == 'CERRADA'
    return _normalized_state(catalog_state) in {'cerrado', 'cerrada'}


def _iso_utc_timestamp(value):
    """Serialize UTC database timestamps without producing a double suffix."""
    if value.tzinfo is not None:
        return value.astimezone(timezone.utc).isoformat(
            timespec='seconds'
        ).replace('+00:00', 'Z')
    return f'{value.isoformat(timespec="seconds")}Z'


def _completion_audits(order_ids):
    """Latest explicit production-completion timestamp per OT, in one query."""
    if not order_ids:
        return {}
    return {
        ot_id: completed_at
        for ot_id, completed_at in db.session.execute(
            select(
                BitacoraOT.ot_id,
                func.max(BitacoraOT.fecha_creacion),
            )
            .where(
                BitacoraOT.ot_id.in_(order_ids),
                BitacoraOT.tipo == 'lifecycle',
                BitacoraOT.mensaje.like('PRODUCTION_COMPLETED:%'),
            )
            .group_by(BitacoraOT.ot_id)
        )
    }


def _ratio(completed, total):
    try:
        completed_value = float(completed or 0)
        total_value = float(total or 0)
    except (TypeError, ValueError):
        return 0.0
    if total_value <= 0:
        return 0.0
    return max(0.0, min(completed_value / total_value, 1.0))


def _order_processes(work_order):
    """Aggregate applicable component rows into one state per OT/process.

    ``aplica = false`` is deliberately ignored, so manual-route “No aplica”
    rows never enter either the counts or the percentage denominator.
    """
    grouped = defaultdict(lambda: {
        'process_id': None, 'code': '', 'name': '', 'order': 0,
        'completed_units': 0.0, 'total_units': 0.0,
        'started': False, 'rows': 0, 'completed_rows': 0,
    })
    for packing_list in work_order.packing_lists:
        if packing_list.archivado:
            continue
        for component in packing_list.componentes:
            if str(component.categoria or 'FABRICACION').upper() != 'FABRICACION':
                continue
            for progress in component.avances_proceso:
                process = progress.proceso
                code = str(getattr(process, 'codigo', '') or '').strip().casefold()
                if (
                    not progress.aplica or process is None or not code
                    or code in DASHBOARD_PROCESS_EXCLUSIONS
                    or not bool(getattr(process, 'cuenta_avance_fisico', True))
                ):
                    continue
                item = grouped[process.id]
                item.update({
                    'process_id': process.id,
                    'code': code,
                    'name': process.nombre,
                    'order': int(process.orden or 0),
                })
                quantity = max(float(component.cantidad or 0), 0.0)
                ratio = _ratio(progress.cantidad_completada, component.cantidad)
                item['completed_units'] += quantity * ratio
                item['total_units'] += quantity
                item['rows'] += 1
                item['completed_rows'] += int(ratio >= 1 - 1e-9)
                item['started'] = bool(
                    item['started'] or ratio > 0 or progress.fecha_inicio
                )

    processes = []
    for item in grouped.values():
        progress = (
            item['completed_units'] / item['total_units'] * 100
            if item['total_units'] > 0 else 0.0
        )
        if item['rows'] and item['completed_rows'] == item['rows']:
            state = 'completed'
        elif item['started']:
            state = 'in_progress'
        else:
            state = 'not_started'
        processes.append({
            'process_id': item['process_id'],
            'code': item['code'],
            'name': item['name'],
            'order': item['order'],
            'status': state,
            'progress': round(progress, 1),
        })
    return sorted(processes, key=lambda item: (item['order'], item['name']))


def _current_stage(processes, production_complete):
    if production_complete:
        return 'Producción completa'
    active = next(
        (process for process in processes if process['status'] == 'in_progress'),
        None,
    )
    if active:
        return active['name']
    pending = next(
        (process for process in processes if process['status'] == 'not_started'),
        None,
    )
    return pending['name'] if pending else 'Sin ruta aplicable'


def _tracking_counts(order_ids, *, documents_available):
    if not order_ids:
        return {}, {}
    photos = {
        ot_id: int(count or 0)
        for ot_id, count in db.session.execute(
            select(FotoSeguimiento.ot_id, func.count(FotoSeguimiento.id))
            .where(FotoSeguimiento.ot_id.in_(order_ids))
            .group_by(FotoSeguimiento.ot_id)
        )
    }
    documents = {}
    if documents_available:
        documents = {
            ot_id: int(count or 0)
            for ot_id, count in db.session.execute(
                select(
                    DocumentoSeguimiento.ot_id,
                    func.count(DocumentoSeguimiento.id),
                )
                .where(DocumentoSeguimiento.ot_id.in_(order_ids))
                # Evidencia de seguimiento: el PDF de origen (categoria origen)
                # es documental y no cuenta como avance registrado.
                .where(DocumentoSeguimiento.categoria.in_(('reportes', 'otros')))
                .group_by(DocumentoSeguimiento.ot_id)
            )
        }
    return photos, documents


def _current_aggregates(orders):
    active = [row for row in orders if row['active']]
    process_groups = defaultdict(lambda: {
        'process_id': None, 'code': '', 'name': '', 'order': 0,
        'not_started': 0, 'in_progress': 0, 'completed': 0,
        'progress_total': 0.0, 'orders': 0,
    })
    for order in active:
        for process in order['processes']:
            item = process_groups[process['process_id']]
            item.update({key: process[key] for key in (
                'process_id', 'code', 'name', 'order',
            )})
            item[process['status']] += 1
            item['progress_total'] += process['progress']
            item['orders'] += 1

    process_status = []
    for item in process_groups.values():
        total = item['orders']
        process_status.append({
            'process_id': item['process_id'],
            'code': item['code'],
            'name': item['name'],
            'order': item['order'],
            'not_started': item['not_started'],
            'in_progress': item['in_progress'],
            'completed': item['completed'],
            'total': total,
            'average_progress': round(
                item['progress_total'] / total if total else 0.0, 1
            ),
        })
    process_status.sort(key=lambda item: (item['order'], item['name']))

    distribution = {
        'not_started': 0, 'between_1_49': 0,
        'between_50_99': 0, 'completed': 0,
    }
    detailed = [order for order in active if order.get('production_mode') != 'SIMPLE']
    for order in detailed:
        progress = order['progress']
        if progress <= 0:
            distribution['not_started'] += 1
        elif progress < 50:
            distribution['between_1_49'] += 1
        elif progress < 99.95:
            distribution['between_50_99'] += 1
        else:
            distribution['completed'] += 1

    clients = defaultdict(int)
    for order in active:
        clients[order['client'] or 'Sin cliente'] += 1
    client_rows = [
        {'client': client, 'orders': count}
        for client, count in sorted(
            clients.items(), key=lambda item: (-item[1], item[0])
        )[:10]
    ]
    average = (
        sum(order['progress'] for order in detailed) / len(detailed)
        if detailed else 0.0
    )
    return {
        'kpis': {
            'active_orders': len(active),
            'average_progress': round(average, 1),
            'in_production': sum(
                order['production_started'] and not order['production_completed']
                for order in active
            ),
            'production_completed': sum(
                order['production_completed'] for order in active
            ),
            'pending_close': sum(
                order['production_completed'] and not order['closed']
                for order in active
            ),
            'with_tracking': sum(order['tracking_count'] > 0 for order in active),
            'without_fabrication_start': sum(
                order['fabrication_start'] is None for order in active
            ),
        },
        'process_status': process_status,
        'progress_distribution': {**distribution, 'total': len(detailed)},
        'lowest_progress': sorted(
            detailed, key=lambda row: (row['progress'], row['ot'])
        )[:10],
        'clients': client_rows,
        'tracking': {
            'photos_total': sum(order['photo_count'] for order in active),
            'documents_total': sum(order['document_count'] for order in active),
            'orders_with_tracking': sum(
                order['tracking_count'] > 0 for order in active
            ),
            'by_process': [],
            'process_breakdown_available': False,
            'process_breakdown_note': (
                'Las fotos y documentos se registran por OT, sin detalle por proceso.'
            ),
        },
    }


def _current_dashboard(period, *, schema, physical_progress):
    """Current-state supervision, intentionally independent of date filters.

    ``physical_progress`` arrives already computed: it is the one map
    ``build_dashboard`` builds for the whole non-archived catalog, and this
    function used to rebuild it for the same set of OTs.
    """
    base_statement = (
        select(CatalogoOT)
        .where(CatalogoOT.archivado.is_(False))
        .order_by(CatalogoOT.item.desc())
    )
    if not schema.supports_v5_foundations:
        work_orders = db.session.execute(base_statement).scalars().all()
        orders = [{
            'ot_id': order.item,
            'ot': order.ot,
            'client': order.cliente,
            'description': order.descripcion,
            'status': order.estado,
            'lifecycle_state': None,
            'active': _is_active_order(order.estado, None),
            'production_started': False,
            'production_completed': _is_production_complete(
                order.estado, None, None
            ),
            'closed': _is_closed_order(order.estado, None),
            'fabrication_start': None,
            'production_end': None,
            'production_completed_at': None,
            'production_completion_source': None,
            'progress': 0.0,
            'current_stage': 'Sin ruta aplicable',
            'sites': [],
            'photo_count': 0,
            'document_count': 0,
            'tracking_count': 0,
            'man_hours_period': '0.000',
            'processes': [],
        } for order in work_orders]
        return {
            **_current_aggregates(orders),
            'orders': orders,
            'filters': {
                'clients': sorted({row['client'] for row in orders if row['client']}),
                'sites': [],
            },
            'truncated': False,
        }

    statement = base_statement.options(
        selectinload(CatalogoOT.packing_lists)
        .selectinload(PackingList.componentes)
        .selectinload(ComponenteOT.avances_proceso)
        .joinedload(AvanceElementoProceso.proceso),
        selectinload(CatalogoOT.packing_lists)
        .selectinload(PackingList.componentes)
        .selectinload(ComponenteOT.ruta)
        .selectinload(RutaProduccion.procesos)
        .joinedload(RutaProceso.proceso),
    )
    work_orders = db.session.execute(statement).scalars().unique().all()
    order_ids = [order.item for order in work_orders]
    lifecycle = {
        row.ot_id: row.estado_operacional
        for row in db.session.execute(
            select(CatalogoOTV5).where(CatalogoOTV5.ot_id.in_(order_ids))
        ).scalars()
    } if order_ids else {}
    production_meta = {
        row.ot_id: row
        for row in db.session.execute(
            select(OTPlanificacion).where(OTPlanificacion.ot_id.in_(order_ids))
        ).scalars()
    } if order_ids else {}
    completion_audits = _completion_audits(order_ids)
    photos, documents = _tracking_counts(
        order_ids,
        documents_available=schema.supports_tracking_documents_v2,
    )
    period_labor = _tareo_by_order(period) if schema.supports_v6_production_labor else {}
    progress_by_order = physical_progress
    from services.simple_production import summary_map
    simple_orders = summary_map(order_ids)

    orders = []
    for order in work_orders:
        meta = production_meta.get(order.item)
        lifecycle_state = lifecycle.get(order.item)
        processes = _order_processes(order)
        production_started = any(
            process['status'] != 'not_started' for process in processes
        )
        production_end = meta.plan_termino_fabricacion if meta else None
        completion_audit = completion_audits.get(order.item)
        production_complete = _is_production_complete(
            order.estado, lifecycle_state, production_end
        )
        photo_count = photos.get(order.item, 0)
        document_count = documents.get(order.item, 0)
        sites = sorted({
            packing_list.site
            for packing_list in order.packing_lists
            if not packing_list.archivado and packing_list.site
        })
        orders.append({
            'ot_id': order.item,
            'ot': order.ot,
            'client': order.cliente,
            'description': order.descripcion,
            'status': order.estado,
            'lifecycle_state': lifecycle_state,
            'active': _is_active_order(order.estado, lifecycle_state),
            'production_started': production_started,
            'production_completed': production_complete,
            'closed': _is_closed_order(order.estado, lifecycle_state),
            'fabrication_start': (
                meta.plan_inicio_fabricacion.isoformat()
                if meta and meta.plan_inicio_fabricacion else None
            ),
            'production_end': (
                production_end.isoformat() if production_end else None
            ),
            'production_completed_at': (
                _iso_utc_timestamp(completion_audit)
                if completion_audit else (
                    production_end.isoformat() if production_end else None
                )
            ),
            'production_completion_source': (
                'lifecycle_event' if completion_audit else (
                    'production_end_date' if production_end else None
                )
            ),
            'progress': round(float(progress_by_order.get(order.item, 0)), 1),
            'current_stage': _current_stage(processes, production_complete),
            'sites': sites,
            'photo_count': photo_count,
            'document_count': document_count,
            'tracking_count': photo_count + document_count,
            'man_hours_period': _hours(
                period_labor.get(order.item, {}).get('man_hours', 0)
            ),
            'processes': processes,
        })
        simple = simple_orders.get(order.item)
        if simple is not None:
            done = lifecycle_state in {'COMPLETADA', 'CERRADA'}
            orders[-1].update(production_mode='SIMPLE', simple_summary=simple,
                production_started=bool(simple['started_on']), production_completed=done,
                fabrication_start=simple['started_on'], production_end=simple['finished_on'],
                current_stage='Trabajo terminado' if done else 'Trabajo simple', processes=[])

    return {
        **_current_aggregates(orders),
        'orders': orders,
        'filters': {
            'clients': sorted({row['client'] for row in orders if row['client']}),
            'sites': sorted({site for row in orders for site in row['sites']}),
        },
        'truncated': False,
    }


def _recent_production_activity(period, *, schema):
    """Return persisted append-only production events for the selected period.

    This is deliberately not reconstructed from current progress rows. The
    bounded candidate set is presentation support, and ``truncated`` makes that
    boundary explicit instead of silently implying a complete event archive.
    """
    if not schema.supports_v5_production_execution:
        return {
            'available': False,
            'events': [],
            'truncated': False,
            'note': (
                'La actividad reciente requiere el historial append-only de '
                'ejecución de producción.'
            ),
        }

    start_at = datetime.combine(period.start, time.min)
    end_at = datetime.combine(period.end + timedelta(days=1), time.min)
    supported_types = {
        'PROCESS_STARTED': 'inició',
        'PROCESS_PAUSED': 'pausó',
        'PROCESS_RESUMED': 'reanudó',
        'PRODUCTION_PROGRESS_RECORDED': 'registró avance en',
        'PROCESS_COMPLETED': 'completó',
        'PRODUCTION_ADJUSTED': 'ajustó',
        'ISSUE_REPORTED': 'reportó una incidencia en',
    }
    statement = (
        select(
            EventoProduccion.id,
            EventoProduccion.ot_id,
            EventoProduccion.tipo_evento,
            EventoProduccion.fecha_hora,
            CatalogoOT.ot,
            CatalogoOT.cliente,
            ProcesoProduccion.codigo,
            ProcesoProduccion.nombre,
        )
        .join(CatalogoOT, CatalogoOT.item == EventoProduccion.ot_id)
        .join(
            AvanceElementoProceso,
            AvanceElementoProceso.id == EventoProduccion.avance_id,
        )
        .join(
            ProcesoProduccion,
            ProcesoProduccion.id == AvanceElementoProceso.proceso_id,
        )
        .where(
            CatalogoOT.archivado.is_(False),
            EventoProduccion.fecha_hora >= start_at,
            EventoProduccion.fecha_hora < end_at,
            EventoProduccion.tipo_evento.in_(supported_types),
        )
        .order_by(EventoProduccion.fecha_hora.desc(), EventoProduccion.id.desc())
        .limit(MAX_ACTIVITY_ROWS + 1)
    )
    rows = list(db.session.execute(statement))
    truncated = len(rows) > MAX_ACTIVITY_ROWS
    events = []
    for row in rows[:MAX_ACTIVITY_ROWS]:
        verb = supported_types[row.tipo_evento]
        events.append({
            'id': row.id,
            'ot_id': row.ot_id,
            'ot': row.ot,
            'client': row.cliente,
            'event_type': row.tipo_evento,
            'occurred_at': _iso_utc_timestamp(row.fecha_hora),
            'process_code': row.codigo,
            'process_name': row.nombre,
            'message': f'{verb.capitalize()} {row.nombre}',
        })
    return {
        'available': True,
        'events': events,
        'truncated': truncated,
        'note': (
            f'Se muestran los {MAX_ACTIVITY_ROWS} eventos más recientes del '
            'período.' if truncated else None
        ),
    }


def _related_kg(order_ids):
    """Packing-list/component weight related to each OT. One query.

    This is the physical weight already recorded against the OT's components -
    it is never presented as a rate or a productivity figure.
    """
    if not order_ids:
        return {}
    statement = (
        select(
            PackingList.ot_id,
            func.coalesce(func.sum(ComponenteOT.peso_total_kg), 0).label('kg'),
        )
        .select_from(ComponenteOT)
        .join(PackingList, PackingList.id == ComponenteOT.pl_id)
        .where(
            PackingList.ot_id.in_(order_ids),
            PackingList.archivado.is_(False),
        )
        .group_by(PackingList.ot_id)
    )
    return {
        row.ot_id: round(float(row.kg or 0), 2)
        for row in db.session.execute(statement)
    }


def _active_order_ids():
    """Every OT the Dashboard can talk about: the non-archived catalog.

    It is the superset of both consumers of the physical-progress map. The
    period selection adds fabrication-date filters and a row cap on top of
    this same ``archivado = false`` predicate, so an OT in the period is
    always in this list.
    """
    return [
        row[0] for row in db.session.execute(
            select(CatalogoOT.item).where(CatalogoOT.archivado.is_(False))
        )
    ]


def _physical_progress(order_ids):
    """Reuse the MES physical-progress calculation; no competing formula.

    Each OT's percentage is derived from its own components alone, so the
    result for one OT does not depend on which others travel in the same
    batch. That is what makes it correct to compute the whole catalog once and
    read the period's slice out of it, instead of hydrating the components
    twice per request (see ``build_dashboard``).
    """
    from services.production_progress import production_progress_summary_from_components

    if not order_ids:
        return {}
    components = db.session.execute(
        select(ComponenteOT, PackingList.ot_id)
        .join(PackingList, PackingList.id == ComponenteOT.pl_id)
        .where(
            PackingList.ot_id.in_(order_ids),
            PackingList.archivado.is_(False),
        )
        # `component_production_progress` lee `avances_proceso` de cada
        # componente, y sin esto la relación se cargaba perezosamente: una
        # sentencia por componente. Con el conjunto real (694 componentes) eso
        # eran 694 viajes a la base para calcular un porcentaje. Es la misma
        # estrategia que ya usan Órdenes y el Workspace de OT; `proceso` va
        # explícito para no depender del lazy='joined' del mapper.
        .options(
            selectinload(ComponenteOT.avances_proceso)
            .joinedload(AvanceElementoProceso.proceso)
        )
    ).all()
    grouped = {}
    for component, ot_id in components:
        grouped.setdefault(ot_id, []).append(component)

    orders = {
        order.item: order
        for order in db.session.execute(
            select(CatalogoOT).where(CatalogoOT.item.in_(order_ids))
        ).scalars()
    }
    progress = {}
    for ot_id in order_ids:
        order = orders.get(ot_id)
        if order is None:
            continue
        summary = production_progress_summary_from_components(
            order, grouped.get(ot_id, [])
        )
        progress[ot_id] = round(float(summary['progress']), 1)
    return progress


def _calendar_days(start, end, period, today):
    """Elapsed calendar days of the fabrication window.

    An OT still in fabrication is bounded by the earlier of the period end and
    today, so an open window never reports time that has not happened yet.
    """
    if start is None:
        return None
    closing = end if end is not None else min(period.end, today)
    if closing < start:
        return 0
    return (closing - start).days + 1


def _is_delayed(estado, fecha_termino, today):
    """The accepted schedule-risk rule, unchanged.

    Planned date: ``catalogo_ot.fecha_termino`` (scheduled end).
    Lifecycle:    only states considered in progress.
    Unfinished:   an in-progress OT past its scheduled end is delayed.
    """
    from controllers.mes_controller import _is_in_progress_state

    return bool(
        _is_in_progress_state(estado)
        and fecha_termino is not None
        and fecha_termino < today
    )


def _confidential_costs(period, order_ids):
    """Aggregated labor cost from the immutable Tareo snapshots."""
    scope = (
        select(
            PackingList.ot_id.label('ot_id'),
            RegistroTareoProduccion.fecha_trabajo.label('fecha_trabajo'),
            RegistroTareoProduccion.costo_mano_obra_snapshot.label('costo'),
        )
        .select_from(RegistroTareoProduccion)
        .join(
            AvanceElementoProceso,
            AvanceElementoProceso.id == RegistroTareoProduccion.avance_id,
        )
        .join(ComponenteOT, ComponenteOT.id == AvanceElementoProceso.componente_id)
        .join(PackingList, PackingList.id == ComponenteOT.pl_id)
        .where(
            RegistroTareoProduccion.activo.is_(True),
            RegistroTareoProduccion.fecha_trabajo >= period.start,
            RegistroTareoProduccion.fecha_trabajo <= period.end,
            PackingList.ot_id.in_(order_ids),
        )
        .subquery()
    )
    rows = db.session.execute(
        select(
            CatalogoOT.item, CatalogoOT.ot,
            func.coalesce(func.sum(scope.c.costo), 0).label('total'),
        )
        .select_from(scope)
        .join(CatalogoOT, CatalogoOT.item == scope.c.ot_id)
        .group_by(CatalogoOT.item, CatalogoOT.ot)
        .order_by(func.coalesce(func.sum(scope.c.costo), 0).desc())
    ).all()
    daily_rows = db.session.execute(
        select(
            scope.c.fecha_trabajo,
            scope.c.ot_id,
            func.sum(scope.c.costo).label('total'),
        )
        .where(scope.c.costo.is_not(None))
        .group_by(scope.c.fecha_trabajo, scope.c.ot_id)
        .order_by(scope.c.fecha_trabajo, scope.c.ot_id)
    ).all()
    total = sum((_decimal(row.total) for row in rows), Decimal('0'))
    return {
        'labor_cost_total': _money(total),
        'labor_cost_by_order': [
            {'ot_id': row.item, 'ot': row.ot, 'labor_cost': _money(row.total)}
            for row in rows
        ],
        'labor_cost_by_day': [
            {'date': row.fecha_trabajo.isoformat(), 'ot_id': row.ot_id,
             'labor_cost': _money(row.total)}
            for row in daily_rows
        ],
    }


def build_dashboard(period, *, include_confidential=False, today=None):
    """Assemble the whole Dashboard payload for one period.

    Every section degrades honestly: when the live schema cannot serve Tareo,
    the analytics that depend on it report zero/empty *and* say so through
    ``data_quality`` rather than inventing values.
    """
    reference = today or plant_day()
    quality = DataQuality()
    schema = get_schema_capabilities()
    tareo_ready = bool(schema.supports_v6_production_labor)
    if not tareo_ready:
        quality.tareo_available = False
        quality.production_metadata_available = False
        quality.required_revision = '20260905_0027'
        quality.notes.append(
            'Las horas-hombre, los días efectivos y el personal participante '
            'requieren la revisión 20260905_0027; el periodo no puede '
            'calcularse con la base de datos actual.'
        )

    order_rows = _overlapping_orders(period) if tareo_ready else []
    order_ids = [row.item for row in order_rows]

    # El avance físico se calculaba dos veces por petición: una aquí, para las
    # OT del periodo, y otra dentro de `_current_dashboard`, para todo el
    # catálogo. Eran los mismos componentes y las mismas filas de avance
    # hidratados dos veces. Se calcula una sola vez sobre el conjunto mayor
    # —el catálogo no archivado— y cada consumidor lee su parte: el periodo es
    # siempre un subconjunto suyo, y el porcentaje de una OT no depende de con
    # quién se calcule.
    physical_progress = (
        _physical_progress(_active_order_ids())
        if schema.supports_v5_foundations
        else {}
    )

    if tareo_ready:
        per_order = _tareo_by_order(period)
        total_hours, total_workers = _period_totals(period)
        by_process = _man_hours_by_process(period)
        by_order = _man_hours_by_order(period)
        by_order_process = _man_hours_by_order_process(period)
        kg_by_order = _related_kg(order_ids)
        progress_by_order = physical_progress
    else:
        per_order, kg_by_order, progress_by_order = {}, {}, {}
        total_hours, total_workers = Decimal('0'), 0
        by_process, by_order, by_order_process = [], [], []

    orders, alerts = [], []
    from services.simple_production import summary_map
    simple_period_orders = summary_map(order_ids)
    delayed_count = 0
    for row in order_rows:
        metrics = per_order.get(row.item, {})
        delayed = _is_delayed(row.estado, row.fecha_termino, reference)
        delayed_count += int(delayed)
        progress = None if row.item in simple_period_orders else progress_by_order.get(row.item)
        orders.append({
            'ot_id': row.item,
            'ot': row.ot,
            'client': row.cliente,
            'description': row.descripcion,
            'status': row.estado,
            'fabrication_start': (
                row.plan_inicio_fabricacion.isoformat()
                if row.plan_inicio_fabricacion else None
            ),
            'production_end': (
                row.plan_termino_fabricacion.isoformat()
                if row.plan_termino_fabricacion else None
            ),
            'calendar_days': _calendar_days(
                row.plan_inicio_fabricacion, row.plan_termino_fabricacion,
                period, reference,
            ),
            'effective_days': metrics.get('effective_days', 0),
            'worker_days': metrics.get('worker_days', 0),
            'man_hours': _hours(metrics.get('man_hours', 0)),
            'participating_workers': metrics.get('participating_workers', 0),
            'physical_progress': progress,
            'related_kg': kg_by_order.get(row.item),
            'delayed': delayed,
        })

        if delayed:
            alerts.append({
                'code': 'ORDER_DELAYED', 'severity': 'alta',
                'ot_id': row.item, 'ot': row.ot,
                'message': (
                    f'La OT {row.ot} sigue en proceso después de su fecha de '
                    f'término programada ({row.fecha_termino}).'
                ),
            })
        if row.plan_termino_fabricacion is None:
            quality.orders_without_production_end += 1
        # 100% physical progress is not completion: closure stays explicit.
        if progress is not None and progress >= 99.95 and row.plan_termino_fabricacion is None:
            alerts.append({
                'code': 'PRODUCTION_COMPLETE_NOT_CLOSED', 'severity': 'media',
                'ot_id': row.item, 'ot': row.ot,
                'message': (
                    f'La OT {row.ot} alcanzó 100% de avance físico pero no '
                    'tiene fin de producción registrado.'
                ),
            })

    current = _current_dashboard(
        period, schema=schema, physical_progress=physical_progress,
    )

    if tareo_ready:
        # La advertencia vive en el Dashboard de estado actual, por lo que su
        # cifra debe usar la misma población de OTs activas que el indicador.
        # Contar todo el catálogo hacía que una vista de 3 OTs informara 126.
        missing_meta = current['kpis']['without_fabrication_start']
        quality.orders_without_fabrication_dates = missing_meta
        if missing_meta:
            quality.notes.append(
                f'{missing_meta} OT activas no tienen fecha de inicio de fabricación '
                'registrada y no pueden ubicarse en el periodo.'
            )
            alerts.append({
                'code': 'MISSING_FABRICATION_DATES', 'severity': 'media',
                'ot_id': None, 'ot': None,
                'message': (
                    f'{missing_meta} OT sin fecha de inicio de fabricación; su avance '
                    'no aparece en el análisis por periodo.'
                ),
            })

    payload = {
        'period': period.as_dict(),
        'kpis': {
            'orders_in_fabrication': len(order_rows),
            'man_hours': _hours(total_hours),
            'participating_workers': total_workers,
            'delayed_orders': delayed_count,
        },
        'charts': {
            'man_hours_by_process': by_process,
            'man_hours_by_order': by_order,
            'man_hours_by_order_process': by_order_process,
        },
        # Lo que el propio registro dice de su calidad: horas extra, horas sin
        # valorizar y trabajo ajeno a toda OT. No es un gráfico, es la letra
        # chica que decide si los gráficos se pueden creer.
        'labor_quality': (
            _labor_quality(period) if tareo_ready
            else {'overtime_hours': None, 'unpriced_hours': None,
                  'unpriced_records': 0, 'cost_center_hours': []}
        ),
        'orders': orders,
        'alerts': alerts,
        'data_quality': quality.as_dict(),
        'current': current,
        'temporal': {
            'recent_activity': _recent_production_activity(
                period, schema=schema
            ),
        },
    }
    if include_confidential:
        payload['confidential'] = (
            _confidential_costs(period, order_ids) if tareo_ready
            else {'labor_cost_total': None, 'labor_cost_by_order': [],
                  'labor_cost_by_day': [],
                  'available': False}
        )
    return payload
