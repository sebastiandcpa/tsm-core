
from __future__ import annotations
from collections import defaultdict
from decimal import Decimal
import os
import threading
import time
import unicodedata
from flask import Blueprint, current_app, jsonify, redirect, request
from flask_login import current_user, login_required
from sqlalchemy import func, select
from sqlalchemy.orm import joinedload, lazyload, selectinload
from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import AvanceElementoProceso, BitacoraOT, ComponenteOT, MovimientoAlmacen, PackingList, RutaProceso, RutaProduccion
from utils.auth import permission_required
from utils.plant_time import plant_day
from utils.runtime_settings import local_operational_cache_allowed
from services.production_metrics import PROCESS_DEFINITIONS, clamped_ratio
from services.production_progress import component_production_progress, component_weight_kg, production_progress_summaries
from services.warehouse_progress import canonical_warehouse_state, warehouse_progress_summary, warehouse_work_order_state
mes_bp = Blueprint('mes_bp', __name__)
DASHBOARD_CACHE_TTL_SECONDS = max(1, int(os.environ.get('DASHBOARD_CACHE_TTL_SECONDS', '12')))
_dashboard_cache_lock = threading.Lock()
_dashboard_cache = {}

def invalidate_dashboard_cache():
    'Descarta snapshots operativos después de una mutación confirmada.'
    with _dashboard_cache_lock:
        _dashboard_cache.clear()
SUPPLY_STATES = ('Pendiente', 'No requerido', 'No comprado', 'En compra', 'Comprado', 'En almacén', 'Despachado')
COMING_MODULES = {'planeamiento': {'name': 'Planeamiento', 'icon': 'calendar_month', 'description': 'Programación de carga, prioridades, fechas planificadas y comparación del plan contra el avance real.', 'dependencies': ('Producción estable', 'Fechas por proceso', 'Capacidad de planta')}, 'calidad': {'name': 'Calidad', 'icon': 'verified_user', 'description': 'Liberaciones, inspecciones, observaciones, certificados y trazabilidad de conformidad por elemento.', 'dependencies': ('Rutas productivas', 'Liberación por proceso', 'Documentos')}, 'logistica': {'name': 'Logística', 'icon': 'local_shipping', 'description': 'Programación de despachos, guías, transporte y confirmación de salida por OT y site.', 'dependencies': ('Almacén', 'Piezas terminadas', 'Documentación de salida')}, 'comercial': {'name': 'Comercial', 'icon': 'groups', 'description': 'Consulta ejecutiva orientada al cliente, hitos publicados y estado resumido de cada orden.', 'dependencies': ('Dashboard confiable', 'Contenido publicable', 'Portal externo')}, 'reportes': {'name': 'Reportes', 'icon': 'bar_chart', 'description': 'Reportes operativos y ejecutivos construidos desde la misma fuente de datos del MES.', 'dependencies': ('Producción V2', 'Almacén', 'Indicadores validados')}}

def _as_float(value):
    if (value is None):
        return 0.0
    if isinstance(value, Decimal):
        return float(value)
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0

def _normalized_text(value):
    """Minúsculas sin acentos y sin espacios redundantes.

    Es la misma normalización que ya aplica el buscador de Seguimiento
    (`read_models.production_read_model._normalized`), extraída aquí para que
    el buscador de almacén no traiga una tercera variante propia.
    """
    text = ' '.join(str((value or '')).strip().split()).casefold()
    return ''.join((character for character in unicodedata.normalize('NFKD', text) if (not unicodedata.combining(character))))

def _normalized_state(value):
    'Normalize catalog states before using them in operational metrics.'
    return _normalized_text(value)

def _is_finished_state(value):
    return (_normalized_state(value) in {'terminado', 'terminada', 'completado', 'completada', 'finalizado', 'finalizada', 'despachado'})

def _is_in_progress_state(value):
    return (_normalized_state(value) == 'en proceso')

def _process_ratios(component):
    'Return normalized process ratios, falling back to the legacy columns.'
    normalized = {row.proceso.codigo: clamped_ratio(row.cantidad_completada, component.cantidad) for row in component.avances_proceso if (row.aplica and (row.proceso is not None))}
    if normalized:
        return normalized
    return {code: clamped_ratio(getattr(component, field), component.cantidad) for (code, _label, field, _weight, _color) in PROCESS_DEFINITIONS if (getattr(component, field, (- 1)) != (- 1))}

def _production_snapshot(*, in_progress_only=False, order_ids=None):
    """Build the production snapshot, optionally for a subset of OTs.

    ``order_ids`` exists so a paginated caller can pay for its own page
    instead of the whole catalog. The aggregation below is unchanged; only
    the set of work orders it starts from is narrowed, so a scoped call and
    a full call always agree on any OT they share.
    """
    query = CatalogoOT.query.filter_by(archivado=False)
    if order_ids is not None:
        order_ids = tuple(dict.fromkeys(order_ids))
        if not order_ids:
            return {'work_orders': [], 'work_order_summaries': [], 'packing_lists': [], 'processes': [], 'supplies': [], 'pending_galvanizing_kg': 0.0, 'dispatched_kg': 0.0}
        query = query.filter(CatalogoOT.item.in_(order_ids))
    work_orders = query.order_by(CatalogoOT.item.desc()).all()
    if in_progress_only:
        work_orders = [work_order for work_order in work_orders if _is_in_progress_state(work_order.estado)]
    work_order_by_id = {work_order.item: work_order for work_order in work_orders}
    from services.simple_production import summary_map
    simple_orders = summary_map(list(work_order_by_id))
    packing_lists = []
    if work_order_by_id:
        packing_lists = db.session.execute(select(PackingList).where(PackingList.archivado.is_(False), PackingList.ot_id.in_(tuple(work_order_by_id))).options(joinedload(PackingList.ot_rel), selectinload(PackingList.componentes).selectinload(ComponenteOT.avances_proceso).joinedload(AvanceElementoProceso.proceso), selectinload(PackingList.componentes).joinedload(ComponenteOT.ruta).selectinload(RutaProduccion.procesos).joinedload(RutaProceso.proceso)).order_by(PackingList.ot_id.desc(), PackingList.orden.asc())).scalars().unique().all()
    ot_metrics = defaultdict((lambda : {'packing_lists': 0, 'weight_kg': 0.0, 'advanced_kg': 0.0, 'fabrication_items': 0, 'supply_items': 0, 'routes': set(), 'sites': set(), 'processes': defaultdict((lambda : {'total_kg': 0.0, 'advanced_kg': 0.0}))}))
    completed_items = defaultdict(int)
    process_metrics = defaultdict((lambda : {'total_kg': 0.0, 'advanced_kg': 0.0}))
    supplies = []
    pending_galvanizing_kg = 0.0
    dispatched_kg = 0.0
    for packing_list in packing_lists:
        metrics = ot_metrics[packing_list.ot_id]
        metrics['packing_lists'] += 1
        if packing_list.site:
            metrics['sites'].add(packing_list.site)
        work_order = work_order_by_id.get(packing_list.ot_id)
        if (work_order is None):
            continue
        for component in packing_list.componentes:
            category = str((component.categoria or 'FABRICACION')).upper()
            if (category != 'FABRICACION'):
                metrics['supply_items'] += 1
                supplies.append({'id': component.id, 'ot_id': work_order.item, 'ot': work_order.ot, 'cliente': work_order.cliente, 'pl': packing_list.nombre, 'site': (packing_list.site or 'Sin site'), 'code': component.marca, 'category': category, 'subcategory': (component.subcategoria or category.title()), 'description': (component.descripcion or '-'), 'quantity': _as_float(component.cantidad), 'unit': (component.unidad or 'UND'), 'weight_kg': (component_weight_kg(component) or 0.0), 'state': (component.estado_suministro or 'Pendiente'), 'pl_version': int((packing_list.version or 1))})
                continue
            metrics['fabrication_items'] += 1
            weight = (component_weight_kg(component) or 0.0)
            progress = component_production_progress(component, work_order)
            if progress >= 99.95:
                completed_items[work_order.item] += 1
            metrics['weight_kg'] += weight
            metrics['advanced_kg'] += ((weight * progress) / 100.0)
            if (component.ruta is not None):
                metrics['routes'].add(component.ruta.nombre)
            ratios = _process_ratios(component)
            for (process_code, ratio) in ratios.items():
                process_metrics[process_code]['total_kg'] += weight
                metrics['processes'][process_code]['total_kg'] += weight
                if (ratio is not None):
                    process_metrics[process_code]['advanced_kg'] += (weight * ratio)
                    metrics['processes'][process_code]['advanced_kg'] += (weight * ratio)
            release_ratio = (ratios.get('lib') or 0.0)
            galvanizing_ratio = (ratios.get('gal') or 0.0)
            pending_galvanizing_kg += (weight * max((release_ratio - galvanizing_ratio), 0.0))
            dispatched_kg += (weight * (ratios.get('des') or 0.0))
    summaries = []
    for work_order in work_orders:
        metrics = ot_metrics[work_order.item]
        weight = metrics['weight_kg']
        advanced = metrics['advanced_kg']
        process_progress = []
        for (code, label, _field, _weight, _color) in PROCESS_DEFINITIONS:
            values = metrics['processes'][code]
            process_total = values['total_kg']
            if (process_total <= 0):
                continue
            process_progress.append({'code': code, 'name': label, 'progress': ((values['advanced_kg'] / process_total) * 100.0)})
        summaries.append({'id': work_order.item, 'ot': work_order.ot, 'cliente': work_order.cliente, 'description': (work_order.descripcion or '-'), 'state': work_order.estado, 'start': work_order.fecha_iniciado, 'end': work_order.fecha_termino, 'packing_lists': metrics['packing_lists'], 'sites': sorted(metrics['sites']), 'weight_kg': weight, 'advanced_kg': advanced, 'progress': (((advanced / weight) * 100.0) if (weight > 0) else 0.0), 'fabrication_items': metrics['fabrication_items'], 'supply_items': metrics['supply_items'], 'routes': sorted(metrics['routes']), 'processes': process_progress})
    for row in summaries:
        row['completed_items'] = completed_items[row['id']]
        row['production_mode'] = 'SIMPLE' if row['id'] in simple_orders else 'DETAILED'
        row['simple_summary'] = simple_orders.get(row['id'])
    process_catalog = {code: label for (code, label, _field, _weight, _color) in PROCESS_DEFINITIONS}
    processes = []
    for (code, label, _field, _weight, _color) in PROCESS_DEFINITIONS:
        values = process_metrics[code]
        total = values['total_kg']
        if (total <= 0):
            continue
        processes.append({'code': code, 'name': process_catalog.get(code, label), 'total_kg': total, 'advanced_kg': values['advanced_kg'], 'progress': (((values['advanced_kg'] / total) * 100.0) if (total > 0) else 0.0)})
    return {'work_orders': work_orders, 'work_order_summaries': summaries, 'packing_lists': packing_lists, 'processes': processes, 'supplies': supplies, 'pending_galvanizing_kg': pending_galvanizing_kg, 'dispatched_kg': dispatched_kg}

def _dashboard_context(snapshot):
    today = plant_day()
    summaries = snapshot['work_order_summaries']
    active = [row for row in summaries if _is_in_progress_state(row['state'])]
    active_with_production = [row for row in active if (row['weight_kg'] > 0)]
    total_weight = sum((row['weight_kg'] for row in active_with_production))
    advanced_weight = sum((row['advanced_kg'] for row in active_with_production))
    delayed = [row for row in active if ((row['end'] is not None) and (row['end'] < today))]
    supplies_by_ot = {}
    for item in snapshot['supplies']:
        supply = supplies_by_ot.setdefault(item['ot_id'], {'ot_id': item['ot_id'], 'ot': item['ot'], 'cliente': item['cliente'], 'requirements': 0, 'quantity': 0.0, 'pending': 0, 'in_purchase': 0, 'purchased': 0, 'available': 0, 'not_purchased': 0, 'dispatched': 0})
        supply['requirements'] += 1
        supply['quantity'] += item['quantity']
        state = item['state']
        if (state == 'Pendiente'):
            supply['pending'] += 1
        elif (state == 'En compra'):
            supply['in_purchase'] += 1
        elif (state == 'Comprado'):
            supply['purchased'] += 1
        elif (state == 'En almacén'):
            supply['available'] += 1
        elif (state == 'No comprado'):
            supply['not_purchased'] += 1
        elif (state == 'Despachado'):
            supply['dispatched'] += 1
            supply['available'] += 1
    supply_pending = sum(((row['pending'] + row['in_purchase']) for row in supplies_by_ot.values()))
    alerts = []
    for row in delayed[:3]:
        alerts.append({'level': 'high', 'title': f"{row['ot']} fuera de fecha", 'detail': f"Término registrado: {row['end'].strftime('%d/%m/%Y')}"})
    for item in (item for item in snapshot['supplies'] if (item['state'] == 'No comprado')):
        alerts.append({'level': 'high', 'title': f"{item['ot']}: material no comprado", 'detail': f"{item['code']} · {item['description']}"})
        if (sum(((alert['level'] == 'high') for alert in alerts)) >= 4):
            break
    if (snapshot['pending_galvanizing_kg'] > 0):
        alerts.append({'level': 'medium', 'title': 'Peso liberado pendiente de galvanizado', 'detail': f"{snapshot['pending_galvanizing_kg']:,.1f} kg"})
    if supply_pending:
        alerts.append({'level': 'medium', 'title': 'Requerimientos de abastecimiento pendientes', 'detail': f'{supply_pending} ítems pendientes o en compra'})
    missing_packing_lists = sum((row['packing_lists'] == 0 and row.get('production_mode') != 'SIMPLE') for row in active)
    if missing_packing_lists:
        alerts.append({'level': 'low', 'title': 'OT sin Packing List importado', 'detail': f'{missing_packing_lists} órdenes todavía no alimentan producción'})
    return {'kpis': {'active_orders': len(active), 'total_weight_kg': total_weight, 'advanced_weight_kg': advanced_weight, 'physical_progress': (((advanced_weight / total_weight) * 100.0) if (total_weight > 0) else 0.0), 'delayed_orders': len(delayed), 'pending_galvanizing_kg': snapshot['pending_galvanizing_kg'], 'dispatched_kg': snapshot['dispatched_kg']}, 'orders': active[:12], 'processes': active[:12], 'supplies': list(supplies_by_ot.values())[:12], 'alerts': alerts[:8]}

def _dashboard_catalog_summary():
    'Return the fast, catalog-only part of the Dashboard.'
    today = plant_day()
    work_orders = CatalogoOT.query.filter_by(archivado=False).order_by(CatalogoOT.item.desc()).all()
    active = [work_order for work_order in work_orders if _is_in_progress_state(work_order.estado)]
    delayed = [work_order for work_order in active if ((work_order.fecha_termino is not None) and (work_order.fecha_termino < today))]
    return {'active_orders': len(active), 'delayed_orders': len(delayed)}

def _dashboard_operations_payload(dashboard):
    return {'kpis': {'physical_progress': dashboard['kpis']['physical_progress'], 'total_weight_kg': dashboard['kpis']['total_weight_kg'], 'advanced_weight_kg': dashboard['kpis']['advanced_weight_kg'], 'pending_galvanizing_kg': dashboard['kpis']['pending_galvanizing_kg'], 'dispatched_kg': dashboard['kpis']['dispatched_kg']}, 'orders': [{key: row[key] for key in ('id', 'ot', 'cliente', 'description', 'state', 'packing_lists', 'progress', 'advanced_kg', 'weight_kg')} for row in dashboard['orders']], 'processes': [{'id': row['id'], 'ot': row['ot'], 'cliente': row['cliente'], 'progress': row['progress'], 'processes': row['processes']} for row in dashboard['processes']], 'supplies': [dict(row) for row in dashboard['supplies']], 'alerts': dashboard['alerts']}

def _cached_dashboard_value(key, builder):
    'Evita repetir las consultas pesadas para cada usuario del panel.'
    if current_app.config.get('TESTING') or not local_operational_cache_allowed():
        return builder()
    now = time.monotonic()
    with _dashboard_cache_lock:
        cached = _dashboard_cache.get(key)
        if (cached and (cached['expires_at'] > now)):
            return cached['value']
        value = builder()
        _dashboard_cache[key] = {'expires_at': (time.monotonic() + DASHBOARD_CACHE_TTL_SECONDS), 'value': value}
        return value

def _build_dashboard_operations_payload():
    snapshot = _production_snapshot(in_progress_only=True)
    return _dashboard_operations_payload(_dashboard_context(snapshot))

def _is_warehouse_component():
    return (func.upper(func.coalesce(ComponenteOT.categoria, 'FABRICACION')) == 'PERNERIA')

def _warehouse_orders(order_ids=None):
    """Warehouse rows for every OT, or only for ``order_ids`` when given."""
    statement = select(CatalogoOT).where(CatalogoOT.archivado.is_(False))
    if order_ids is not None:
        order_ids = tuple(dict.fromkeys(order_ids))
        if not order_ids:
            return []
        statement = statement.where(CatalogoOT.item.in_(order_ids))
    work_orders = db.session.execute(statement.options(selectinload(CatalogoOT.packing_lists).selectinload(PackingList.componentes).selectinload(ComponenteOT.avances_proceso).joinedload(AvanceElementoProceso.proceso), selectinload(CatalogoOT.packing_lists).selectinload(PackingList.componentes).joinedload(ComponenteOT.ruta).selectinload(RutaProduccion.procesos).joinedload(RutaProceso.proceso)).order_by(CatalogoOT.item.desc())).scalars().unique().all()
    production_summaries = production_progress_summaries(work_orders)
    orders = []
    for work_order in work_orders:
        supplies = []
        supply_packing_lists = set()
        for packing_list in work_order.packing_lists:
            if packing_list.archivado:
                continue
            for component in packing_list.componentes:
                if (str((component.categoria or '')).upper() != 'PERNERIA'):
                    continue
                supplies.append(_warehouse_supply_payload(component, packing_list, work_order))
                supply_packing_lists.add(packing_list.id)
        warehouse_summary = warehouse_progress_summary(supplies)
        production_summary = production_summaries.get(work_order.item, {})
        orders.append({'ot_id': work_order.item, 'ot': work_order.ot, 'cliente': work_order.cliente, 'description': (work_order.descripcion or '-'), 'start': work_order.fecha_iniciado, 'end': work_order.fecha_termino, 'ot_state': work_order.estado, **warehouse_summary, 'packing_lists': len(supply_packing_lists), 'production_progress': round(_as_float(production_summary.get('progress')), 1), 'warehouse_state': warehouse_work_order_state(warehouse_summary)})
    return orders

#: Tamaño de página del catálogo de almacén, alineado con el resto de listados.
WAREHOUSE_PAGE_SIZE = 25
WAREHOUSE_MAX_PAGE_SIZE = 100


def _warehouse_catalog_rows():
    """Fila de almacén de cada OT SIN calcular el avance de producción.

    `_warehouse_orders` carga, por cada OT del catálogo, sus Packing Lists,
    todos sus componentes, todas sus filas de avance y las rutas: sólo los
    avances son varios miles de filas, y se hidratan enteros para acabar
    mostrando un porcentaje por OT.

    El estado de almacén, sus contadores y el buscador no dependen de nada de
    eso: salen de los componentes de PERNERÍA. Esta función carga únicamente
    eso —dos sentencias, sin avances y sin rutas—, de modo que los totales y
    los contadores por estado se siguen calculando sobre el catálogo COMPLETO
    y no sobre la página. El avance de producción se resuelve aparte, sólo
    para las OT que la página va a mostrar.
    """
    work_orders = db.session.execute(
        select(CatalogoOT)
        .where(CatalogoOT.archivado.is_(False))
        .order_by(CatalogoOT.item.desc())
    ).scalars().all()

    supplies_by_ot = defaultdict(list)
    packing_lists_by_ot = defaultdict(set)
    work_order_by_id = {work_order.item: work_order for work_order in work_orders}
    if work_order_by_id:
        rows = db.session.execute(
            select(ComponenteOT, PackingList)
            .join(PackingList, PackingList.id == ComponenteOT.pl_id)
            .where(
                PackingList.ot_id.in_(tuple(work_order_by_id)),
                PackingList.archivado.is_(False),
                _is_warehouse_component(),
            )
            # La ruta no participa en ninguna cifra de almacén.
            .options(lazyload(ComponenteOT.ruta))
        ).all()
        for component, packing_list in rows:
            work_order = work_order_by_id.get(packing_list.ot_id)
            if work_order is None:
                continue
            supplies_by_ot[packing_list.ot_id].append(
                _warehouse_supply_payload(component, packing_list, work_order)
            )
            packing_lists_by_ot[packing_list.ot_id].add(packing_list.id)

    catalog = []
    for work_order in work_orders:
        supplies = supplies_by_ot.get(work_order.item, [])
        warehouse_summary = warehouse_progress_summary(supplies)
        catalog.append({
            'ot_id': work_order.item,
            'ot': work_order.ot,
            'cliente': work_order.cliente,
            'description': (work_order.descripcion or '-'),
            'start': work_order.fecha_iniciado,
            'end': work_order.fecha_termino,
            'ot_state': work_order.estado,
            **warehouse_summary,
            'packing_lists': len(packing_lists_by_ot.get(work_order.item, ())),
            'warehouse_state': warehouse_work_order_state(warehouse_summary),
        })
    return catalog


def _warehouse_catalog_totals(rows):
    """Sumas del catálogo completo, las mismas que el cliente reducía en JS."""
    keys = ('requirements', 'pending', 'in_progress', 'available', 'not_purchased')
    return {key: sum(int(row.get(key) or 0) for row in rows) for key in keys}


def _warehouse_catalog_facets(rows):
    """Cuántas OT hay en cada estado de almacén, en TODO el catálogo.

    Es el contador de las pestañas. Contarlo sobre la página lo convertiría en
    una cifra distinta cada vez que alguien pasa de página, así que se calcula
    siempre sobre el catálogo entero, igual que hacía el cliente.
    """
    counts = defaultdict(int)
    for row in rows:
        counts[row['warehouse_state']] += 1
    return dict(counts)


def _warehouse_catalog_matches(row, needle):
    if not needle:
        return True
    haystack = ' '.join(str(row.get(key) or '') for key in ('ot', 'cliente', 'description'))
    return needle in _normalized_text(haystack)


def _warehouse_catalog(*, page=1, page_size=WAREHOUSE_PAGE_SIZE, search='', state=''):
    """Página del catálogo de almacén, con totales y facetas globales."""
    rows = _warehouse_catalog_rows()
    totals = _warehouse_catalog_totals(rows)
    facets = _warehouse_catalog_facets(rows)

    needle = _normalized_text(search)
    selected_state = str(state or '').strip()
    filtered = [
        row for row in rows
        if _warehouse_catalog_matches(row, needle)
        and (not selected_state or row['warehouse_state'] == selected_state)
    ]

    page = max(1, int(page or 1))
    page_size = min(WAREHOUSE_MAX_PAGE_SIZE, max(1, int(page_size or WAREHOUSE_PAGE_SIZE)))
    total = len(filtered)
    offset = (page - 1) * page_size
    visible = filtered[offset:offset + page_size]

    # El avance de producción es lo caro, y sólo se muestra en las filas
    # visibles: se calcula para ellas y para nadie más.
    progress = _warehouse_production_progress([row['ot_id'] for row in visible])
    for row in visible:
        row['production_progress'] = progress.get(row['ot_id'], 0.0)

    return {
        'data': visible,
        'meta': {
            'page': page,
            'page_size': page_size,
            'total': total,
            'total_pages': max(1, -(-total // page_size)),
            'catalog_total': len(rows),
        },
        'summary': totals,
        'facets': {'states': facets},
    }


def _warehouse_production_progress(order_ids):
    """Avance físico de producción de un puñado de OT, no del catálogo entero."""
    order_ids = tuple(dict.fromkeys(order_ids))
    if not order_ids:
        return {}
    work_orders = db.session.execute(
        select(CatalogoOT)
        .where(CatalogoOT.item.in_(order_ids))
        .options(
            selectinload(CatalogoOT.packing_lists)
            .selectinload(PackingList.componentes)
            .selectinload(ComponenteOT.avances_proceso)
            .joinedload(AvanceElementoProceso.proceso),
            selectinload(CatalogoOT.packing_lists)
            .selectinload(PackingList.componentes)
            .joinedload(ComponenteOT.ruta)
            .selectinload(RutaProduccion.procesos)
            .joinedload(RutaProceso.proceso),
        )
    ).scalars().unique().all()
    summaries = production_progress_summaries(work_orders)
    return {
        work_order.item: round(
            _as_float(summaries.get(work_order.item, {}).get('progress')), 1
        )
        for work_order in work_orders
    }


def _warehouse_supply_payload(component, packing_list, work_order):
    category = str((component.categoria or 'OTRO')).upper()
    state = canonical_warehouse_state(component.estado_suministro)
    if ((category == 'PERNERIA') and (state == 'No requerido')):
        state = 'Pendiente'
    return {'id': component.id, 'ot_id': work_order.item, 'ot': work_order.ot, 'cliente': work_order.cliente, 'pl_id': packing_list.id, 'pl': packing_list.nombre, 'site': (packing_list.site or 'Sin site'), 'code': component.marca, 'category': category, 'subcategory': (component.subcategoria or category.title()), 'description': (component.descripcion or '-'), 'quantity': _as_float(component.cantidad), 'unit': (component.unidad or 'UND'), 'weight_kg': (component_weight_kg(component) or 0.0), 'state': state, 'pl_version': int((packing_list.version or 1))}

def _warehouse_supplies(work_order, selected_state=''):
    statement = select(ComponenteOT, PackingList).join(PackingList, (PackingList.id == ComponenteOT.pl_id)).where((PackingList.ot_id == work_order.item), PackingList.archivado.is_(False), _is_warehouse_component()).options(lazyload(ComponenteOT.ruta)).order_by(PackingList.orden.asc(), ComponenteOT.fila_origen.asc().nullslast(), ComponenteOT.id.asc())
    return [_warehouse_supply_payload(component, packing_list, work_order) for (component, packing_list) in db.session.execute(statement).all()]

def _warehouse_kpis(rows):
    return warehouse_progress_summary(rows)

def _warehouse_catalog_kpis(orders):
    return {'total': len(orders), 'in_progress': sum(((0 < _as_float(row.get('progress')) < 99.95) for row in orders)), 'completed': sum((((_as_float(row.get('progress')) >= 99.95) and (int((row.get('requirements') or 0)) > 0)) for row in orders)), 'pending': sum(((_as_float(row.get('progress')) <= 0) for row in orders))}



@mes_bp.get('/api/mes/dashboard/resumen')
@login_required
@permission_required('dashboard.view')
def dashboard_summary():
    summary = _cached_dashboard_value('summary', _dashboard_catalog_summary)
    return jsonify({'success': True, **summary})

@mes_bp.get('/api/mes/dashboard/operacion')
@login_required
@permission_required('dashboard.view')
def dashboard_operations():
    payload = _cached_dashboard_value('operations', _build_dashboard_operations_payload)
    return jsonify({'success': True, **payload})

@mes_bp.put('/api/mes/almacen/componentes/<int:component_id>/estado')
@login_required
@permission_required('warehouse.movements.create')
def update_supply_state(component_id):
    data = (request.get_json(silent=True) or {})
    state = str((data.get('estado') or '')).strip()
    if (state not in SUPPLY_STATES):
        return (jsonify({'success': False, 'error': 'El estado no está permitido.'}), 400)
    component_pl_id = db.session.execute(select(ComponenteOT.pl_id).where((ComponenteOT.id == component_id))).scalar_one_or_none()
    if (component_pl_id is None):
        return (jsonify({'success': False, 'error': 'Requerimiento no encontrado.'}), 404)
    packing_list = db.session.get(PackingList, component_pl_id, with_for_update=True)
    if ((packing_list is None) or packing_list.archivado):
        return (jsonify({'success': False, 'error': 'Packing List no disponible.'}), 409)
    expected_version = data.get('expected_version')
    if (expected_version is not None):
        try:
            expected_version = int(expected_version)
        except (TypeError, ValueError):
            return (jsonify({'success': False, 'error': 'La versión enviada no es válida.'}), 400)
        if (expected_version != int((packing_list.version or 1))):
            db.session.rollback()
            return (jsonify({'success': False, 'error': 'Otra persona actualizó esta OT. Recarga Almacén.', 'current_version': packing_list.version}), 409)
    component = db.session.execute(select(ComponenteOT).where((ComponenteOT.id == component_id)).with_for_update(of=ComponenteOT)).scalar_one_or_none()
    if ((component is None) or (component.pl_id != packing_list.id) or (str((component.categoria or '')).upper() != 'PERNERIA')):
        return (jsonify({'success': False, 'error': 'Requerimiento no encontrado.'}), 404)
    previous = (component.estado_suministro or 'Pendiente')
    if (previous != state):
        component.estado_suministro = state
        packing_list.incrementar_version()
        db.session.add(MovimientoAlmacen(componente_id=component.id, packing_list_id=packing_list.id, ot_id=packing_list.ot_id, codigo=component.marca, descripcion=component.descripcion, cantidad=component.cantidad, unidad=(component.unidad or 'UND'), estado_anterior=previous, estado_nuevo=state, usuario_id=current_user.id, usuario_nombre=current_user.nombre))
        db.session.add(BitacoraOT(ot_id=packing_list.ot_id, usuario_id=current_user.id, usuario_nombre=current_user.nombre, mensaje=f'Actualizó abastecimiento de {component.marca}: {previous} → {state}.', tipo='audit'))
        db.session.commit()
        invalidate_dashboard_cache()
    work_order = db.session.get(CatalogoOT, packing_list.ot_id)
    warehouse_kpis = (_warehouse_kpis(_warehouse_supplies(work_order)) if (work_order is not None) else None)
    return jsonify({'success': True, 'estado': state, 'packing_list_version': packing_list.version, 'kpis': warehouse_kpis})
