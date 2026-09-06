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

from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import String, func, or_, select

from db_config import db
from models.catalogo_ot import CatalogoOT, OTProduccionMeta
from models.produccion import (
    AvanceElementoProceso,
    ComponenteOT,
    PackingList,
    PersonalProduccion,
    ProcesoProduccion,
    RegistroTareoProduccion,
)
from utils.schema_capabilities import get_schema_capabilities


#: Default window when the caller does not supply one.
DEFAULT_PERIOD_DAYS = 14
#: Guard against an unbounded scan; the UI shows a top-N slice anyway.
MAX_ORDER_ROWS = 200
MAX_CHART_ROWS = 100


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
    reference = today or date.today()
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
            OTProduccionMeta.fecha_inicio_fabricacion,
            OTProduccionMeta.fecha_fin_produccion,
        )
        .join(OTProduccionMeta, OTProduccionMeta.ot_id == CatalogoOT.item)
        .where(
            CatalogoOT.archivado.is_(False),
            OTProduccionMeta.fecha_inicio_fabricacion.isnot(None),
            OTProduccionMeta.fecha_inicio_fabricacion <= period.end,
            or_(
                OTProduccionMeta.fecha_fin_produccion.is_(None),
                OTProduccionMeta.fecha_fin_produccion >= period.start,
            ),
        )
        .order_by(CatalogoOT.item)
        .limit(MAX_ORDER_ROWS)
    )
    return db.session.execute(statement).all()


def _tareo_scope(period):
    """Tareo rows joined to their OT, restricted to the period. One query."""
    return (
        select(
            PackingList.ot_id.label('ot_id'),
            RegistroTareoProduccion.personal_id.label('personal_id'),
            RegistroTareoProduccion.fecha_trabajo.label('fecha_trabajo'),
            RegistroTareoProduccion.horas_trabajadas.label('horas'),
            AvanceElementoProceso.proceso_id.label('proceso_id'),
        )
        .select_from(RegistroTareoProduccion)
        .join(
            AvanceElementoProceso,
            AvanceElementoProceso.id == RegistroTareoProduccion.avance_id,
        )
        .join(
            ComponenteOT,
            ComponenteOT.id == AvanceElementoProceso.componente_id,
        )
        .join(PackingList, PackingList.id == ComponenteOT.pl_id)
        .where(
            RegistroTareoProduccion.activo.is_(True),
            RegistroTareoProduccion.fecha_trabajo >= period.start,
            RegistroTareoProduccion.fecha_trabajo <= period.end,
        )
        .subquery()
    )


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


def _physical_progress(order_ids):
    """Reuse the MES physical-progress calculation; no competing formula."""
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
    total = sum((_decimal(row.total) for row in rows), Decimal('0'))
    return {
        'labor_cost_total': _money(total),
        'labor_cost_by_order': [
            {'ot_id': row.item, 'ot': row.ot, 'labor_cost': _money(row.total)}
            for row in rows
        ],
    }


def build_dashboard(period, *, include_confidential=False, today=None):
    """Assemble the whole Dashboard payload for one period.

    Every section degrades honestly: when the live schema cannot serve Tareo,
    the analytics that depend on it report zero/empty *and* say so through
    ``data_quality`` rather than inventing values.
    """
    reference = today or date.today()
    quality = DataQuality()
    tareo_ready = _tareo_available()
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

    if tareo_ready:
        per_order = _tareo_by_order(period)
        total_hours, total_workers = _period_totals(period)
        by_process = _man_hours_by_process(period)
        by_order = _man_hours_by_order(period)
        kg_by_order = _related_kg(order_ids)
        progress_by_order = _physical_progress(order_ids)
    else:
        per_order, kg_by_order, progress_by_order = {}, {}, {}
        total_hours, total_workers = Decimal('0'), 0
        by_process, by_order = [], []

    orders, alerts = [], []
    delayed_count = 0
    for row in order_rows:
        metrics = per_order.get(row.item, {})
        delayed = _is_delayed(row.estado, row.fecha_termino, reference)
        delayed_count += int(delayed)
        progress = progress_by_order.get(row.item)
        orders.append({
            'ot_id': row.item,
            'ot': row.ot,
            'client': row.cliente,
            'description': row.descripcion,
            'status': row.estado,
            'fabrication_start': (
                row.fecha_inicio_fabricacion.isoformat()
                if row.fecha_inicio_fabricacion else None
            ),
            'production_end': (
                row.fecha_fin_produccion.isoformat()
                if row.fecha_fin_produccion else None
            ),
            'calendar_days': _calendar_days(
                row.fecha_inicio_fabricacion, row.fecha_fin_produccion,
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
        if row.fecha_fin_produccion is None:
            quality.orders_without_production_end += 1
        # 100% physical progress is not completion: closure stays explicit.
        if progress is not None and progress >= 99.95 and row.fecha_fin_produccion is None:
            alerts.append({
                'code': 'PRODUCTION_COMPLETE_NOT_CLOSED', 'severity': 'media',
                'ot_id': row.item, 'ot': row.ot,
                'message': (
                    f'La OT {row.ot} alcanzó 100% de avance físico pero no '
                    'tiene fin de producción registrado.'
                ),
            })

    if tareo_ready:
        missing_meta = db.session.execute(
            select(func.count(CatalogoOT.item))
            .select_from(CatalogoOT)
            .outerjoin(OTProduccionMeta, OTProduccionMeta.ot_id == CatalogoOT.item)
            .where(
                CatalogoOT.archivado.is_(False),
                or_(
                    OTProduccionMeta.ot_id.is_(None),
                    OTProduccionMeta.fecha_inicio_fabricacion.is_(None),
                ),
            )
        ).scalar_one()
        quality.orders_without_fabrication_dates = int(missing_meta or 0)
        if missing_meta:
            quality.notes.append(
                f'{missing_meta} OT no tienen fecha de inicio de fabricación '
                'registrada y no pueden ubicarse en el periodo.'
            )
            alerts.append({
                'code': 'MISSING_FABRICATION_DATES', 'severity': 'media',
                'ot_id': None, 'ot': None,
                'message': (
                    f'{missing_meta} OT sin metadatos de producción; su avance '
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
        },
        'orders': orders,
        'alerts': alerts,
        'data_quality': quality.as_dict(),
    }
    if include_confidential:
        payload['confidential'] = (
            _confidential_costs(period, order_ids) if tareo_ready
            else {'labor_cost_total': None, 'labor_cost_by_order': [],
                  'available': False}
        )
    return payload
