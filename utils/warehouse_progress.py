"""Definición única del avance operativo de Almacén.

El modelo actual representa abastecimiento mediante estados del requerimiento,
no mediante existencias ni movimientos parciales. Por eso este cálculo es una
medida temporal de avance del flujo y no debe interpretarse como stock.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
import unicodedata


WAREHOUSE_STATE_PROGRESS = {
    'Pendiente': 0.0,
    'No comprado': 0.0,
    'En compra': 0.25,
    'Comprado': 0.50,
    'En almacén': 0.75,
    'Despachado': 1.0,
}

_WAREHOUSE_STATE_BY_KEY = {
    unicodedata.normalize('NFD', state)
    .encode('ascii', 'ignore')
    .decode('ascii')
    .casefold(): state
    for state in (*WAREHOUSE_STATE_PROGRESS, 'No requerido')
}


def canonical_warehouse_state(value) -> str:
    """Normaliza estados históricos sin cambiar su contrato visible."""

    raw = str(value or 'Pendiente').strip()
    key = (
        unicodedata.normalize('NFD', raw)
        .encode('ascii', 'ignore')
        .decode('ascii')
        .casefold()
    )
    return _WAREHOUSE_STATE_BY_KEY.get(key, raw or 'Pendiente')


def _item_value(item, key, default=None):
    if isinstance(item, Mapping):
        return item.get(key, default)
    return getattr(item, key, default)


def _nonnegative_number(value) -> float:
    try:
        return max(float(value or 0), 0.0)
    except (TypeError, ValueError):
        return 0.0


def warehouse_progress_summary(items: Iterable) -> dict[str, float | int]:
    """Resume requerimientos con la semántica vigente de estados.

    ``No requerido`` se conserva en el conteo de registros, pero se excluye
    tanto del denominador como del numerador. El resto se pondera por cantidad:

    ``avance = Σ(cantidad × factor_estado) / Σ(cantidad_gestionable) × 100``.

    Los factores 0/25/50/75/100 describen el flujo actual. No representan
    inventario y podrán reemplazarse por requerimientos y movimientos en V5.
    """

    rows = list(items)
    counts = {
        'pending': 0,
        'in_purchase': 0,
        'purchased': 0,
        'not_purchased': 0,
        'available': 0,
        'dispatched': 0,
    }
    eligible_quantity = 0.0
    advanced_quantity = 0.0

    for item in rows:
        state = canonical_warehouse_state(
            _item_value(item, 'state', None) or
            _item_value(item, 'estado_suministro', None) or
            'Pendiente'
        )
        quantity = _nonnegative_number(
            _item_value(item, 'quantity', None)
            if _item_value(item, 'quantity', None) is not None
            else _item_value(item, 'cantidad', 0)
        )

        if state != 'No requerido':
            eligible_quantity += quantity
            advanced_quantity += (
                quantity * WAREHOUSE_STATE_PROGRESS.get(state, 0.0)
            )

        if state == 'Pendiente':
            counts['pending'] += 1
        elif state == 'En compra':
            counts['in_purchase'] += 1
        elif state == 'Comprado':
            counts['purchased'] += 1
        elif state == 'No comprado':
            counts['not_purchased'] += 1
        elif state == 'En almacén':
            counts['available'] += 1
        elif state == 'Despachado':
            counts['available'] += 1
            counts['dispatched'] += 1

    progress = (
        advanced_quantity / eligible_quantity * 100.0
        if eligible_quantity > 0
        else 0.0
    )
    return {
        'requirements': len(rows),
        **counts,
        'in_progress': counts['in_purchase'] + counts['purchased'],
        'eligible_quantity': eligible_quantity,
        'advanced_quantity': advanced_quantity,
        'progress': round(progress, 1),
    }


def warehouse_work_order_state(summary: Mapping) -> str:
    """Deriva la etiqueta de una OT sin inventar estados de inventario."""

    requirements = int(summary.get('requirements') or 0)
    progress = _nonnegative_number(summary.get('progress'))
    if requirements <= 0:
        return 'Sin pernería'
    if int(summary.get('not_purchased') or 0) > 0:
        return 'Con observaciones'
    if progress >= 99.95:
        return 'Completado'
    if progress > 0:
        return 'En proceso'
    return 'Pendiente'
