"""Read model explícito para el workspace React de una OT de Producción."""

from __future__ import annotations

from collections import OrderedDict
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import joinedload, selectinload

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import (
    AvanceElementoProceso,
    ComponenteOT,
    PackingList,
    RutaProceso,
    RutaProduccion,
)
from services.production_metrics import PROCESS_DEFINITIONS, process_settings
from services.production_progress import (
    component_production_progress,
    component_weight_kg,
    production_progress_summary,
    production_progress_summary_from_components,
)


PROCESS_BY_CODE = {
    code: {'name': name, 'field': field}
    for code, name, field, _weight, _color in PROCESS_DEFINITIONS
}


def _date(value):
    return value.isoformat() if value is not None else None


def _number(value):
    return float(value) if value is not None else None


def _percent(completed, quantity):
    if completed is None or not quantity:
        return None
    return round(max(0.0, min(float(completed) / float(quantity), 1.0)) * 100, 1)


def _component_processes(component, work_order):
    normalized = sorted(
        (
            row for row in (component.avances_proceso or ())
            if bool(row.aplica)
        ),
        key=lambda row: row.orden,
    )
    if normalized:
        return [
            {
                'progress_id': row.id,
                'code': str(row.proceso.codigo).lower(),
                'name': row.proceso.nombre,
                'order': row.orden,
                'completed_quantity': row.cantidad_completada,
                'progress': _percent(row.cantidad_completada, component.cantidad),
                'dates': {
                    'start': _date(row.fecha_inicio),
                    'end': _date(row.fecha_fin),
                },
            }
            for row in normalized
        ]

    route_steps = component.ruta.procesos if component.ruta else ()
    if route_steps:
        process_codes = [
            (str(step.proceso.codigo).lower(), step.proceso.nombre, step.orden)
            for step in route_steps
        ]
    else:
        _weights, active = process_settings(work_order)
        process_codes = [
            (code, values['name'], index)
            for index, (code, values) in enumerate(PROCESS_BY_CODE.items())
            if active.get(code, False)
        ]

    processes = []
    for code, name, order in process_codes:
        field = PROCESS_BY_CODE.get(code, {}).get('field')
        completed = getattr(component, field, None) if field else None
        processes.append({
            'progress_id': None,
            'code': code,
            'name': name,
            'order': order,
            'completed_quantity': completed,
            'progress': _percent(completed, component.cantidad),
            'dates': {'start': None, 'end': None},
        })
    return processes


def _component_payload(component, work_order):
    processes = _component_processes(component, work_order)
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
                {'code': process['code'], 'name': process['name']}
                for process in row['processes']
            ],
        }
    return list(routes.values())


def get_production_order_workspace(order_id: int, packing_list_id: int | None = None):
    """Return presentation-only data for the React Production OT workspace."""

    work_order = db.session.get(CatalogoOT, order_id)
    if work_order is None or work_order.archivado:
        return None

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

    fabrication = [
        component
        for component in (selected.componentes if selected else ())
        if str(component.categoria or 'FABRICACION').strip().upper() == 'FABRICACION'
    ]
    rows = [_component_payload(component, work_order) for component in fabrication]
    overall = production_progress_summary(work_order, packing_lists)
    selected_summary = production_progress_summary_from_components(work_order, fabrication)
    all_components = [
        component for packing_list in packing_lists for component in packing_list.componentes
    ]

    return {
        'order': {
            'id': work_order.item,
            'number': work_order.ot,
            'client': work_order.cliente,
            'description': work_order.descripcion,
            'status': work_order.estado,
            'dates': {
                'start': _date(work_order.fecha_iniciado),
                'end': _date(work_order.fecha_termino),
            },
            'site': selected.site if selected else None,
        },
        'summary': {
            'progress': round(overall['progress'], 1),
            'total_weight_kg': round(overall['total_weight_kg'], 2),
            'advanced_weight_kg': round(overall['advanced_weight_kg'], 2),
            'unweighted_components': overall['unweighted_components'],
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
        'routes': _route_payload(rows),
        'process_columns': _process_columns(rows),
        'components': rows,
        'legacy_routes': {
            'workspace': f'/produccion/{work_order.item}',
            'tracking': f'/seguimiento/ot/{work_order.ot}',
            'reports': f'/reporte/seleccionar/{work_order.item}',
        },
    }
