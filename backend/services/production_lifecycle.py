"""V1 manual completion/closure, using the existing OT state and audit store.

COMPLETADA means production completed (OT remains open); CERRADA means closed.
No automatic transitions, Quality/Dispatch gates, migrations or legacy backfill.
Callers own commit/rollback. All production writes lock OT before child rows.
"""
from db_config import db
from models.catalogo_ot import CatalogoOT, CatalogoOTV5
from models.produccion import (
    AsignacionPersonalProcesoV5, AvanceElementoProcesoV5, BitacoraOT,
    ComponenteOT, PackingList, ProcesoProduccionV5, SesionPersonalProceso,
)
from services.production_progress import component_production_progress, production_progress_summary
from utils.schema_capabilities import get_schema_capabilities


class LifecycleError(ValueError):
    pass


def lock_order(order_id):
    return db.session.get(CatalogoOTV5, order_id, with_for_update=True, populate_existing=True)


def assert_production_writable(order_id):
    if not get_schema_capabilities().supports_v5_foundations:
        return  # V4 has no lifecycle; never query missing columns.
    order = lock_order(order_id)
    if order is None or order.archivado or order.estado_operacional in {'COMPLETADA', 'CERRADA', 'CANCELADA'}:
        raise LifecycleError('La producción está terminada o la OT está cerrada/no disponible. No se permite modificarla.')


def lifecycle_summary(order_id):
    order = db.session.get(CatalogoOT, order_id)
    if order is None or order.archivado:
        raise LifecycleError('La OT no está disponible.')
    state = db.session.get(CatalogoOTV5, order_id).estado_operacional
    components = [c for pl in order.packing_lists if not pl.archivado
                  for c in pl.componentes if (c.categoria or 'FABRICACION').upper() == 'FABRICACION']
    summary = production_progress_summary(order)
    # Do not let rounding or kg-excluded unfinished elements authorize completion.
    complete = bool(components) and summary['progress'] >= 100 - 1e-9 and all(
        c.cantidad > 0 and component_production_progress(c, order) >= 100 - 1e-9 for c in components)
    live_session = (db.session.query(SesionPersonalProceso.id)
        .join(AsignacionPersonalProcesoV5, SesionPersonalProceso.asignacion_id == AsignacionPersonalProcesoV5.id)
        .join(AvanceElementoProcesoV5, AsignacionPersonalProcesoV5.avance_id == AvanceElementoProcesoV5.id)
        .join(ProcesoProduccionV5, AvanceElementoProcesoV5.proceso_id == ProcesoProduccionV5.id)
        .join(ComponenteOT, AvanceElementoProcesoV5.componente_id == ComponenteOT.id)
        .join(PackingList, ComponenteOT.pl_id == PackingList.id)
        .filter(PackingList.ot_id == order_id, PackingList.archivado.is_(False),
                ~ProcesoProduccionV5.codigo.in_(['lib', 'des']),
                SesionPersonalProceso.estado.in_(['ABIERTA', 'PAUSADA'])).first())
    reason = None
    if not complete:
        reason = 'Se requiere 100% de fabricación en todo el alcance y un avance físico calculable.'
    elif live_session:
        reason = 'Cierra las sesiones de fabricación abiertas o pausadas antes de terminar producción.'
    return {
        'version': int(order.version or 1), 'stored_state': state,
        'production_status': 'COMPLETED' if state in {'COMPLETADA', 'CERRADA'} else 'IN_PROGRESS',
        'ot_status': 'CLOSED' if state == 'CERRADA' else ('CANCELLED' if state == 'CANCELADA' else 'ACTIVE'),
        'progress': summary['progress'],
        'ready_to_complete': reason is None and state not in {'COMPLETADA', 'CERRADA', 'CANCELADA'},
        'blocking_reason': reason,
    }


def transition(order_id, command, actor, expected_version):
    permission = {'complete-production': 'production.complete', 'close': 'ot.close'}.get(command)
    if not permission or not actor.has_role('administrador_sistema', 'admin') or not actor.has_permission(permission):
        raise PermissionError('Solo el Administrador puede realizar esta acción.')
    if not get_schema_capabilities().supports_v5_production_execution:
        raise LifecycleError('El cierre V1 requiere Database V5.5 o posterior.')
    order = lock_order(order_id)
    if order is None or order.archivado:
        raise LifecycleError('La OT no está disponible.')
    target = 'COMPLETADA' if command == 'complete-production' else 'CERRADA'
    # Safe repeated requests: no second transition, version increment or audit entry.
    if order.estado_operacional == target or (command == 'complete-production' and order.estado_operacional == 'CERRADA'):
        return True
    if type(expected_version) is not int or expected_version != int(order.version or 1):
        raise LifecycleError('Otra persona modificó la OT. Recarga antes de continuar.')
    before = order.estado_operacional
    if command == 'complete-production':
        summary = lifecycle_summary(order_id)
        if not summary['ready_to_complete']:
            raise LifecycleError(summary['blocking_reason'] or 'La OT no permite terminar producción.')
    elif before != 'COMPLETADA':
        raise LifecycleError('Primero debes marcar explícitamente la producción como terminada.')
    order.estado_operacional = target
    order.version = int(order.version or 1) + 1
    action = 'PRODUCTION_COMPLETED' if command == 'complete-production' else 'OT_CLOSED'
    db.session.add(BitacoraOT(ot_id=order_id, usuario_id=actor.id,
        usuario_nombre=actor.nombre, tipo='lifecycle',
        mensaje=f'{action}: {before or "SIN_ESTADO_V5"} → {target}. Acción manual.'))
    return False
