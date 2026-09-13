"""Read model for the versioned Orders API.

This module deliberately sits between HTTP controllers and SQLAlchemy models.
It reuses the production and warehouse snapshots already used by the legacy
catalog instead of introducing a second progress formula for React.
"""

from __future__ import annotations

import datetime
import math
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from sqlalchemy import and_, func, or_, select

from db_config import db
from models.catalogo_ot import CatalogoOT


DEFAULT_PAGE_SIZE = 25
MAX_PAGE_SIZE = 100


# El catálogo se ordenaba por ``item`` (la PK), que no guarda relación con el
# número de OT: bastaba con que una OT se registrara fuera de secuencia para
# que apareciera 2026-0117, 2026-0097, 2026-0116.  El identificador de negocio
# es ``ot`` con formato AAAA-NNNN.
#
# No se ordena por el texto a secas: si algún año el correlativo pasa de cuatro
# dígitos, '2026-10000' quedaría por debajo de '2026-0999'.  Se ordena por año,
# luego por longitud del correlativo y luego por el texto, que es el orden
# numérico natural sin depender del relleno con ceros.  ``substr``/``length``
# existen igual en PostgreSQL y en SQLite, que es lo que usan las pruebas.
NATURAL_ORDER_BY = (
    func.substr(CatalogoOT.ot, 1, 4).desc(),
    func.length(CatalogoOT.ot).desc(),
    CatalogoOT.ot.desc(),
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
            CatalogoOT.fecha_termino < date.today(),
        )
    return column == normalized


def _catalog_status_summary() -> dict[str, int]:
    """Catalog-wide status counts for the Orders list KPI strip.

    One cheap query (no joins, ~200 rows today) over every non-archived OT.
    "fuera_de_fecha" reuses mes_controller's exact in-progress + overdue
    definition so Órdenes and Dashboard never disagree on what that means.
    """
    from controllers.mes_controller import _is_in_progress_state

    today = date.today()
    rows = db.session.execute(
        select(CatalogoOT.estado, CatalogoOT.fecha_termino)
        .where(CatalogoOT.archivado.is_(False))
    ).all()

    no_empezada = en_proceso = terminado = fuera_de_fecha = 0
    for estado, fecha_termino in rows:
        normalized = (estado or '').strip().lower()
        if normalized == 'no empezado':
            no_empezada += 1
        elif normalized == 'en proceso':
            en_proceso += 1
        elif normalized == 'terminado':
            terminado += 1
        if _is_in_progress_state(estado) and fecha_termino is not None and fecha_termino < today:
            fuera_de_fecha += 1

    return {
        'total': len(rows),
        'no_empezada': no_empezada,
        'en_proceso': en_proceso,
        'terminado': terminado,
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


def _order_dto(order, production: dict | None, warehouse: dict | None) -> dict:
    production = production or {}
    warehouse = warehouse or {}
    return {
        'id': order.item,
        'number': order.ot,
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
            'doc_start': _iso_date(order.fecha_iniciado),
            'doc_commitment': _iso_date(order.fecha_termino),
        },
        'progress': {
            'production': _percentage(production.get('progress')),
            'warehouse': _percentage(warehouse.get('progress')),
        },
    }


def _order_origin(order_id):
    """Origen registrado de la OT, o ``None`` si el esquema no lo guarda aún."""
    from models.catalogo_ot import OTOrigen
    from utils.schema_capabilities import get_schema_capabilities

    if not get_schema_capabilities().supports_ot_origen:
        return None
    origin = db.session.get(OTOrigen, order_id)
    return origin.to_dict() if origin is not None else None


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
                start_from='', start_to='') -> OrderPage:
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

    production_by_id, warehouse_by_id = _progress_maps(
        [order.item for order in orders]
    )
    items = [
        _order_dto(
            order,
            production_by_id.get(order.item),
            warehouse_by_id.get(order.item),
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
    payload = _order_dto(order, production, warehouse)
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
