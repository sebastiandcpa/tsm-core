"""Read-only guards for destructive legacy scope changes; no revision policy invented."""
from sqlalchemy import func, or_, select

from db_config import db
from models.produccion import (
    AvanceElementoProceso, AsignacionPersonalProceso, ComponenteOT,
    MovimientoAlmacen, PackingList,
)


def _has_row(statement):
    """Run a scalar EXISTS without activating ORM relationship loaders."""
    return bool(db.session.execute(select(statement.exists())).scalar())


def _component_scope(component_ids):
    ids = tuple(component_ids or ())
    if not ids:
        return None
    return select(ComponenteOT.id).where(ComponenteOT.id.in_(ids))


def _order_component_scope(order_id):
    """Fabrication components in one OT, expressed as a relational scope."""
    return (
        select(ComponenteOT.id)
        .join(PackingList, ComponenteOT.pl_id == PackingList.id)
        .where(
            PackingList.ot_id == order_id,
            PackingList.archivado.is_(False),
            func.upper(func.coalesce(ComponenteOT.categoria, 'FABRICACION'))
            == 'FABRICACION',
        )
    )


def _progress_scope(component_scope):
    return select(AvanceElementoProceso.id).where(
        AvanceElementoProceso.componente_id.in_(component_scope)
    )


def _has_execution_history(component_scope):
    """Whether legacy cell writes would bypass normalized execution evidence."""
    progress_scope = _progress_scope(component_scope)
    if _has_row(
        select(AsignacionPersonalProceso.id).where(
            AsignacionPersonalProceso.avance_id.in_(progress_scope)
        )
    ):
        return True
    from utils.schema_capabilities import get_schema_capabilities
    if getattr(get_schema_capabilities(), 'supports_structure_batches', False):
        # El libro de avance por estructuras es historia aunque un lote
        # anulado haya devuelto la cantidad a cero.
        from models.alcance_ot import AvanceLoteLinea
        if _has_row(select(AvanceLoteLinea.id).where(
            AvanceLoteLinea.avance_id.in_(progress_scope)
        )):
            return True
    if get_schema_capabilities().supports_v5_production_execution:
        from models.produccion import EventoProduccion, IncidenciaProduccion
        return (
            _has_row(
                select(EventoProduccion.id).where(
                    EventoProduccion.avance_id.in_(progress_scope)
                )
            )
            or _has_row(
                select(IncidenciaProduccion.id).where(or_(
                    IncidenciaProduccion.componente_id.in_(component_scope),
                    IncidenciaProduccion.avance_id.in_(progress_scope),
                ))
            )
        )
    return False


def _has_labor_history(component_scope):
    """Whether validated tareo was already allocated to these components.

    Tareo hangs off ``avance_elemento_proceso`` on its own: it needs neither an
    assignment nor a session nor a completed quantity, so none of the other
    evidence checks would see an OT whose only history is allocated labour and
    its cost snapshots.
    """
    from utils.schema_capabilities import get_schema_capabilities
    if not getattr(
        get_schema_capabilities(), 'supports_v6_production_labor', False
    ):
        return False
    from models.produccion import RegistroTareoProduccion
    return _has_row(
        select(RegistroTareoProduccion.id).where(
            RegistroTareoProduccion.avance_id.in_(
                _progress_scope(component_scope)
            )
        )
    )


def _has_operational_history(component_scope):
    if _has_execution_history(component_scope):
        return True
    if _has_labor_history(component_scope):
        return True
    if _has_row(select(AvanceElementoProceso.id).where(
        AvanceElementoProceso.componente_id.in_(component_scope),
        or_(
            AvanceElementoProceso.cantidad_completada > 0,
            AvanceElementoProceso.fecha_inicio.isnot(None),
            AvanceElementoProceso.fecha_fin.isnot(None),
        ),
    )):
        return True
    if _has_row(select(MovimientoAlmacen.id).where(
        MovimientoAlmacen.componente_id.in_(component_scope)
    )):
        return True
    fields = ['hab_real', 'arm_real', 'sol_real', 'lim_real', 'lib_real', 'gal_real', 'are_real', 'pin_real', 'des_real']
    return _has_row(select(ComponenteOT.id).where(ComponenteOT.id.in_(component_scope), or_(
        *(getattr(ComponenteOT, name) > 0 for name in fields),
        ComponenteOT.fecha_inicio_real.isnot(None),
        ComponenteOT.fecha_termino_real.isnot(None),
        ComponenteOT.estado_suministro.in_({'No comprado', 'En compra', 'Comprado', 'En almacén', 'Despachado'}),
    )))


def has_execution_history(component_ids):
    component_scope = _component_scope(component_ids)
    return bool(component_scope is not None and _has_execution_history(component_scope))


def has_labor_history(component_ids):
    component_scope = _component_scope(component_ids)
    return bool(component_scope is not None and _has_labor_history(component_scope))


def has_operational_history(component_ids):
    component_scope = _component_scope(component_ids)
    return bool(component_scope is not None and _has_operational_history(component_scope))


def has_order_operational_history(order_id):
    """Check a whole OT with a fixed-size query shape, regardless of matrix size."""
    if order_id is None:
        return False
    return _has_operational_history(_order_component_scope(order_id))
