"""Remove an unused Packing List; preserve any imported or operational history."""
from db_config import db
from models.produccion import ComponenteOT, ImportacionPackingList, MovimientoAlmacen
from services import audit_trail
from services.ot_scope_service import ScopeError
from utils.schema_capabilities import get_schema_capabilities


def delete_unused_packing_list(packing, *, expected_version, actor):
    if expected_version != int(packing.version or 1):
        raise ScopeError('VERSION_CONFLICT', 'El Packing List cambió. Recarga antes de borrarlo.', 409)
    used = (db.session.query(ComponenteOT.id).filter_by(pl_id=packing.id).first()
        or db.session.query(ImportacionPackingList.id).filter_by(pl_id=packing.id).first()
        or db.session.query(MovimientoAlmacen.id).filter_by(packing_list_id=packing.id).first()
        or packing.fecha_inicio_real or packing.fecha_termino_real)
    capabilities = get_schema_capabilities()
    if capabilities.supports_v5_packing_list_revisions:
        from models.produccion import PackingListRevision
        used = used or db.session.query(PackingListRevision.id).filter_by(pl_id=packing.id).first()
    if capabilities.supports_labor_lots:
        from models.production_labor_intervals import ProductionLaborLot
        used = used or db.session.query(ProductionLaborLot.tramo_id).filter_by(packing_list_id=packing.id).first()
    if capabilities.supports_structure_batches:
        from models.alcance_ot import OTEstructuraTipo, PLCoberturaEstructura
        used = used or db.session.query(OTEstructuraTipo.id).filter_by(pl_id=packing.id).first()
    if used:
        raise ScopeError('PACKING_LIST_IN_USE', 'Este Packing List tiene piezas, una plantilla o historial registrado. Puedes corregir su nombre o archivarlo para conservar sus datos.', 409)
    audit_trail.record('PL_BORRADO', entidad_tipo='packing_list', entidad_id=packing.id,
        ot_id=packing.ot_id, antes={'nombre': packing.nombre, 'site': packing.site}, actor=actor)
    if capabilities.supports_structure_batches:
        PLCoberturaEstructura.query.filter_by(pl_id=packing.id).delete(synchronize_session=False)
    db.session.delete(packing)
    db.session.flush()
