"""Read models for the React production surfaces.

The underlying snapshot is shared with the legacy Production and Dashboard
views. This layer only filters, paginates and serializes that canonical data.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date
from typing import Any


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


def _is_completed(state) -> bool:
    return _normalized(state) in {
        'terminado', 'terminada', 'completado', 'completada',
        'finalizado', 'finalizada',
    }


def _is_in_progress(state) -> bool:
    return _normalized(state) == 'en proceso'


def _attention_codes(row, today: date) -> list[str]:
    codes = []
    if row.get('end') is not None and row['end'] < today and not _is_completed(row.get('state')):
        codes.append('DUE_DATE_PASSED')
    if int(row.get('packing_lists') or 0) == 0:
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
    today = date.today()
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
