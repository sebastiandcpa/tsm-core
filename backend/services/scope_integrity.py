"""Read-only guards for destructive legacy scope changes; no revision policy invented."""
from sqlalchemy import or_
from models.produccion import (
    AvanceElementoProceso, AsignacionPersonalProceso, ComponenteOT,
    MovimientoAlmacen,
)


def has_execution_history(component_ids):
    """Whether legacy cell writes would bypass normalized execution evidence."""
    if not component_ids:
        return False
    progress_ids = [row.id for row in AvanceElementoProceso.query.filter(
        AvanceElementoProceso.componente_id.in_(component_ids)
    ).all()]
    if AsignacionPersonalProceso.query.filter(AsignacionPersonalProceso.avance_id.in_(progress_ids)).first():
        return True
    from utils.schema_capabilities import get_schema_capabilities
    if get_schema_capabilities().supports_v5_production_execution:
        from models.produccion import EventoProduccion, IncidenciaProduccion
        return bool(EventoProduccion.query.filter(EventoProduccion.avance_id.in_(progress_ids)).first()
                    or IncidenciaProduccion.query.filter(or_(
                        IncidenciaProduccion.componente_id.in_(component_ids),
                        IncidenciaProduccion.avance_id.in_(progress_ids),
                    )).first())
    return False


def has_operational_history(component_ids):
    if not component_ids:
        return False
    if has_execution_history(component_ids):
        return True
    advances = AvanceElementoProceso.query.filter(AvanceElementoProceso.componente_id.in_(component_ids))
    if advances.filter(or_(AvanceElementoProceso.cantidad_completada > 0,
                           AvanceElementoProceso.fecha_inicio.isnot(None),
                           AvanceElementoProceso.fecha_fin.isnot(None))).first():
        return True
    if MovimientoAlmacen.query.filter(MovimientoAlmacen.componente_id.in_(component_ids)).first():
        return True
    fields = ['hab_real', 'arm_real', 'sol_real', 'lim_real', 'lib_real', 'gal_real', 'are_real', 'pin_real', 'des_real']
    return ComponenteOT.query.filter(ComponenteOT.id.in_(component_ids), or_(
        *(getattr(ComponenteOT, name) > 0 for name in fields),
        ComponenteOT.fecha_inicio_real.isnot(None),
        ComponenteOT.fecha_termino_real.isnot(None),
        ComponenteOT.estado_suministro.in_({'No comprado', 'En compra', 'Comprado', 'En almacén', 'Despachado'}),
    )).first() is not None
