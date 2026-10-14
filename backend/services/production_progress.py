"""Servicio unico para calcular el avance fisico de produccion de una OT.

La fuente primaria es ``avance_elemento_proceso``. Para cada componente se
calcula la suma de ``ratio_del_proceso * peso_del_proceso`` y se divide entre
la suma de los pesos físicos aplicables. Despacho (``des``) queda fuera porque
su catálogo lo marca como no físico; Liberación (``lib``) solo participa
cuando la OT posee una ruta manual que le asignó un peso explícito. El
ratio es ``cantidad_completada / cantidad`` limitado al intervalo ``[0, 1]``.

El peso de un proceso se toma primero de ``ruta_procesos.peso``. Cuando ese
valor es nulo, se usa ``procesos_produccion.peso_default``. Las columnas
``*_real`` y ``catalogo_ot.process_weights/active_processes`` se consultan
solo como compatibilidad temporal cuando el componente no tiene ninguna fila
normalizada aplicable; este fallback puede retirarse durante Database V5.

El avance de la OT es la media de los avances de sus componentes de
fabricacion ponderada por kg. Se usa ``peso_total_kg`` cuando es positivo; en
caso contrario, ``peso_unitario_kg * cantidad`` cuando el producto es
positivo. Un componente sin ninguno de esos pesos se excluye del denominador
y se contabiliza en ``unweighted_components``. Todos los Packing Lists no
archivados se combinan en una sola suma de kg. Si no hay kg validos, el
resultado es cero y nunca se divide entre cero.
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from decimal import Decimal, InvalidOperation
from typing import Any, TypedDict

from services.production_metrics import (
    PROCESS_DEFINITIONS, component_progress, process_settings,
)


class ProductionProgressSummary(TypedDict):
    """Resumen agregado y serializable del avance fisico de produccion."""

    progress: float
    total_weight_kg: float
    advanced_weight_kg: float
    unweighted_components: int


class ComponentProgressIntegrity(TypedDict):
    mode: str
    calculable: bool
    missing_route: bool
    expected_processes: list[str]
    missing_processes: list[str]


def _finite_float(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _finite_decimal(value: Any) -> Decimal | None:
    try:
        number = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return None
    return number if number.is_finite() else None


def _process_code(process: Any) -> str:
    return str(getattr(process, 'codigo', '') or '').strip().casefold()


def _process_weight(process: Any) -> Decimal:
    value = _finite_decimal(getattr(process, 'peso_default', None))
    return max(value or Decimal('0'), Decimal('0'))


def _route_process_weights(component: Any) -> dict[str, Decimal]:
    route = getattr(component, 'ruta', None)
    weights: dict[str, Decimal] = {}
    for step in getattr(route, 'procesos', None) or ():
        process = getattr(step, 'proceso', None)
        if not bool(getattr(process, 'cuenta_avance_fisico', True)):
            continue
        code = _process_code(process)
        if not code:
            continue
        configured = getattr(step, 'peso', None)
        value = (
            _process_weight(process)
            if configured is None
            else (_finite_decimal(configured) or Decimal('0'))
        )
        weights[code] = max(value, Decimal('0'))
    return weights


#: Key of the request-scoped V5 route cache stored on ``flask.g``.
_V5_CACHE_KEY = '_tsm_v5_route_process_weights'


def _v5_route_cache():
    """Return the per-request cache, or ``None`` outside a request.

    Resolving the frozen V5 route of one component used to cost two queries
    *per component*, which turned a 25-row Orders page into ~900 round trips.
    The underlying data is immutable configuration - only the offline backfill
    in ``services.production_backfill`` ever assigns ``ruta_version_id`` - so
    it is read once per request and shared by every component.
    """
    try:
        from flask import g, has_request_context
    except ImportError:  # pragma: no cover - Flask is a hard dependency
        return None
    if not has_request_context():
        return None
    cache = getattr(g, _V5_CACHE_KEY, None)
    if cache is None:
        cache = {'versions': None, 'by_component': None, 'manual': None}
        setattr(g, _V5_CACHE_KEY, cache)
    return cache


def reset_v5_route_cache():
    """Drop the request cache after a process that rewrites route versions."""
    try:
        from flask import g, has_request_context
    except ImportError:  # pragma: no cover - Flask is a hard dependency
        return
    if has_request_context() and hasattr(g, _V5_CACHE_KEY):
        delattr(g, _V5_CACHE_KEY)


def _load_v5_component_versions(component_ids):
    """Map only the components loaded for this request to frozen versions.

    Only ``id`` and ``ruta_version_id`` are read, and only for rows that
    actually carry a version, so the result stays small even when the
    component table does not.
    """
    from sqlalchemy import select

    from db_config import db
    from models.produccion import ComponenteOT

    table = ComponenteOT.__table__
    version_column = table.c.ruta_version_id
    result = dict.fromkeys(component_ids)
    for start in range(0, len(component_ids), 500):
        rows = db.session.execute(
            select(table.c.id, version_column).where(
                table.c.id.in_(component_ids[start:start + 500]), version_column.is_not(None),
            )
        ).all()
        result.update({component_id: version_id for component_id, version_id in rows})
    return result


def _load_v5_version_weights(version_ids):
    """Load route weights in bounded batches, never per component."""
    from models.produccion import RutaVersionProceso

    # ``RutaVersionProceso.proceso`` is already lazy='joined', so one statement
    # brings every step together with its process definition.
    by_version: dict[Any, dict[str, Decimal]] = {
        version_id: {} for version_id in version_ids
    }
    for start in range(0, len(version_ids), 500):
        steps = (
            RutaVersionProceso.query
            .filter(RutaVersionProceso.ruta_version_id.in_(version_ids[start:start + 500]))
            .order_by(RutaVersionProceso.ruta_version_id, RutaVersionProceso.orden)
            .all()
        )
        for step in steps:
            by_version[step.ruta_version_id].update(_step_weight(step))
    return by_version


def _load_v5_manual_versions(version_ids):
    """Return the subset of ``version_ids`` whose route is owned by one OT.

    Ownership lives in ``rutas_produccion.ot_id`` (migration 20260907_0028).
    It is read in bounded batches of the versions already in the request
    cache, so no per-component route lookup is introduced.
    """
    from sqlalchemy import select

    from db_config import db
    from models.produccion import RutaProduccionOT, RutaVersion
    from utils.schema_capabilities import get_schema_capabilities

    if not version_ids:
        return set()
    if not getattr(
        get_schema_capabilities(), 'supports_manual_ot_routes', False
    ):
        return set()
    result = set()
    for start in range(0, len(version_ids), 500):
        rows = db.session.execute(
            select(RutaVersion.id)
            .join(RutaProduccionOT, RutaProduccionOT.id == RutaVersion.ruta_id)
            .where(
                RutaVersion.id.in_(version_ids[start:start + 500]),
                RutaProduccionOT.ot_id.is_not(None),
            )
        ).scalars().all()
        result.update(rows)
    return result


def _step_weight(step) -> dict[str, Decimal]:
    """Return ``{code: weight}`` for one route-version step, or ``{}``."""
    process = step.proceso
    if not bool(getattr(process, 'cuenta_avance_fisico', True)):
        return {}
    code = _process_code(process)
    if not code:
        return {}
    configured = getattr(step, 'peso', None)
    value = (
        _process_weight(process)
        if configured is None
        else (_finite_decimal(configured) or Decimal('0'))
    )
    return {code: max(value, Decimal('0'))}


def _v5_route_process_weights(
    component: Any,
) -> tuple[dict[str, Decimal], bool] | None:
    """Return frozen V5 route weights when the active schema supports them.

    Imports stay local so the calculation helpers remain usable with plain
    test objects and without an application context.  ``None`` means that the
    compatibility path must keep using mutable V4 route configuration.

    The boolean says whether the frozen version belongs to a route owned by
    the OT: the only configuration in which an operator declared the quality
    weight explicitly.
    """
    component_id = getattr(component, 'id', None)
    if component_id is None:
        return None
    try:
        from db_config import db
        from models.produccion import (
            ComponenteOTV5,
            RutaVersionProceso,
        )
        from utils.schema_capabilities import get_schema_capabilities

        if not get_schema_capabilities().supports_v5_production_route_versions:
            return None

        cache = _v5_route_cache()
        if cache is not None:
            if cache['by_component'] is None:
                cache['by_component'] = {}
            if cache['versions'] is None:
                cache['versions'] = {}
            if cache['manual'] is None:
                cache['manual'] = set()
            # Eager-loaded page/workspace components are already in the
            # identity map. Batch them once, without scanning other OTs.
            if component_id not in cache['by_component']:
                from models.produccion import ComponenteOT
                loaded_ids = {row.id for row in db.session.identity_map.values()
                              if isinstance(row, ComponenteOT) and row.id is not None}
                missing_ids = (loaded_ids | {component_id}) - cache['by_component'].keys()
                additions = _load_v5_component_versions(sorted(missing_ids))
                cache['by_component'].update(additions)
                needed_versions = {value for value in additions.values() if value is not None} - cache['versions'].keys()
                if needed_versions:
                    cache['versions'].update(_load_v5_version_weights(sorted(needed_versions)))
                    cache['manual'].update(_load_v5_manual_versions(sorted(needed_versions)))
            version_id = cache['by_component'].get(component_id)
            if version_id is None:
                return None
            manual = version_id in cache['manual']
            weights = cache['versions'].get(version_id)
            return (dict(weights) if weights is not None else {}), manual

        component_v5 = db.session.get(ComponenteOTV5, component_id)
        if component_v5 is None or component_v5.ruta_version_id is None:
            return None
        steps = (
            RutaVersionProceso.query
            .filter_by(ruta_version_id=component_v5.ruta_version_id)
            .order_by(RutaVersionProceso.orden)
            .all()
        )
        manual = bool(_load_v5_manual_versions([component_v5.ruta_version_id]))
    except (ImportError, RuntimeError):
        return None

    weights: dict[str, Decimal] = {}
    for step in steps:
        process = step.proceso
        if not bool(getattr(process, 'cuenta_avance_fisico', True)):
            continue
        code = _process_code(process)
        if not code:
            continue
        configured = getattr(step, 'peso', None)
        value = (
            _process_weight(process)
            if configured is None
            else (_finite_decimal(configured) or Decimal('0'))
        )
        weights[code] = max(value, Decimal('0'))
    return weights, manual


def _completed_ratio(value: Any, quantity: Any) -> Decimal:
    completed = _finite_decimal(value)
    total = _finite_decimal(quantity)
    if completed is None or total is None or total <= 0:
        return Decimal('0')
    return max(Decimal('0'), min(completed / total, Decimal('1')))


def _component_work_order(component: Any, work_order: Any | None) -> Any | None:
    if work_order is not None:
        return work_order
    packing_list = getattr(component, 'packing_list', None)
    return getattr(packing_list, 'ot_rel', None)


def component_weight_kg(component: Any) -> float | None:
    """Return the component weight in kg, or ``None`` when no weight exists.

    ``peso_total_kg`` has priority when it is greater than zero. Otherwise the
    function uses ``peso_unitario_kg * cantidad`` only when both produce a
    positive total. It never estimates or substitutes a missing weight.
    """

    total_weight = _finite_float(getattr(component, 'peso_total_kg', None))
    if total_weight is not None and total_weight > 0:
        return total_weight

    unit_weight = _finite_float(getattr(component, 'peso_unitario_kg', None))
    quantity = _finite_float(getattr(component, 'cantidad', None))
    if unit_weight is None or unit_weight <= 0:
        return None
    if quantity is None or quantity <= 0:
        return None
    calculated = unit_weight * quantity
    return calculated if calculated > 0 else None


def _normalized_progress_context(component: Any):
    """Return rows and the authoritative physical route for one component."""
    rows = [
        row
        for row in (getattr(component, 'avances_proceso', None) or ())
        if bool(getattr(row, 'aplica', False))
    ]
    if not rows:
        return rows, {}, {}, False

    v5_route = _v5_route_process_weights(component)
    manual_route = bool(v5_route is not None and v5_route[1])
    route_weights = (
        v5_route[0] if v5_route is not None
        else _route_process_weights(component)
    )
    has_authoritative_route = bool(route_weights)
    # Plain objects keep the calculation helper usable outside SQLAlchemy.
    # For persisted legacy data without a frozen route, reconstruct the known
    # canonical steps so absent rows remain pending. Extensible custom steps
    # can only use the explicit rows, and are reported as missing a route.
    if not route_weights and getattr(component, 'id', None) is None:
        route_weights = {
            _process_code(row.proceso): _process_weight(row.proceso)
            for row in rows if getattr(row, 'proceso', None) is not None
        }
    elif not route_weights:
        work_order = _component_work_order(component, None)
        legacy_weights, active_processes = process_settings(work_order)
        row_processes = {
            _process_code(row.proceso): row.proceso
            for row in rows
            if getattr(row, 'proceso', None) is not None
        }
        canonical_codes = {item[0] for item in PROCESS_DEFINITIONS}
        if any(code not in canonical_codes for code in row_processes):
            # Extensible/custom processes have no legacy column from which a
            # missing route could be reconstructed. Keep their explicit rows
            # executable, while still reporting ``missing_route`` to callers.
            route_weights = {
                code: _process_weight(process)
                for code, process in sorted(
                    row_processes.items(),
                    key=lambda item: getattr(item[1], 'orden', 0),
                )
            }
        else:
            route_weights = {
                code: _finite_decimal(legacy_weights.get(code)) or Decimal('0')
                for code, _name, _field, _weight, _accent in PROCESS_DEFINITIONS
                if active_processes.get(code, False)
            }
    expected = {
        code: weight for code, weight in route_weights.items()
        if weight > Decimal('0')
        and code != 'des'
        and (code != 'lib' or manual_route)
    }
    by_code = {
        _process_code(row.proceso): row
        for row in rows
        if getattr(row, 'proceso', None) is not None
    }
    return rows, expected, by_code, has_authoritative_route


def component_progress_integrity(component: Any) -> ComponentProgressIntegrity:
    """Describe whether normalized progress covers its physical route."""
    rows, expected, by_code, has_route = _normalized_progress_context(component)
    if not rows:
        work_order = _component_work_order(component, None)
        weights, active_processes = process_settings(work_order)
        legacy_expected = [
            code
            for code, _name, _field, _weight, _accent in PROCESS_DEFINITIONS
            if code not in {'lib', 'des'}
            and active_processes.get(code, False)
            and (_finite_decimal(weights.get(code)) or Decimal('0')) > 0
        ]
        fields = {
            code: field
            for code, _name, field, _weight, _accent in PROCESS_DEFINITIONS
        }
        return {
            'mode': 'LEGACY', 'calculable': True, 'missing_route': False,
            'expected_processes': legacy_expected,
            'missing_processes': [
                code for code in legacy_expected
                if getattr(component, fields[code], None) is None
            ],
        }
    missing_route = not has_route
    missing = [code for code in expected if code not in by_code]
    return {
        'mode': 'NORMALIZED',
        'calculable': bool(expected),
        'missing_route': missing_route,
        'expected_processes': list(expected),
        'missing_processes': missing,
    }


def component_process_progress(
    component: Any,
    process_code: str,
    work_order: Any | None = None,
) -> float | None:
    """Return one process percentage, preserving N/A versus missing data.

    ``None`` means the process does not apply (or the persisted route is not
    calculable). A missing quantity in an applicable step is 0%, never absent.
    """
    code = str(process_code or '').strip().casefold()
    rows, expected, by_code, _has_route = _normalized_progress_context(component)
    if rows:
        if code not in expected:
            return None
        row = by_code.get(code)
        return float(
            _completed_ratio(
                getattr(row, 'cantidad_completada', None) if row else None,
                getattr(component, 'cantidad', None),
            ) * Decimal('100')
        )

    legacy_work_order = _component_work_order(component, work_order)
    _weights, active_processes = process_settings(legacy_work_order)
    if not active_processes.get(code, False):
        return None
    field = next(
        (field for key, _name, field, _weight, _accent in PROCESS_DEFINITIONS
         if key == code),
        None,
    )
    if field is None:
        return None
    value = getattr(component, field, None)
    if value == -1:
        return None
    return float(_completed_ratio(value, getattr(component, 'cantidad', None)) * Decimal('100'))


def component_production_progress(
    component: Any,
    work_order: Any | None = None,
) -> float:
    """Return one component's production progress as a percentage.

    Applicable normalized rows have absolute priority. Their ratios are
    weighted by the selected route and then by each process default. Only
    processes marked as physical participate; ``des`` is always excluded and
    ``lib`` only counts inside a manual route owned by the OT. Missing
    quantities contribute zero while their
    positive process weight remains in the denominator.

    Only when there is no applicable normalized row does the function call
    the isolated legacy calculation based on ``*_real`` together with the
    work order's ``process_weights`` and ``active_processes``.
    """

    applicable_rows, route_weights, rows_by_code, _has_route = (
        _normalized_progress_context(component)
    )
    if not applicable_rows:
        legacy_work_order = _component_work_order(component, work_order)
        weights, active_processes = process_settings(legacy_work_order)
        return component_progress(component, weights, active_processes)

    if not route_weights:
        return 0.0
    weighted_progress = Decimal('0')
    available_weight = sum(route_weights.values(), Decimal('0'))
    for code, weight in route_weights.items():
        row = rows_by_code.get(code)
        weighted_progress += weight * _completed_ratio(
            getattr(row, 'cantidad_completada', None) if row else None,
            getattr(component, 'cantidad', None),
        )

    if available_weight <= Decimal('0'):
        return 0.0
    return float(weighted_progress / available_weight * Decimal('100'))


def production_progress_summary(
    work_order: Any,
    packing_lists: Iterable[Any] | None = None,
) -> ProductionProgressSummary:
    """Return the kg-weighted production progress for one work order.

    All non-archived Packing Lists supplied by the caller, or already loaded
    through ``work_order.packing_lists``, are combined. Only components whose
    category is ``FABRICACION`` participate. A valid component contributes
    ``component_kg * component_progress / 100`` to advanced kg. Components
    without valid kg are excluded and counted; an empty denominator returns a
    safe all-zero summary.
    """

    lists = (
        packing_lists
        if packing_lists is not None
        else (getattr(work_order, 'packing_lists', None) or ())
    )
    components = (
        component
        for packing_list in lists
        if not bool(getattr(packing_list, 'archivado', False))
        for component in (getattr(packing_list, 'componentes', None) or ())
    )
    return production_progress_summary_from_components(work_order, components)


def production_progress_summary_from_components(
    work_order: Any,
    components: Iterable[Any],
) -> ProductionProgressSummary:
    """Return an OT summary from an already loaded, flattened component set.

    This query-free entry point lets dashboards and tracking reuse collections
    loaded with their own eager-loading strategy. Supply/perneria rows are
    ignored; fabrication components from any number of Packing Lists are
    combined with the same kg formula as :func:`production_progress_summary`.
    """

    total_weight = 0.0
    advanced_weight = 0.0
    unweighted_components = 0

    for component in components:
        category = str(
            getattr(component, 'categoria', None) or 'FABRICACION'
        ).strip().upper()
        if category != 'FABRICACION':
            continue

        weight = component_weight_kg(component)
        if weight is None:
            unweighted_components += 1
            continue
        progress = component_production_progress(component, work_order)
        total_weight += weight
        advanced_weight += weight * progress / 100.0

    progress = (
        advanced_weight / total_weight * 100.0
        if total_weight > 0
        else 0.0
    )
    return {
        'progress': progress,
        'total_weight_kg': total_weight,
        'advanced_weight_kg': advanced_weight,
        'unweighted_components': unweighted_components,
    }


def production_progress_summaries(
    work_orders: Iterable[Any],
) -> dict[Any, ProductionProgressSummary]:
    """Return loaded work-order summaries keyed by ``item``, ``id`` or OT."""

    summaries: dict[Any, ProductionProgressSummary] = {}
    for work_order in work_orders:
        key = getattr(work_order, 'item', None)
        if key is None:
            key = getattr(work_order, 'id', None)
        if key is None:
            key = getattr(work_order, 'ot', None)
        summaries[key] = production_progress_summary(work_order)
    return summaries
