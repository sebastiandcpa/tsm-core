"""Read models for the React production surfaces.

The underlying snapshot is shared with the legacy Production and Dashboard
views. This layer only filters, paginates and serializes that canonical data.
"""

from __future__ import annotations

import logging
import math
from dataclasses import dataclass
from datetime import date
from typing import Any

from utils.plant_time import plant_day


logger = logging.getLogger(__name__)

DEFAULT_PAGE_SIZE = 18
MAX_PAGE_SIZE = 100


@dataclass(frozen=True)
class ProductionOrderPage:
    items: list[dict[str, Any]]
    page: int
    page_size: int
    total: int
    summary: dict[str, int]
    statuses: list[str]

    @property
    def total_pages(self) -> int:
        return max(1, math.ceil(self.total / self.page_size))


def _iso_date(value):
    return value.isoformat() if value is not None else None


def _percentage(value) -> float:
    try:
        return round(max(0.0, min(float(value or 0.0), 100.0)), 1)
    except (TypeError, ValueError):
        return 0.0


def _number(value) -> float:
    try:
        return round(max(0.0, float(value or 0.0)), 2)
    except (TypeError, ValueError):
        return 0.0


def _normalized(value) -> str:
    return str(value or '').strip().casefold()


def _snapshot_rows() -> list[dict[str, Any]]:
    # The imports remain local to avoid coupling Flask application startup to
    # the extraction of the legacy read model.
    from controllers.mes_controller import (
        _cached_dashboard_value,
        _production_snapshot,
    )

    snapshot = _cached_dashboard_value(
        'api-v1-production-execution',
        _production_snapshot,
    )
    return snapshot['work_order_summaries']


def _tracking_snapshot():
    """Return the same active-production snapshot used by legacy Tracking."""
    from controllers.mes_controller import _dashboard_context, _production_snapshot

    snapshot = _production_snapshot(in_progress_only=True)
    return snapshot, _dashboard_context(snapshot)


def _is_completed(state) -> bool:
    return _normalized(state) in {
        'terminado', 'terminada', 'completado', 'completada',
        'finalizado', 'finalizada',
        'despachado',
    }


def _is_in_progress(state) -> bool:
    return _normalized(state) == 'en proceso'


def _attention_codes(row, today: date) -> list[str]:
    if _normalized(row.get('state')) in {'despachado', 'anulado'}:
        return []
    codes = []
    if row.get('end') is not None and row['end'] < today and not _is_completed(row.get('state')):
        codes.append('DUE_DATE_PASSED')
    if int(row.get('packing_lists') or 0) == 0 and row.get('production_mode') != 'SIMPLE':
        codes.append('PACKING_LIST_MISSING')
    return codes


def _process_dto(process) -> dict[str, Any]:
    return {
        'code': str(process.get('code') or ''),
        'name': str(process.get('name') or ''),
        'progress': _percentage(process.get('progress')),
    }


def _order_dto(row, today: date) -> dict[str, Any]:
    processes = [_process_dto(process) for process in row.get('processes', [])]
    return {
        'id': int(row['id']),
        'number': str(row['ot']),
        'production_mode': row.get('production_mode', 'DETAILED'),
        'simple_summary': row.get('simple_summary'),
        'client': row.get('cliente') or None,
        'description': (
            None if row.get('description') in (None, '-') else row['description']
        ),
        'status': row.get('state') or None,
        'dates': {
            'start': _iso_date(row.get('start')),
            'end': _iso_date(row.get('end')),
        },
        'progress': {
            'physical': _percentage(row.get('progress')),
            'total_weight_kg': _number(row.get('weight_kg')),
            'advanced_weight_kg': _number(row.get('advanced_kg')),
        },
        'preparation': {
            'packing_lists': int(row.get('packing_lists') or 0),
            'fabrication_items': int(row.get('fabrication_items') or 0),
            'supply_items': int(row.get('supply_items') or 0),
            'sites': list(row.get('sites') or []),
        },
        'route': {
            'names': list(row.get('routes') or []),
            'processes': processes,
            'completed_processes': sum(
                process['progress'] >= 99.95 for process in processes
            ),
            'total_processes': len(processes),
        },
        'attention_codes': _attention_codes(row, today),
        'legacy_routes': {
            'workspace': f"/produccion/{int(row['id'])}",
        },
    }


def list_production_orders(
    *,
    page=1,
    page_size=DEFAULT_PAGE_SIZE,
    search='',
    status='',
) -> ProductionOrderPage:
    rows = _snapshot_rows()
    today = plant_day()
    summary = {
        'total': len(rows),
        'in_progress': sum(_is_in_progress(row.get('state')) for row in rows),
        'prepared': sum(int(row.get('packing_lists') or 0) > 0 for row in rows),
        'delayed': sum(
            'DUE_DATE_PASSED' in _attention_codes(row, today) for row in rows
        ),
    }
    statuses = sorted({
        str(row['state']).strip()
        for row in rows
        if row.get('state') and str(row['state']).strip()
    }, key=str.casefold)

    normalized_search = _normalized(search)
    if normalized_search:
        rows = [
            row for row in rows
            if normalized_search in _normalized(' '.join((
                str(row.get('ot') or ''),
                str(row.get('cliente') or ''),
                str(row.get('description') or ''),
            )))
        ]
    normalized_status = _normalized(status)
    if normalized_status:
        rows = [
            row for row in rows
            if _normalized(row.get('state')) == normalized_status
        ]

    total = len(rows)
    start = (page - 1) * page_size
    items = [_order_dto(row, today) for row in rows[start:start + page_size]]
    return ProductionOrderPage(
        items=items,
        page=page,
        page_size=page_size,
        total=total,
        summary=summary,
        statuses=statuses,
    )


TRACKING_ATTENTION_FILTERS = {'all', 'attention', 'delayed', 'unprepared'}


def _attach_packing(items: list[dict[str, Any]]) -> None:
    """Añade el avance por estados del packing list (cantidad y peso) a cada OT."""
    try:
        from services.packing_progress_service import order_packing_breakdowns
        breakdowns = order_packing_breakdowns(item['id'] for item in items)
    except Exception:  # El avance por estados nunca debe tumbar la cola de Producción.
        logger.exception('No se pudo calcular el avance por estados de la cola de Producción')
        breakdowns = {}
    for item in items:
        item['packing'] = breakdowns.get(item['id'])


def get_production_tracking(*, search='', attention='all') -> dict[str, Any]:
    """Build the read-only supervisor workspace from canonical production data."""
    snapshot, operation = _tracking_snapshot()
    today = plant_day()
    rows = sorted(
        operation['orders'],
        key=lambda row: (
            row.get('end') is None,
            row.get('end') or date.max,
            float(row.get('progress') or 0.0),
        ),
    )
    all_items = [_order_dto(row, today) for row in rows]
    _attach_packing(all_items)

    normalized_search = _normalized(search)
    if normalized_search:
        all_items = [
            item for item in all_items
            if normalized_search in _normalized(' '.join((
                item['number'],
                item['client'] or '',
                item['description'] or '',
            )))
        ]

    if attention == 'attention':
        all_items = [item for item in all_items if item['attention_codes']]
    elif attention == 'delayed':
        all_items = [
            item for item in all_items
            if 'DUE_DATE_PASSED' in item['attention_codes']
        ]
    elif attention == 'unprepared':
        all_items = [
            item for item in all_items
            if 'PACKING_LIST_MISSING' in item['attention_codes']
        ]

    kpis = operation['kpis']
    return {
        'summary': {
            'active_orders': int(kpis['active_orders']),
            'physical_progress': _percentage(kpis['physical_progress']),
            'delayed_orders': int(kpis['delayed_orders']),
            'prepared_orders': sum(
                int(row.get('packing_lists') or 0) > 0 or (row.get('simple_summary') or {}).get('total', 0) > 0
                for row in rows
            ),
            'total_weight_kg': _number(kpis['total_weight_kg']),
            'advanced_weight_kg': _number(kpis['advanced_weight_kg']),
        },
        'orders': all_items,
        'processes': [
            {
                **_process_dto(process),
                'total_weight_kg': _number(process.get('total_kg')),
                'advanced_weight_kg': _number(process.get('advanced_kg')),
            }
            for process in snapshot['processes']
        ],
        'alerts': [
            {
                'level': str(alert.get('level') or 'low'),
                'title': str(alert.get('title') or ''),
                'detail': str(alert.get('detail') or ''),
            }
            for alert in operation['alerts']
        ],
        'meta': {
            'total_active': len(rows),
            'filtered': len(all_items),
            'attention': attention,
        },
    }
