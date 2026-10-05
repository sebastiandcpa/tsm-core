"""Explicit lot coverage, independent of a design's shared template."""
from db_config import db
from models.alcance_ot import OTAlcance, OTEstructura, OTEstructuraTipo, PLCoberturaEstructura
from models.produccion import ComponenteOT
from services import audit_trail
from services.ot_scope_service import ScopeError, require_schema, require_batches_schema
from services.scope_integrity import has_operational_history


def sync_lot_site(packing):
    """Read the current destination through coverage, never match free-text names."""
    from models.alcance_ot import Site
    rows = db.session.query(OTEstructura.site_id, Site.nombre).join(
        PLCoberturaEstructura, PLCoberturaEstructura.estructura_id == OTEstructura.id,
    ).outerjoin(Site, Site.id == OTEstructura.site_id).filter(
        PLCoberturaEstructura.pl_id == packing.id,
    ).all()
    if rows:
        names = {row.nombre for row in rows}
        packing.site = next(iter(names)) if len(names) == 1 and all(row.site_id for row in rows) else None


def link_lot(packing, structure_ids, *, actor):
    require_schema()
    require_batches_schema()
    if not isinstance(structure_ids, list) or len(structure_ids) > 500 or any(
        isinstance(value, bool) or not isinstance(value, int) or value < 1 for value in structure_ids
    ) or len(set(structure_ids)) != len(structure_ids):
        raise ScopeError('INVALID_COVERAGE', 'Selecciona estructuras válidas, sin repetirlas.')
    structures = OTEstructura.query.filter(
        OTEstructura.ot_id == packing.ot_id, OTEstructura.id.in_(structure_ids),
        OTEstructura.estado == 'ACTIVA',
    ).order_by(OTEstructura.id).with_for_update().all()
    if len(structures) != len(structure_ids):
        raise ScopeError('INVALID_COVERAGE', 'Hay estructuras retiradas o de otra OT. Recarga el alcance.')
    scopes = {row.id: row for row in OTAlcance.query.filter(
        OTAlcance.id.in_([row.alcance_id for row in structures]),
    ).with_for_update().all()}
    if any(scopes[row.alcance_id].estado != 'CONFIRMADO' for row in structures):
        raise ScopeError('SCOPE_NOT_CONFIRMED', 'Confirma el alcance antes de vincular sus estructuras.')
    previous = {row.estructura_id for row in PLCoberturaEstructura.query.filter_by(pl_id=packing.id)}
    selected = set(structure_ids)
    if previous == selected:
        sync_lot_site(packing)
        return False
    if OTEstructuraTipo.query.filter_by(pl_id=packing.id).first():
        raise ScopeError('SHARED_TEMPLATE', 'Este PL es una plantilla compartida. Desvincúlala del tipo antes de convertirlo en un lote separado.', 409)
    components = [row.id for row in ComponenteOT.query.filter_by(pl_id=packing.id)]
    if has_operational_history(components):
        raise ScopeError('COVERAGE_FROZEN', 'El lote ya tiene historial operativo. Su alcance requiere una nueva revisión.', 409)
    from utils.schema_capabilities import get_schema_capabilities
    if get_schema_capabilities().supports_labor_lots:
        from models.production_labor_intervals import ProductionLaborInterval, ProductionLaborLot
        if db.session.query(ProductionLaborLot.tramo_id).join(ProductionLaborInterval,
            ProductionLaborInterval.id == ProductionLaborLot.tramo_id).filter(
            ProductionLaborLot.packing_list_id == packing.id, ProductionLaborInterval.activo.is_(True)).first():
            raise ScopeError('COVERAGE_FROZEN', 'El lote ya tiene tramos de tareo vinculados. Conserva su alcance e historial.', 409)
    for structure_id in previous - selected:
        PLCoberturaEstructura.query.filter_by(pl_id=packing.id, estructura_id=structure_id).delete(synchronize_session=False)
    for structure_id in sorted(selected - previous):
        db.session.add(PLCoberturaEstructura(ot_id=packing.ot_id, pl_id=packing.id,
            estructura_id=structure_id, registrado_por_id=getattr(actor, 'id', None)))
    if structures:
        sites = {row.site.nombre for row in structures if row.site is not None}
        packing.site = next(iter(sites)) if len(sites) == 1 and all(row.site_id for row in structures) else None
    audit_trail.record('PL_ALCANCE_VINCULADO', entidad_tipo='packing_list', entidad_id=packing.id,
        ot_id=packing.ot_id, antes={'estructura_ids': sorted(previous)},
        despues={'estructura_ids': sorted(selected)}, actor=actor)
    db.session.flush()
    return True
