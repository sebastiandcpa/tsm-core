"""Read model for the versioned Orders API.

This module deliberately sits between HTTP controllers and SQLAlchemy models.
It reuses the production and warehouse snapshots already used by the legacy
catalog instead of introducing a second progress formula for React.
"""

from __future__ import annotations

import datetime
import math
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import and_, case, func, or_, select

from db_config import db
from models.catalogo_ot import CatalogoOT
from utils.plant_time import plant_day


DEFAULT_PAGE_SIZE = 25
MAX_PAGE_SIZE = 100


# El catálogo se ordenaba por ``item`` (la PK), que no guarda relación con el
# número de OT: bastaba con que una OT se registrara fuera de secuencia para
# que apareciera 2026-0117, 2026-0097, 2026-0116.  El identificador de negocio
# es ``ot`` con formato AAAA-NNNN.
#
# No se ordena por el texto a secas: si algún año el correlativo pasa de cuatro
# dígitos, '2026-10000' quedaría por debajo de '2026-0999'.  Se ordena por año,
# luego por longitud y texto del correlativo sin ceros iniciales.
_ORDER_SEQUENCE = func.ltrim(func.substr(CatalogoOT.ot, 6), '0')
NATURAL_ORDER_BY = (
    func.substr(CatalogoOT.ot, 1, 4).desc(),
    func.length(_ORDER_SEQUENCE).desc(),
    _ORDER_SEQUENCE.desc(),
    CatalogoOT.item.desc(),
)


@dataclass(frozen=True)
class OrderPage:
    items: list[dict[str, Any]]
    page: int
    page_size: int
    total: int
    summary: dict[str, int] = field(default_factory=dict)

    @property
    def total_pages(self) -> int:
        return max(1, math.ceil(self.total / self.page_size))


#: Valor del filtro que no corresponde a un estado sino a la regla de negocio
#: «en proceso y con fecha de término vencida», la misma que cuenta el KPI.
OVERDUE_FILTER = 'fuera_de_fecha'


def _normalized_status(value) -> str:
    return ' '.join(str(value or '').strip().lower().split())


def _status_predicate(status):
    """Predicado SQL del filtro de estado, o `None` si no hay filtro.

    Devuelve un predicado equivalente al criterio con el que
    ``_catalog_status_summary`` cuenta cada KPI, de modo que pulsar un KPI
    muestre exactamente las OTs que ese número cuenta: comparación normalizada
    para el estado y, para «fuera de fecha», en proceso más término vencido.
    """
    normalized = _normalized_status(status)
    if not normalized:
        return None
    column = func.lower(func.trim(CatalogoOT.estado))
    if normalized == OVERDUE_FILTER:
        return and_(
            column == 'en proceso',
            CatalogoOT.fecha_termino.is_not(None),
            CatalogoOT.fecha_termino < plant_day(),
        )
    return column == normalized


def _catalog_status_summary() -> dict[str, int]:
    """Catalog-wide status counts for the Orders list KPI strip.

    One cheap query (no joins, ~200 rows today) over every non-archived OT.
    "fuera_de_fecha" reuses mes_controller's exact in-progress + overdue
    definition so Órdenes and Dashboard never disagree on what that means.
    """
    from controllers.mes_controller import _is_in_progress_state

    today = plant_day()
    rows = db.session.execute(
        select(CatalogoOT.estado, CatalogoOT.fecha_termino)
        .where(CatalogoOT.archivado.is_(False))
    ).all()

    no_empezada = en_proceso = terminado = despachado = anulado = fuera_de_fecha = 0
    for estado, fecha_termino in rows:
        normalized = (estado or '').strip().lower()
        if normalized == 'no empezado':
            no_empezada += 1
        elif normalized == 'en proceso':
            en_proceso += 1
        elif normalized == 'terminado':
            terminado += 1
        elif normalized == 'despachado':
            despachado += 1
        elif normalized == 'anulado':
            anulado += 1
        if _is_in_progress_state(estado) and fecha_termino is not None and fecha_termino < today:
            fuera_de_fecha += 1

    return {
        'total': len(rows),
        'no_empezada': no_empezada,
        'en_proceso': en_proceso,
        'terminado': terminado,
        'despachado': despachado,
        'anulado': anulado,
        'fuera_de_fecha': fuera_de_fecha,
    }


def _iso_date(value):
    return value.isoformat() if value is not None else None


def _percentage(value) -> float:
    try:
        return round(max(0.0, min(float(value or 0.0), 100.0)), 1)
    except (TypeError, ValueError):
        return 0.0


def _progress_maps(order_ids) -> tuple[dict[int, dict], dict[int, dict]]:
    """Production and warehouse rows for exactly the OTs being rendered.

    Both snapshots used to be built for the whole catalog and then indexed by
    id, so a 25-row page loaded every Packing List, component, progress row and
    route in the database - twice. They are the single definition of each
    progress figure, so they are still the source here; only their scope
    changed, which is what ``order_ids`` narrows.
    """
    # Local import avoids coupling application startup to the legacy MES
    # controller while we incrementally extract its read models.
    from controllers.mes_controller import _production_snapshot, _warehouse_orders

    order_ids = list(dict.fromkeys(order_ids))
    if not order_ids:
        return {}, {}
    production = {
        row['id']: row
        for row in _production_snapshot(order_ids=order_ids)['work_order_summaries']
    }
    warehouse = {
        row['ot_id']: row for row in _warehouse_orders(order_ids=order_ids)
    }
    return production, warehouse


#: Procesos que no son fabricación. Liberación es Calidad y Despacho es
#: logística: ninguno marca que se empezó a fabricar. Es la misma frontera que
#: usa ``production_lifecycle`` para decidir que la producción terminó.
NON_FABRICATION_PROCESS_CODES = ('lib', 'des')
DISPATCH_PROCESS_CODE = 'des'


def _empty_dates() -> dict:
    """Todas las fechas del ciclo en blanco: lo que se sabe de una OT sin datos."""
    return {
        'fecha_creacion': None,
        'fecha_creacion_estimada': False,
        'fecha_inicio_fabricacion_real': None,
        'fecha_fin_fabricacion_real': None,
        'fecha_inicio_fabricacion_configurada': None,
        'fecha_fin_fabricacion_configurada': None,
        'fecha_termino_documental': None,
        'fecha_termino_documental_incierta': False,
        'fecha_despacho_planificada': None,
        'fecha_despacho_real': None,
    }


def _iso_day(value):
    """Un día en ISO. Un instante se reduce a su fecha, nunca a ``YYYY-MM-DDTHH``."""
    if value is None:
        return None
    if isinstance(value, datetime.datetime):
        value = value.date()
    return value.isoformat()


def _plant_date(instant):
    """Instante UTC -> día de planta. 20:00 en Lima es el día siguiente en UTC."""
    return plant_day(instant).isoformat() if instant is not None else None


def _production_map(order_ids, *, with_operational=False) -> dict[int, dict]:
    """Avance de fabricación de las OT de la página, sin tocar Almacén.

    El listado ya no muestra abastecimiento, así que no paga
    ``_warehouse_orders``: esa lectura carga Packing Lists, componentes y
    movimientos de cada OT sólo para una columna que ya no existe.
    """
    from controllers.mes_controller import _production_snapshot

    order_ids = list(dict.fromkeys(order_ids))
    if not order_ids:
        return {}
    snapshot = _production_snapshot(order_ids=order_ids)
    by_id = {row['id']: row for row in snapshot['work_order_summaries']}
    if with_operational:
        _add_catalog_operational_metrics(by_id, snapshot['packing_lists'])
    return by_id


def _add_catalog_operational_metrics(orders, packing_lists):
    from collections import defaultdict
    from controllers.gestion_ot_controller import _operator_assignments
    from models.packing_progress import PackingProgress
    from models.produccion import AsignacionPersonalProceso, AvanceElementoProceso, PersonalProduccion
    from services.packing_progress_service import GROUPS, STATES
    from utils.schema_capabilities import get_schema_capabilities

    packing_ids = [packing.id for packing in packing_lists]
    fabrication = {
        component.id: component
        for packing in packing_lists for component in packing.componentes
        if str(component.categoria or 'FABRICACION').strip().upper() == 'FABRICACION'
    }
    names_by_component = defaultdict(set)
    if fabrication:
        for component_id, name in db.session.execute(
            select(AvanceElementoProceso.componente_id, PersonalProduccion.nombre)
            .select_from(AsignacionPersonalProceso)
            .join(AvanceElementoProceso, AsignacionPersonalProceso.avance_id == AvanceElementoProceso.id)
            .join(PersonalProduccion, AsignacionPersonalProceso.personal_id == PersonalProduccion.id)
            .where(AvanceElementoProceso.componente_id.in_(fabrication))
        ):
            names_by_component[component_id].add(name.casefold())

    packing_available = get_schema_capabilities().supports_packing_progress
    controls = dict(db.session.execute(
        select(PackingProgress.pl_id, PackingProgress.rows).where(PackingProgress.pl_id.in_(packing_ids))
    ).all()) if packing_ids and packing_available else {}
    names_by_order = defaultdict(set)
    pieces_by_order = defaultdict(lambda: dict.fromkeys(STATES, 0))
    for packing in packing_lists:
        for component in packing.componentes:
            if component.id not in fabrication:
                continue
            names = names_by_component.get(component.id)
            if not names:
                names = {name.casefold() for _, name in _operator_assignments(component.operario)}
            names_by_order[packing.ot_id].update(names)
        if not packing_available:
            continue
        counts = pieces_by_order[packing.ot_id]
        if packing.id not in controls:
            counts['pending'] += sum(max(0, component.cantidad or 0) for component in packing.componentes)
            continue
        for row in controls[packing.id]:
            if row['included']:
                for state in STATES:
                    counts[state] += row['counts'].get(state, 0)

    for order_id, order in orders.items():
        simple = order['simple_summary']
        counts = pieces_by_order.get(order_id)
        order['operational'] = {
            'lots': order['packing_lists'],
            'elements': simple['total'] if simple else order['fabrication_items'],
            'completed': simple['done'] if simple else order['completed_items'],
            'personnel': len(names_by_order[order_id]),
            'pieces': {group: sum(counts[state] for state in states) for group, states in GROUPS}
            if counts and sum(counts.values()) else None,
        }


def _lifecycle_extras(order_ids) -> dict[int, dict]:
    """Las fechas del ciclo real y la nota vigente de un conjunto de OT.

    Seis consultas agrupadas, sean 1 o 25 las OT: ninguna por fila. Cada fecha
    sale de una sola fuente, y ninguna se deduce de otra:

    * **Creación**: ``ot_origen.doc_fecha_inicio``, la fecha de inicio declarada
      en el documento de origen. Es la misma fecha que el negocio reconoce como
      creación de la OT. Para registros antiguos sin ese dato se conserva como
      respaldo ``fecha_creacion_ot`` (día de planta), salvo que sea estimada.
    * **Inicio de fabricación**: el primer ``fecha_inicio`` de un avance que
      aplica, en un proceso de fabricación. Es el hecho que registran los
      comandos de ejecución. ``packing_lists.fecha_inicio_real`` no es la
      fuente: es una cabecera tecleada en la importación, no algo que ocurrió.
    * **Término de fabricación**: ``ot_ciclo_vida.fecha_produccion_terminada``,
      la transición explícita. Una OT al 100 % que nadie declaró terminada no
      tiene término: todavía no terminó.
    * **Término del documento**: ``ot_origen.comp_termino_original``,
      inmutable. Una reprogramación no la mueve.
    * **Despacho real**: el último ``fecha_fin`` de Despacho, **sólo si todo
      lo despachable está completado**. Un despacho parcial no es la fecha de
      despacho de la OT: en los datos reales hay OT con 116 de 1.135 unidades
      despachadas y ocho filas ya fechadas.
    * **Despacho planificado**: ``ot_planificacion.plan_despacho``.

    Cada lectura va detrás de su capacidad: contra un esquema anterior la
    fecha llega en blanco en vez de romper el listado.
    """
    from models.catalogo_ot import (
        CatalogoOTV5, OTNotaOperativa, OTOrigen, OTPlanificacion,
    )
    from models.produccion import (
        AvanceElementoProceso, ComponenteOT, PackingList, ProcesoProduccion,
    )
    from utils.schema_capabilities import get_schema_capabilities

    order_ids = list(dict.fromkeys(order_ids))
    extras = {
        order_id: {'fechas': _empty_dates(), 'nota': None}
        for order_id in order_ids
    }
    if not order_ids:
        return extras
    capabilities = get_schema_capabilities()

    if capabilities.supports_ot_origen:
        rows = db.session.execute(
            select(
                OTOrigen.ot_id, OTOrigen.fecha_creacion_ot,
                OTOrigen.fecha_creacion_estimada,
                OTOrigen.doc_fecha_inicio,
                OTOrigen.comp_termino_original, OTOrigen.comp_termino_incierto,
            ).where(OTOrigen.ot_id.in_(order_ids))
        ).all()
        for order_id, created, estimated, doc_start, doc_end, uncertain in rows:
            fechas = extras[order_id]['fechas']
            extras[order_id]['document_dates'] = {'start': _iso_day(doc_start), 'end': _iso_day(doc_end)}
            fechas['fecha_creacion_estimada'] = bool(estimated)
            if doc_start is not None:
                fechas['fecha_creacion'] = _iso_day(doc_start)
                fechas['fecha_creacion_estimada'] = False
            elif created is not None and not estimated:
                fechas['fecha_creacion'] = _plant_date(created)
            fechas['fecha_termino_documental'] = _iso_day(doc_end)
            fechas['fecha_termino_documental_incierta'] = bool(uncertain)

    if capabilities.supports_ot_planificacion:
        rows = db.session.execute(
            select(OTPlanificacion.ot_id, OTPlanificacion.plan_despacho,
                   OTPlanificacion.plan_inicio_fabricacion, OTPlanificacion.plan_termino_fabricacion)
            .where(OTPlanificacion.ot_id.in_(order_ids))
        ).all()
        for order_id, planned, configured_start, configured_end in rows:
            extras[order_id]['fechas']['fecha_despacho_planificada'] = _iso_day(planned)
            extras[order_id]['configured_fabrication'] = {'start': _iso_day(configured_start), 'end': _iso_day(configured_end)}

    if capabilities.supports_ot_fechas_de_cierre:
        rows = db.session.execute(
            select(CatalogoOTV5.ot_id, CatalogoOTV5.fecha_produccion_terminada)
            .where(CatalogoOTV5.ot_id.in_(order_ids))
        ).all()
        for order_id, finished in rows:
            extras[order_id]['fechas']['fecha_fin_fabricacion_real'] = _plant_date(finished)

    progress = AvanceElementoProceso.__table__

    def progress_by_order(*columns):
        return (
            select(PackingList.ot_id, *columns)
            .select_from(progress)
            .join(ComponenteOT, ComponenteOT.id == progress.c.componente_id)
            .join(PackingList, PackingList.id == ComponenteOT.pl_id)
            .join(ProcesoProduccion, ProcesoProduccion.id == progress.c.proceso_id)
            .where(
                PackingList.ot_id.in_(order_ids),
                PackingList.archivado.is_(False),
                progress.c.aplica.is_(True),
            )
            .group_by(PackingList.ot_id)
        )

    started = db.session.execute(
        progress_by_order(func.min(progress.c.fecha_inicio)).where(
            ProcesoProduccion.codigo.not_in(NON_FABRICATION_PROCESS_CODES),
            progress.c.fecha_inicio.is_not(None),
        )
    ).all()
    for order_id, first_start in started:
        extras[order_id]['fechas']['fecha_inicio_fabricacion_real'] = _iso_day(first_start)

    # ``estado`` llega con la revisión 0024: sin ella no hay forma de saber que
    # el despacho terminó, y se deja en blanco.
    if capabilities.supports_v5_production_execution:
        completed = case((progress.c.estado == 'COMPLETADO', 1), else_=0)
        dispatched = db.session.execute(
            progress_by_order(
                func.count(), func.sum(completed), func.max(progress.c.fecha_fin),
            ).where(ProcesoProduccion.codigo == DISPATCH_PROCESS_CODE)
        ).all()
        for order_id, applicable, done, last_end in dispatched:
            if applicable and done == applicable and last_end is not None:
                extras[order_id]['fechas']['fecha_despacho_real'] = _iso_day(last_end)

    if capabilities.supports_ot_nota_operativa:
        notes = OTNotaOperativa.query.filter(
            OTNotaOperativa.ot_id.in_(order_ids)
        ).all()
        for note in notes:
            extras[note.ot_id]['nota'] = note.to_dict()

    # An explicit manual day takes precedence; older process-derived dates
    # remain readable without inventing or backfilling a declaration.
    if getattr(capabilities, 'supports_order_dispatch', False):
        from models.order_dispatch import OrderDispatch
        for order_id, dispatched in db.session.execute(select(
            OrderDispatch.ot_id, OrderDispatch.fecha_despacho,
        ).where(OrderDispatch.ot_id.in_(order_ids))):
            extras[order_id]['fechas']['fecha_despacho_real'] = dispatched.isoformat()

    from services.simple_production import summary_map
    for order_id, simple in summary_map(order_ids).items():
        extras[order_id]['production_mode'] = 'SIMPLE'
        extras[order_id]['simple_summary'] = simple
        extras[order_id]['fechas']['fecha_inicio_fabricacion_real'] = simple['started_on']
        extras[order_id]['fechas']['fecha_fin_fabricacion_real'] = simple['finished_on']
    return extras


def _order_dto(order, production: dict | None, extras: dict | None = None) -> dict:
    production = production or {}
    extras = extras or {}
    fechas = extras.get('fechas') or _empty_dates()
    configured = extras.get('configured_fabrication') or {}
    fechas['fecha_inicio_fabricacion_configurada'] = configured.get('start') or _iso_date(order.fecha_iniciado)
    # El flujo anterior copiaba el término documental en la fecha genérica de
    # la OT. Mientras ambos valores coincidan, no es un término de fabricación
    # informado y debe seguir viéndose vacío.
    document_end = fechas.get('fecha_termino_documental')
    configured_end = _iso_date(order.fecha_termino)
    fechas['fecha_fin_fabricacion_configurada'] = configured.get('end') or (
        None if document_end and configured_end == document_end else configured_end
    )
    return {
        'id': order.item,
        'number': order.ot,
        'production_mode': extras.get('production_mode', 'DETAILED'),
        'simple_summary': extras.get('simple_summary'),
        'client': order.cliente or None,
        'description': order.descripcion or None,
        'status': order.estado or None,
        # `start`/`end` no dicen de qué fecha hablan, y son la transcripción
        # del documento que originó la OT: su fecha de inicio declarada y su
        # compromiso de entrega. Ni son un plan interno ni son un hecho. Los
        # nombres con apellido son los oficiales; los antiguos se conservan
        # mientras haya clientes que los lean.
        'dates': {
            'start': _iso_date(order.fecha_iniciado),
            'end': _iso_date(order.fecha_termino),
            'doc_start': extras.get('document_dates', {}).get('start') if 'document_dates' in extras else _iso_date(order.fecha_iniciado),
            'doc_commitment': extras.get('document_dates', {}).get('end') if 'document_dates' in extras else _iso_date(order.fecha_termino),
        },
        # El ciclo real de la OT, cada fecha con su fuente. Ver
        # ``_lifecycle_extras``: ninguna se deduce de otra.
        'fechas': fechas,
        'nota': extras.get('nota'),
        # Sólo fabricación. El abastecimiento salió del listado mientras
        # Almacén no forme parte del flujo; el recurso individual lo conserva
        # porque la vista de Almacén de una OT todavía lo lee.
        'progress': {
            'production': _percentage(production.get('progress')),
        },
        **({'operational': production['operational']} if 'operational' in production else {}),
    }


def _order_origin(order_id):
    """Origen registrado de la OT, o ``None`` si el esquema no lo guarda aún."""
    from models.catalogo_ot import OTOrigen
    from utils.schema_capabilities import get_schema_capabilities

    capabilities = get_schema_capabilities()
    if not capabilities.supports_ot_origen:
        return None
    origin = db.session.get(OTOrigen, order_id)
    if origin is None:
        return None
    payload = origin.to_dict()
    if not capabilities.supports_ot_documento_origen:
        return payload

    from models.documento_seguimiento import DocumentoSeguimiento
    from services.ot_origin_document_service import sub_ot_vigentes

    payload.update(origin.documental_dict())
    # Sólo las que el documento lista hoy; las retiradas siguen en el alcance.
    payload['sub_ot'] = sub_ot_vigentes(order_id, con_id=True)
    documento = (
        db.session.get(DocumentoSeguimiento, origin.documento_id)
        if origin.documento_id else None
    )
    # El PDF original, servido por las mismas rutas que el resto de documentos
    # de seguimiento: no hay un segundo sistema documental.
    payload['documento'] = {
        'id': documento.id,
        'name': documento.nombre,
        'mime_type': documento.mime_type,
        'size': documento.tamano,
        'previewable': bool(documento.es_previsualizable),
        'preview_url': f'/api/seguimiento/documentos/{documento.id}/contenido',
        'download_url': f'/api/seguimiento/documentos/{documento.id}/descargar',
    } if documento is not None else None
    return payload


def _parse_iso_date(value):
    """AAAA-MM-DD -> date, o None si viene vacío o mal formado."""
    text = str(value or '').strip()[:10]
    if not text:
        return None
    try:
        return datetime.date.fromisoformat(text)
    except ValueError:
        return None


def list_orders(*, page=1, page_size=DEFAULT_PAGE_SIZE, search='', status='',
                start_from='', start_to='', with_operational=False) -> OrderPage:
    statement = select(CatalogoOT).where(CatalogoOT.archivado.is_(False))
    count_statement = select(func.count(CatalogoOT.item)).where(
        CatalogoOT.archivado.is_(False)
    )

    normalized_search = str(search or '').strip()
    if normalized_search:
        pattern = f"%{normalized_search.lower()}%"
        predicate = or_(
            func.lower(CatalogoOT.ot).like(pattern),
            func.lower(CatalogoOT.cliente).like(pattern),
            func.lower(func.coalesce(CatalogoOT.descripcion, '')).like(pattern),
        )
        statement = statement.where(predicate)
        count_statement = count_statement.where(predicate)

    status_predicate = _status_predicate(status)
    if status_predicate is not None:
        statement = statement.where(status_predicate)
        count_statement = count_statement.where(status_predicate)

    # Rango sobre la fecha de inicio de la OT. Una fecha ilegible se ignora en
    # vez de romper el listado: el filtro es una ayuda, no una precondición.
    date_from = _parse_iso_date(start_from)
    if date_from is not None:
        statement = statement.where(CatalogoOT.fecha_iniciado >= date_from)
        count_statement = count_statement.where(CatalogoOT.fecha_iniciado >= date_from)
    date_to = _parse_iso_date(start_to)
    if date_to is not None:
        statement = statement.where(CatalogoOT.fecha_iniciado <= date_to)
        count_statement = count_statement.where(CatalogoOT.fecha_iniciado <= date_to)

    total = int(db.session.scalar(count_statement) or 0)
    orders = db.session.execute(
        statement
        .order_by(*NATURAL_ORDER_BY)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).scalars().all()

    order_ids = [order.item for order in orders]
    production_by_id = (_production_map(order_ids, with_operational=True)
                        if with_operational else _production_map(order_ids))
    extras_by_id = _lifecycle_extras(order_ids)
    items = [
        _order_dto(
            order,
            production_by_id.get(order.item),
            extras_by_id.get(order.item),
        )
        for order in orders
    ]
    return OrderPage(items, page, page_size, total, _catalog_status_summary())


def resolve_order_ref(reference) -> dict | None:
    """Traduce la referencia de una OT en la URL a su identidad real.

    El identificador público de una OT es su número (AAAA-NNNN); el ``item`` es
    la clave interna.  Se aceptan los dos para no romper los enlaces antiguos
    del tipo ``/orders/90``: el frontend redirige a la forma canónica cuando lo
    que recibió no era el número.

    Devuelve ``{'id': ..., 'number': ...}`` o ``None`` si no existe o está
    archivada.
    """
    text = str(reference or '').strip()
    if not text:
        return None

    statement = select(CatalogoOT.item, CatalogoOT.ot).where(
        CatalogoOT.archivado.is_(False)
    )
    # Un número de OT siempre lleva guion, así que un valor íntegramente
    # numérico sólo puede ser la clave interna.
    if text.isdigit():
        item = int(text)
        # ``item`` es un entero de 32 bits: un valor mayor no puede existir y
        # además haría fallar la consulta en PostgreSQL.
        if item > 2147483647:
            return None
        statement = statement.where(CatalogoOT.item == item)
    else:
        statement = statement.where(CatalogoOT.ot == text)

    row = db.session.execute(statement).first()
    if row is None:
        return None
    return {'id': int(row[0]), 'number': str(row[1])}


def get_order_summary(order_id: int) -> dict | None:
    order = db.session.get(CatalogoOT, order_id)
    if order is None or order.archivado:
        return None

    production_by_id, warehouse_by_id = _progress_maps([order.item])
    production = production_by_id.get(order.item, {})
    warehouse = warehouse_by_id.get(order.item, {})
    payload = _order_dto(
        order, production, _lifecycle_extras([order.item]).get(order.item),
    )
    payload['progress']['warehouse'] = _percentage(warehouse.get('progress'))
    sites = [site for site in production.get('sites', []) if site]
    payload.update({
        # Optimistic concurrency token for the edit form; the collection DTO
        # deliberately stays without it.
        'version': int(order.version or 1),
        # El documento que originó la OT, y el compromiso original inmutable.
        # Sólo en el recurso individual: el listado no lo necesita y son cinco
        # campos más por fila.
        'origin': _order_origin(order.item),
        'site': sites[0] if sites else None,
        'summary': {
            'packing_lists': int(production.get('packing_lists') or 0),
            'fabrication_items': int(production.get('fabrication_items') or 0),
            'supply_items': int(production.get('supply_items') or 0),
            'total_weight_kg': round(float(production.get('weight_kg') or 0.0), 2),
            'advanced_weight_kg': round(
                float(production.get('advanced_kg') or 0.0), 2
            ),
        },
        'legacy_routes': {
            'orders': '/catalogo-ot',
            'production': f'/produccion/{order.item}',
            'tracking': f'/seguimiento/ot/{order.ot}',
            'warehouse': f'/mes/almacen?ot={order.item}',
        },
    })
    return payload
