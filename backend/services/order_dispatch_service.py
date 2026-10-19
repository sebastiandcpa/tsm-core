"""Manual dispatch for Oficina/sysadmin, independent of future MES modules.

Lock OT before its PLs/children, then validate the full fabrication scope.
The caller owns commit/rollback. Recording a date changes no production fact,
work session, progress quantity or OT closure state.
"""
from datetime import date
import re

from sqlalchemy import select, func
from sqlalchemy.orm import selectinload

from db_config import db
from models.catalogo_ot import CatalogoOT, utc_now
from models.order_dispatch import OrderDispatch
from models.produccion import PackingList, ComponenteOT, AvanceElementoProceso, ProcesoProduccion, RutaProduccion, RutaProceso
from services import audit_trail
from services.production_lifecycle import lifecycle_state, lock_order
from services.production_progress import component_progress_integrity, component_process_progress
from utils.plant_time import plant_day
from utils.schema_capabilities import get_schema_capabilities


class DispatchError(ValueError):
    def __init__(self, code, message, status=409):
        self.code, self.message, self.status = code, message, status
        super().__init__(message)


def _available():
    if not getattr(get_schema_capabilities(), 'supports_order_dispatch', False):
        raise DispatchError('SCHEMA_REQUIRED', 'Actualiza el esquema para registrar despachos manuales.', 503)


def _fabrication_scope(order_id):
    return db.session.execute(select(PackingList).where(
        PackingList.ot_id == order_id, PackingList.archivado.is_(False),
    ).options(
        selectinload(PackingList.componentes).selectinload(ComponenteOT.avances_proceso).joinedload(AvanceElementoProceso.proceso),
        selectinload(PackingList.componentes).joinedload(ComponenteOT.ruta).selectinload(RutaProduccion.procesos).joinedload(RutaProceso.proceso),
    ).execution_options(populate_existing=True)).scalars().unique().all()


def _fabrication_complete(component, order):
    if component.cantidad is None or component.cantidad <= 0:
        return False
    integrity = component_progress_integrity(component)
    # Quality and dispatch are deliberately not fabrication prerequisites.
    codes = [code for code in integrity['expected_processes'] if code not in {'lib', 'des'}]
    if not codes or any(code in integrity['missing_processes'] for code in codes):
        return False
    # Compare unrounded ratios, including components excluded from kg totals.
    return all(component_process_progress(component, code, order) == 100.0 for code in codes)


def readiness(order):
    from services.simple_production import summary as simple_summary
    simple = simple_summary(order.item)
    if simple is not None:
        done = lifecycle_state(order.item) in {'COMPLETADA', 'CERRADA'}
        return {'ready_to_dispatch': done and not order.archivado,
                'blocking_reason': None if done and not order.archivado else 'Termina la fabricación simple antes de registrar el despacho.',
                'packing_lists': 0, 'pending_components': simple['total'] - simple['done'], 'modo_registro': 'SIN_PACKING_LIST'}
    lists = _fabrication_scope(order.item)
    components = [c for pl in lists for c in pl.componentes
                  if (c.categoria or 'FABRICACION').strip().upper() == 'FABRICACION']
    pending = sum(not _fabrication_complete(c, order) for c in components)
    reason = None
    if order.archivado or lifecycle_state(order.item) == 'CANCELADA':
        reason = 'La OT está archivada o cancelada.'
    elif lists and (not components or pending):
        reason = 'Se requiere el 100% de fabricación en todos los componentes de los Packing Lists activos.'
    return {'ready_to_dispatch': reason is None, 'blocking_reason': reason,
            'packing_lists': len(lists), 'pending_components': pending,
            'modo_registro': 'CON_PACKING_LIST' if lists else 'SIN_PACKING_LIST'}


def summary(order_id):
    _available()
    order = db.session.get(CatalogoOT, order_id)
    if order is None or order.archivado:
        raise DispatchError('ORDER_NOT_FOUND', 'OT no disponible.', 404)
    row = db.session.get(OrderDispatch, order_id)
    return {'version': int(order.version or 1), 'dispatch': row.to_dict() if row else None,
            **readiness(order)}


def record(order_id, payload, actor):
    if not actor.has_permission('ot.dispatch'):
        raise DispatchError('PERMISSION_DENIED', 'No tienes permiso para registrar despachos.', 403)
    _available()
    if not isinstance(payload, dict):
        raise DispatchError('INVALID_REQUEST', 'Se requiere un objeto JSON.', 400)
    version = payload.get('expected_version')
    value = payload.get('fecha_despacho')
    reason = payload.get('motivo', '')
    if type(version) is not int or version < 1:
        raise DispatchError('INVALID_REQUEST', 'Se requiere expected_version entero positivo.', 400)
    if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        raise DispatchError('INVALID_DATE', 'La fecha de despacho debe tener formato YYYY-MM-DD.', 400)
    try:
        dispatched = date.fromisoformat(value)
    except ValueError:
        raise DispatchError('INVALID_DATE', 'La fecha de despacho no existe.', 400) from None
    if dispatched > plant_day():
        raise DispatchError('INVALID_DATE', 'El despacho real no puede estar en el futuro; utiliza la fecha planificada.', 400)
    if not isinstance(reason, str) or len(reason) > 2000:
        raise DispatchError('INVALID_REASON', 'El motivo debe ser texto de hasta 2000 caracteres.', 400)
    reason = reason.strip()
    order = lock_order(order_id)
    if order is None or order.archivado:
        raise DispatchError('ORDER_NOT_FOUND', 'OT no disponible.', 404)
    row = db.session.get(OrderDispatch, order_id, populate_existing=True)
    if row and row.fecha_despacho == dispatched:
        return {'version': int(order.version or 1), 'replayed': True, 'dispatch': row.to_dict()}
    if version != int(order.version or 1):
        raise DispatchError('VERSION_CONFLICT', 'La OT cambió. Recarga antes de registrar el despacho.')
    context = readiness(order)
    if not context['ready_to_dispatch']:
        raise DispatchError('FABRICATION_INCOMPLETE', context['blocking_reason'])
    progress = AvanceElementoProceso.__table__
    last_fabrication = db.session.execute(select(func.max(progress.c.fecha_fin))
        .select_from(progress).join(ComponenteOT, ComponenteOT.id == progress.c.componente_id)
        .join(PackingList, PackingList.id == ComponenteOT.pl_id)
        .join(ProcesoProduccion, ProcesoProduccion.id == progress.c.proceso_id)
        .where(PackingList.ot_id == order.item, PackingList.archivado.is_(False),
               func.upper(func.coalesce(ComponenteOT.categoria, 'FABRICACION')) == 'FABRICACION',
               progress.c.aplica.is_(True), ProcesoProduccion.codigo.not_in(('lib', 'des')))).scalar_one()
    if last_fabrication and dispatched < last_fabrication:
        raise DispatchError('BEFORE_FABRICATION_END', 'El despacho no puede ser anterior al término de fabricación registrado.', 400)
    from services.simple_production import summary as simple_summary
    simple = simple_summary(order_id)
    if simple and simple['finished_on'] and dispatched < date.fromisoformat(simple['finished_on']):
        raise DispatchError('BEFORE_FABRICATION_END', 'El despacho no puede ser anterior al término real del trabajo.', 400)
    before = row.to_dict() if row else None
    if row and not reason:
        raise DispatchError('REASON_REQUIRED', 'Explica por qué corriges la fecha de despacho.', 400)
    if row is None:
        row = OrderDispatch(ot_id=order.item)
        db.session.add(row)
    row.fecha_despacho = dispatched
    row.modo_registro = context['modo_registro']
    row.registrado_por_id = actor.id
    row.registrado_por_nombre = actor.nombre
    row.fecha_actualizacion = utc_now()
    order.version = int(order.version or 1) + 1
    audit_trail.record('OT_DESPACHO_CORREGIDO' if before else 'OT_DESPACHO_REGISTRADO',
        entidad_tipo='ot_despacho', entidad_id=order.item, ot_id=order.item,
        antes=before, despues=row.to_dict(), motivo=reason or None, actor=actor,
        metadata={'sin_seguimiento_fabricacion': not bool(context['packing_lists'])})
    return {'version': order.version, 'replayed': False, 'dispatch': row.to_dict()}
