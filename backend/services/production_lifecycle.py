"""V1 manual completion/closure, using the existing OT state and audit store.

COMPLETADA means production completed (OT remains open); CERRADA means closed.
No automatic transitions, Quality/Dispatch gates, migrations or legacy backfill.
Callers own commit/rollback. All production writes lock OT before child rows.
"""
from db_config import db
from models.catalogo_ot import CatalogoOT, CatalogoOTV5, utc_now
from models.produccion import (
    AsignacionPersonalProcesoV5, AvanceElementoProcesoV5, BitacoraOT,
    ComponenteOT, PackingList, ProcesoProduccionV5, SesionPersonalProceso,
)
from services import audit_trail
from services.production_progress import component_production_progress, production_progress_summary
from utils.plant_time import plant_day
from utils.schema_capabilities import get_schema_capabilities


class LifecycleError(ValueError):
    pass


#: States in which no further production mutation is accepted.
CLOSED_STATES = frozenset({'COMPLETADA', 'CERRADA', 'CANCELADA'})


def lock_order(order_id):
    """Lock the work-order row; child lifecycle rows are read after it."""
    return db.session.get(
        CatalogoOT, order_id, with_for_update=True, populate_existing=True
    )


def lifecycle_row(order_id, *, create=False):
    """Return the ``ot_ciclo_vida`` row, optionally creating an empty one.

    ``catalogo_ot`` is structurally frozen, so the V5 lifecycle lives in its own
    table and a missing row means "no lifecycle recorded".
    """
    row = db.session.get(CatalogoOTV5, order_id, populate_existing=True)
    if row is None and create:
        row = CatalogoOTV5(ot_id=order_id)
        db.session.add(row)
        db.session.flush()
    return row


def lifecycle_state(order_id):
    """Current V5 operational state, or ``None`` when never recorded."""
    if not get_schema_capabilities().supports_v5_foundations:
        return None
    row = lifecycle_row(order_id)
    return row.estado_operacional if row is not None else None


def is_closed_state(state):
    return state in CLOSED_STATES


def assert_production_writable(order_id):
    if not get_schema_capabilities().supports_v5_foundations:
        return  # V4 has no lifecycle; never query a table that is absent.
    order = lock_order(order_id)
    if order is None or order.archivado or is_closed_state(lifecycle_state(order_id)):
        raise LifecycleError('La producción está terminada o la OT está cerrada/no disponible. No se permite modificarla.')


def lifecycle_summary(order_id):
    order = db.session.get(CatalogoOT, order_id)
    if order is None or order.archivado:
        raise LifecycleError('La OT no está disponible.')
    state = lifecycle_state(order_id)
    from services.simple_production import summary as simple_summary
    simple = simple_summary(order_id)
    if simple is not None:
        return {
            'version': int(order.version or 1), 'stored_state': state,
            'production_mode': 'SIMPLE', 'progress': 0,
            'production_status': 'COMPLETED' if state in {'COMPLETADA', 'CERRADA'} else 'IN_PROGRESS',
            'ot_status': 'CLOSED' if state == 'CERRADA' else ('CANCELLED' if state == 'CANCELADA' else 'ACTIVE'),
            'ready_to_complete': simple['ready_to_complete'], 'blocking_reason': simple['blocking_reason'],
            **closure_dates(order_id),
        }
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
        # Desde cuándo, no sólo qué. Es lo que permite contrastar el final real
        # contra el compromiso; el estado a secas no permite medir nada.
        **closure_dates(order_id),
    }


def closure_dates(order_id):
    """Los dos finales de la OT en día de planta, o ``None`` si no ocurrieron.

    Se publican como día y no como instante porque la pregunta que contestan
    —«¿terminó dentro del compromiso?»— se hace contra fechas de calendario, y
    porque un cierre a las 20:00 de Lima es el día siguiente en UTC: informar
    el instante crudo adelantaría un día todos los finales del turno tarde.
    """
    if not get_schema_capabilities().supports_ot_fechas_de_cierre:
        return {'production_completed_on': None, 'closed_on': None}
    row = lifecycle_row(order_id)
    return {
        'production_completed_on': _plant_day(
            getattr(row, 'fecha_produccion_terminada', None)
        ),
        'closed_on': _plant_day(getattr(row, 'fecha_cierre', None)),
    }


def _plant_day(instant):
    return plant_day(instant).isoformat() if instant is not None else None


def transition(order_id, command, actor, expected_version):
    permission = {'complete-production': 'production.complete', 'close': 'ot.close'}.get(command)
    if not permission or not actor.has_permission(permission):
        raise PermissionError('No tienes permiso para realizar esta acción.')
    if not get_schema_capabilities().supports_v5_production_execution:
        raise LifecycleError('El cierre V1 requiere Database V5.5 o posterior.')
    order = lock_order(order_id)
    if order is None or order.archivado:
        raise LifecycleError('La OT no está disponible.')
    target = 'COMPLETADA' if command == 'complete-production' else 'CERRADA'
    before = lifecycle_state(order_id)
    # Safe repeated requests: no second transition, version increment or audit entry.
    if before == target or (command == 'complete-production' and before == 'CERRADA'):
        return True
    if type(expected_version) is not int or expected_version != int(order.version or 1):
        raise LifecycleError('Otra persona modificó la OT. Recarga antes de continuar.')
    if command == 'complete-production':
        summary = lifecycle_summary(order_id)
        if not summary['ready_to_complete']:
            raise LifecycleError(summary['blocking_reason'] or 'La OT no permite terminar producción.')
    elif before != 'COMPLETADA':
        raise LifecycleError('Primero debes marcar explícitamente la producción como terminada.')
    row = lifecycle_row(order_id, create=True)
    row.estado_operacional = target
    # El momento del final, no sólo el hecho de que llegó. Lo escribe la
    # transición y nadie más: es la marca de cuándo ocurrió, no un dato que se
    # teclee. Se sella una sola vez —la transición es idempotente y más arriba
    # ya volvió sin hacer nada si el estado era el de destino—, así que una
    # reapertura futura no borrará cuándo terminó la producción la primera vez.
    moment = utc_now()
    if command == 'complete-production':
        if row.fecha_produccion_terminada is None:
            row.fecha_produccion_terminada = moment
        from services.simple_production import is_simple
        if is_simple(order_id):
            from models.simple_production import SimpleProduction
            simple = db.session.get(SimpleProduction, order_id)
            simple.finished_on = simple.finished_on or plant_day()
            order.estado = 'Terminado'
    elif row.fecha_cierre is None:
        row.fecha_cierre = moment
    order.version = int(order.version or 1) + 1
    action = 'PRODUCTION_COMPLETED' if command == 'complete-production' else 'OT_CLOSED'
    db.session.add(BitacoraOT(ot_id=order_id, usuario_id=actor.id,
        usuario_nombre=actor.nombre, tipo='lifecycle',
        mensaje=f'{action}: {before or "SIN_ESTADO_V5"} → {target}. Acción manual.'))
    # El cambio de estado es un cambio de atributo de la OT, así que además de
    # la línea legible deja su evento: quién, cuándo, desde qué estado.
    audit_trail.record(
        'OT_CERRADA' if command == 'close' else 'OT_ESTADO_CAMBIADO',
        entidad_tipo='ot_ciclo_vida', entidad_id=order_id, ot_id=order_id,
        antes={'estado_operacional': before},
        despues={'estado_operacional': target},
        actor=actor,
    )
    return False
