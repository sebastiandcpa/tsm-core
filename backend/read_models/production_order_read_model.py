"""Read model explícito para el workspace React de una OT de Producción."""

from __future__ import annotations

from collections import OrderedDict
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import joinedload, selectinload

from db_config import db
from models.catalogo_ot import CatalogoOT, OTOrigen
from models.produccion import (
    AvanceElementoProceso,
    AvanceElementoProcesoV5,
    ComponenteOT,
    PackingList,
    ProcesoProduccionV5,
    RutaProceso,
    RutaProduccion,
    RutaVersion,
    RutaVersionProceso,
)
from services.manual_ot_route_service import ManualOTRouteService
from services.production_metrics import PROCESS_DEFINITIONS, process_settings
from services.production_progress import (
    component_progress_integrity,
    component_production_progress,
    component_weight_kg,
    production_progress_summary,
    production_progress_summary_from_components,
)
from utils.schema_capabilities import get_schema_capabilities


PROCESS_BY_CODE = {
    code: {'name': name, 'field': field}
    for code, name, field, _weight, _color in PROCESS_DEFINITIONS
}


def _date(value):
    return value.isoformat() if value is not None else None


def _number(value):
    return float(value) if value is not None else None


def _percent(completed, quantity):
    """Avance en porcentaje con un decimal, calculado en ``Decimal``.

    Antes se dividía en ``float`` y se redondeaba con ``round``, que redondea
    al par y arrastra el error binario: el mismo avance podía mostrarse con
    una décima distinta que en el resto de pantallas (TSM-MES-001).
    """
    if completed is None or not quantity:
        return None
    ratio = Decimal(str(completed)) / Decimal(str(quantity))
    ratio = max(Decimal(0), min(ratio, Decimal(1)))
    return float((ratio * 100).quantize(Decimal('0.1'), rounding=ROUND_HALF_UP))


def _legacy_route_weights(component):
    return {
        step.proceso_id: _number(step.peso)
        for step in (component.ruta.procesos if component.ruta else ())
    }


def _component_processes(
    component, work_order, configured_steps=None, progress_metadata=None,
):
    configured = {
        step['process_id']: step for step in (configured_steps or ())
    }
    legacy_weights = _legacy_route_weights(component)
    metadata = progress_metadata or {}
    normalized = sorted(
        (
            row for row in (component.avances_proceso or ())
            if bool(row.aplica)
        ),
        key=lambda row: row.orden,
    )
    if normalized:
        normalized_by_process = {row.proceso_id: row for row in normalized}
        expected_steps = list(configured.values())
        if not expected_steps and component.ruta:
            expected_steps = [
                {
                    'process_id': step.proceso_id,
                    'code': str(step.proceso.codigo).lower(),
                    'name': step.proceso.nombre,
                    'order': step.orden,
                    'weight': _number(step.peso),
                }
                for step in component.ruta.procesos
                if bool(getattr(step.proceso, 'cuenta_avance_fisico', True))
            ]
        if not expected_steps:
            integrity = component_progress_integrity(component)
            normalized_by_code = {
                str(row.proceso.codigo).lower(): row for row in normalized
            }
            configured_weights, _active = process_settings(work_order)
            canonical_order = {
                code: index
                for index, (code, *_rest) in enumerate(PROCESS_DEFINITIONS)
            }
            expected_steps = [
                {
                    'process_id': (
                        normalized_by_code[code].proceso_id
                        if code in normalized_by_code else None
                    ),
                    'code': code,
                    'name': (
                        normalized_by_code[code].proceso.nombre
                        if code in normalized_by_code
                        else PROCESS_BY_CODE.get(code, {}).get('name', code.upper())
                    ),
                    'order': (
                        normalized_by_code[code].orden
                        if code in normalized_by_code
                        else canonical_order.get(code, 999)
                    ),
                    'weight': configured_weights.get(code),
                }
                for code in integrity['expected_processes']
            ]

        processes = []
        expected_process_ids = set()
        for step in sorted(expected_steps, key=lambda item: item['order']):
            process_id = step['process_id']
            expected_process_ids.add(process_id)
            row = normalized_by_process.get(process_id)
            completed = row.cantidad_completada if row is not None else None
            processes.append({
                'progress_id': row.id if row is not None else None,
                'process_id': process_id,
                'code': step['code'],
                'name': step['name'],
                'order': step['order'],
                'weight': step.get('weight'),
                'state': (
                    metadata.get(row.id, {}).get('state', 'PENDIENTE')
                    if row is not None else 'PENDIENTE'
                ),
                'completed_quantity': completed,
                # The step applies by virtue of the route. No row/value means
                # pending work (0%), not N/A and not a missing denominator.
                'progress': _percent(completed, component.cantidad) or 0.0,
                'dates': {
                    'start': _date(row.fecha_inicio) if row is not None else None,
                    'end': _date(row.fecha_fin) if row is not None else None,
                },
            })
        for row in normalized:
            if row.proceso_id in expected_process_ids:
                continue
            processes.append({
                'progress_id': row.id,
                'process_id': row.proceso_id,
                'code': str(row.proceso.codigo).lower(),
                'name': row.proceso.nombre,
                'order': row.orden,
                'weight': legacy_weights.get(row.proceso_id),
                'state': metadata.get(row.id, {}).get('state', 'PENDIENTE'),
                'completed_quantity': row.cantidad_completada,
                'progress': _percent(row.cantidad_completada, component.cantidad) or 0.0,
                'dates': {
                    'start': _date(row.fecha_inicio),
                    'end': _date(row.fecha_fin),
                },
            })
        return sorted(processes, key=lambda item: item['order'])

    route_steps = component.ruta.procesos if component.ruta else ()
    if route_steps:
        process_codes = [
            (
                str(step.proceso.codigo).lower(),
                step.proceso.nombre,
                step.orden,
                _number(step.peso),
                step.proceso_id,
            )
            for step in route_steps
        ]
    else:
        _weights, active = process_settings(work_order)
        process_codes = [
            (code, values['name'], index, None, None)
            for index, (code, values) in enumerate(PROCESS_BY_CODE.items())
            if active.get(code, False)
        ]

    processes = []
    for code, name, order, weight, process_id in process_codes:
        field = PROCESS_BY_CODE.get(code, {}).get('field')
        completed = getattr(component, field, None) if field else None
        explicit_na = completed == -1
        processes.append({
            'progress_id': None,
            'process_id': process_id,
            'code': code,
            'name': name,
            'order': order,
            'weight': weight,
            'state': 'OMITIDO' if explicit_na else 'PENDIENTE',
            'completed_quantity': None if explicit_na else completed,
            'progress': (
                None if explicit_na
                else (_percent(completed, component.cantidad) or 0.0)
            ),
            'dates': {'start': None, 'end': None},
        })
    return processes


def _component_payload(
    component, work_order, configured_steps=None, progress_metadata=None,
):
    processes = _component_processes(
        component, work_order, configured_steps, progress_metadata
    )
    return {
        'id': component.id,
        'code': component.marca,
        'description': component.descripcion,
        'quantity': component.cantidad,
        'unit': component.unidad,
        'profile': component.perfil,
        'material': component.material,
        'length_mm': _number(component.longitud_mm),
        'unit_weight_kg': _number(component.peso_unitario_kg),
        'total_weight_kg': component_weight_kg(component),
        'route': (
            {
                'id': component.ruta.id,
                'code': component.ruta.codigo,
                'name': component.ruta.nombre,
            }
            if component.ruta else None
        ),
        'dates': {
            'start': _date(component.fecha_inicio_real),
            'end': _date(component.fecha_termino_real),
        },
        'progress': round(component_production_progress(component, work_order), 1),
        'processes': processes,
    }


def _process_columns(rows):
    columns: OrderedDict[str, dict[str, Any]] = OrderedDict()
    for row in rows:
        for process in row['processes']:
            columns.setdefault(process['code'], {
                'code': process['code'],
                'name': process['name'],
            })
    return list(columns.values())


def _route_payload(rows):
    routes: OrderedDict[int, dict[str, Any]] = OrderedDict()
    for row in rows:
        route = row['route']
        if route is None or route['id'] in routes:
            continue
        routes[route['id']] = {
            **route,
            'processes': [
                {
                    'process_id': process.get('process_id'),
                    'code': process['code'],
                    'name': process['name'],
                    'order': process['order'],
                    'weight': process.get('weight'),
                }
                for process in row['processes']
            ],
        }
    return list(routes.values())


def _step_payload(step):
    return {
        'id': step.id,
        'process_id': step.proceso_id,
        'code': str(step.proceso.codigo).lower(),
        'name': step.proceso.nombre,
        'order': step.orden,
        'weight': _number(step.peso),
    }


def _version_payload(version):
    if version is None:
        return None
    steps = [_step_payload(step) for step in sorted(version.pasos, key=lambda row: row.orden)]
    return {
        'id': version.id,
        'number': version.numero_version,
        'state': version.estado,
        'total_weight': round(sum(step['weight'] or 0 for step in steps), 2),
        'steps': steps,
    }


def _manual_route_configuration(
    order_id, legacy_routes, legacy_executable, route, versions,
    manual_supported,
):
    active = next(
        (version for version in versions if version.estado == 'PUBLICADA' and version.es_actual),
        None,
    )
    draft = next((version for version in versions if version.estado == 'BORRADOR'), None)
    active_payload = _version_payload(active)
    draft_payload = _version_payload(draft)
    locked, lock_reason = ManualOTRouteService.lock_state(order_id)
    catalog = (
        ProcesoProduccionV5.query
        .filter(
            ProcesoProduccionV5.activo.is_(True),
            ProcesoProduccionV5.cuenta_avance_fisico.is_(True),
        )
        .order_by(ProcesoProduccionV5.orden, ProcesoProduccionV5.id)
        .all()
        if manual_supported else []
    )
    if not manual_supported:
        locked = True
        lock_reason = 'La edición manual de rutas requiere la migración 20260907_0028.'

    if route is not None:
        display = active_payload or draft_payload
        state = 'ACTIVE' if active_payload else 'DRAFT'
        return {
            'mode': 'MANUAL',
            'schema_ready': manual_supported,
            'state': state,
            'route_id': route.id,
            'code': route.codigo,
            'name': route.nombre,
            'steps': display['steps'] if display else [],
            'total_weight': display['total_weight'] if display else 0,
            'active_version': active_payload,
            'draft_version': draft_payload,
            'active_route_code': route.codigo if active_payload else None,
            'executable': active_payload is not None,
            'locked': locked,
            'lock_reason': lock_reason,
            'catalog': [
                {
                    'id': process.id,
                    'code': str(process.codigo).lower(),
                    'name': process.nombre,
                }
                for process in catalog
            ],
        }

    legacy_steps = legacy_routes[0]['processes'] if len(legacy_routes) == 1 else []
    return {
        'mode': 'LEGACY' if legacy_routes else 'UNCONFIGURED',
        'schema_ready': manual_supported,
        'state': 'LEGACY' if legacy_routes else 'UNCONFIGURED',
        'route_id': None,
        'code': legacy_routes[0]['code'] if len(legacy_routes) == 1 else None,
        'name': (
            legacy_routes[0]['name']
            if len(legacy_routes) == 1
            else ('Configuración heredada múltiple' if legacy_routes else 'Sin ruta configurada')
        ),
        'steps': legacy_steps,
        'total_weight': round(sum(step.get('weight') or 0 for step in legacy_steps), 2),
        'active_version': None,
        'draft_version': None,
        'active_route_code': legacy_routes[0]['code'] if len(legacy_routes) == 1 else None,
        'executable': legacy_executable,
        'locked': locked,
        'lock_reason': lock_reason,
        'catalog': [
            {
                'id': process.id,
                'code': str(process.codigo).lower(),
                'name': process.nombre,
            }
            for process in catalog
        ],
    }


def get_production_order_workspace(order_id: int, packing_list_id: int | None = None):
    """Return presentation-only data for the React Production OT workspace."""

    work_order = db.session.get(CatalogoOT, order_id)
    if work_order is None or work_order.archivado:
        return None
    origin = db.session.get(OTOrigen, order_id) if get_schema_capabilities().supports_ot_origen else None

    packing_lists = db.session.execute(
        select(PackingList)
        .where(PackingList.ot_id == order_id, PackingList.archivado.is_(False))
        .options(
            selectinload(PackingList.componentes)
            .selectinload(ComponenteOT.avances_proceso)
            .joinedload(AvanceElementoProceso.proceso),
            selectinload(PackingList.componentes)
            .joinedload(ComponenteOT.ruta)
            .selectinload(RutaProduccion.procesos)
            .joinedload(RutaProceso.proceso),
        )
        .order_by(PackingList.orden.asc(), PackingList.id.asc())
    ).scalars().unique().all()

    selected = None
    if packing_list_id is not None:
        selected = next((item for item in packing_lists if item.id == packing_list_id), None)
        if selected is None:
            return {'invalid_packing_list': True}
    elif packing_lists:
        selected = packing_lists[0]

    all_components = [
        component for packing_list in packing_lists for component in packing_list.componentes
    ]
    all_fabrication = [
        component for component in all_components
        if str(component.categoria or 'FABRICACION').strip().upper() == 'FABRICACION'
    ]
    packing_list_by_id = {item.id: item for item in packing_lists}
    progress_issues = []
    for component in all_fabrication:
        integrity = component_progress_integrity(component)
        missing_weight = component_weight_kg(component) is None
        missing_processes = integrity['missing_processes']
        if not (missing_weight or integrity['missing_route'] or missing_processes):
            continue
        component_packing_list = packing_list_by_id.get(component.pl_id)
        progress_issues.append({
            'component_id': component.id,
            'component_code': component.marca,
            'packing_list_id': component.pl_id,
            'packing_list_name': (
                component_packing_list.nombre if component_packing_list else None
            ),
            'missing_weight': missing_weight,
            'missing_route': integrity['missing_route'],
            'missing_processes': missing_processes,
        })
    # The active owned version is loaded once and reused for every selected
    # row; no per-component route lookup is introduced.
    schema = get_schema_capabilities()
    manual_supported = bool(
        getattr(schema, 'supports_manual_ot_routes', False)
    )
    route = (
        ManualOTRouteService.owned_route(order_id)
        if manual_supported else None
    )
    versions = []
    if route is not None:
        versions = db.session.execute(
            select(RutaVersion)
            .where(RutaVersion.ruta_id == route.id)
            .options(
                selectinload(RutaVersion.pasos)
                .joinedload(RutaVersionProceso.proceso)
            )
            .order_by(RutaVersion.numero_version.desc())
        ).scalars().unique().all()
    active_version = next(
        (version for version in versions if version.estado == 'PUBLICADA' and version.es_actual),
        None,
    )
    configured_steps = (
        [_step_payload(step) for step in active_version.pasos]
        if active_version is not None else None
    )
    fabrication = [
        component
        for component in (selected.componentes if selected else ())
        if str(component.categoria or 'FABRICACION').strip().upper() == 'FABRICACION'
    ]
    progress_metadata = {
        row.id: {
            'state': row.estado,
            'route_step_id': row.ruta_version_proceso_id,
        }
        for row in (
            AvanceElementoProcesoV5.query
            .join(
                ComponenteOT,
                ComponenteOT.id == AvanceElementoProcesoV5.componente_id,
            )
            .filter(
                ComponenteOT.pl_id.in_([packing.id for packing in packing_lists]),
                func.upper(func.coalesce(
                    ComponenteOT.categoria, 'FABRICACION'
                )) == 'FABRICACION',
            )
            .all()
            if packing_lists and schema.supports_v5_production_execution else []
        )
    }
    all_rows = [
        _component_payload(
            component, work_order, configured_steps, progress_metadata
        )
        for component in all_components
        if str(component.categoria or 'FABRICACION').strip().upper() == 'FABRICACION'
    ]
    selected_ids = {component.id for component in fabrication}
    rows = [row for row in all_rows if row['id'] in selected_ids]
    process_summaries = []
    for process in _process_columns(all_rows):
        weighted = total_weight = 0
        for row in all_rows:
            cell = next((cell for cell in row['processes'] if cell['code'] == process['code']), None)
            weight = row['total_weight_kg']
            if not cell or cell['progress'] is None or not weight or weight <= 0:
                continue
            weighted += cell['progress'] * weight
            total_weight += weight
        process_summaries.append({**process, 'progress': round(weighted / total_weight, 1) if total_weight else 0})
    overall = production_progress_summary(work_order, packing_lists)
    selected_summary = production_progress_summary_from_components(work_order, fabrication)
    routes = _route_payload(rows)
    route_configuration = _manual_route_configuration(
        order_id,
        routes,
        any(
            process.get('progress_id') is not None
            for row in rows
            for process in row['processes']
        ),
        route,
        versions,
        manual_supported,
    )

    return {
        'order': {
            'id': work_order.item,
            'number': work_order.ot,
            'client': work_order.cliente,
            'description': work_order.descripcion,
            'status': work_order.estado,
            'dates': {
                'start': _date(origin.doc_fecha_inicio if origin else work_order.fecha_iniciado),
                'end': _date(origin.comp_termino_original if origin else work_order.fecha_termino),
            },
            'site': selected.site if selected else None,
        },
        'summary': {
            'progress': round(overall['progress'], 1),
            'total_weight_kg': round(overall['total_weight_kg'], 2),
            'advanced_weight_kg': round(overall['advanced_weight_kg'], 2),
            'unweighted_components': overall['unweighted_components'],
            'integrity_issues': len(progress_issues),
            'packing_lists': len(packing_lists),
            'fabrication_items': sum(
                1 for item in all_components
                if str(item.categoria or 'FABRICACION').strip().upper() == 'FABRICACION'
            ),
            'supply_items': sum(
                1 for item in all_components
                if str(item.categoria or 'FABRICACION').strip().upper() != 'FABRICACION'
            ),
        },
        'packing_lists': [
            {
                'id': item.id,
                'name': item.nombre,
                'site': item.site,
                'order': item.orden,
                'version': item.version,
                'component_count': len(item.componentes),
            }
            for item in packing_lists
        ],
        'selected_packing_list': (
            {
                'id': selected.id,
                'name': selected.nombre,
                'site': selected.site,
                'progress': round(selected_summary['progress'], 1),
                'total_weight_kg': round(selected_summary['total_weight_kg'], 2),
                'advanced_weight_kg': round(selected_summary['advanced_weight_kg'], 2),
            }
            if selected else None
        ),
        'routes': routes,
        'route_configuration': route_configuration,
        'process_columns': _process_columns(rows),
        'process_summaries': process_summaries,
        'components': rows,
        # This list intentionally covers every active Packing List, not only
        # the selected one. Otherwise a clean-looking lot could hide elements
        # excluded from the OT denominator elsewhere in the same order.
        'progress_issues': progress_issues,
        'legacy_routes': {
            'workspace': f'/produccion/{work_order.item}',
            'tracking': f'/seguimiento/ot/{work_order.ot}',
            'reports': f'/reporte/seleccionar/{work_order.item}',
        },
    }
