"""Optional physical context for tareo; no quantity or hour allocation."""
from db_config import db
from models.alcance_ot import OTAlcance, OTEstructura, OTEstructuraTipo, PLCoberturaEstructura, structure_types
from models.catalogo_ot import OTSubOT
from models.production_labor_intervals import ProductionLaborStructure
from services.production_labor_service import ProductionLaborError
from utils.schema_capabilities import get_schema_capabilities


def structure_contexts(structures):
    """Batch the small, factual scope context used by the daily selector."""
    types = structure_types([row.id for row in structures])
    kinds = {row.id: row for row in OTEstructuraTipo.query.filter(OTEstructuraTipo.id.in_(set(types.values())))} if types else {}
    scopes = {row.id: row for row in OTAlcance.query.filter(OTAlcance.id.in_({row.alcance_id for row in structures}))} if structures else {}
    subs = {row.id: row for row in OTSubOT.query.filter(OTSubOT.id.in_({row.sub_ot_id for row in scopes.values() if row.sub_ot_id}))} if scopes else {}
    result = []
    for row in structures:
        scope = scopes[row.alcance_id]
        sub = subs.get(scope.sub_ot_id)
        kind = kinds.get(types.get(row.id))
        result.append({'id': row.id, 'ot_id': row.ot_id, 'codigo': row.codigo, 'alcance_id': row.alcance_id,
            'sub_ot_id': scope.sub_ot_id, 'sub_ot': sub.numero if sub else None,
            'descripcion': scope.descripcion or (sub.descripcion if sub else None),
            'tipo_id': kind.id if kind else None, 'tipo': kind.codigo if kind else row.tipo_diseno,
            'tipo_nombre': kind.nombre if kind else None,
            'site_id': row.site_id, 'site': row.site.nombre if row.site else None})
    return result


def roster_structures(order_ids):
    if not get_schema_capabilities().supports_labor_scope or not order_ids:
        return []
    rows = OTEstructura.query.join(OTAlcance, OTEstructura.alcance_id == OTAlcance.id).filter(
        OTEstructura.ot_id.in_(order_ids), OTEstructura.estado == 'ACTIVA', OTAlcance.estado == 'CONFIRMADO',
    ).order_by(OTEstructura.ot_id, OTEstructura.codigo).all()
    return structure_contexts(rows)


def roster_lots(order_ids):
    from models.produccion import PackingList
    if not get_schema_capabilities().supports_labor_lots or not order_ids:
        return []
    rows = PackingList.query.filter(PackingList.ot_id.in_(order_ids), PackingList.archivado.is_(False)).order_by(PackingList.ot_id, PackingList.orden, PackingList.id).all()
    coverage = {}
    for link in PLCoberturaEstructura.query.filter(PLCoberturaEstructura.pl_id.in_([row.id for row in rows])):
        coverage.setdefault(link.pl_id, []).append(link.estructura_id)
    return [{'id': row.id, 'ot_id': row.ot_id, 'nombre': row.nombre, 'site': row.site,
             'estructura_ids': sorted(coverage.get(row.id, []))} for row in rows]


def interval_structures(interval_id):
    if not interval_id or not get_schema_capabilities().supports_labor_scope:
        return []
    return [row.contexto for row in ProductionLaborStructure.query.filter_by(tramo_id=interval_id).order_by(ProductionLaborStructure.estructura_id)]


def prepare_structure_context(values, interval, order_id, lot_id):
    previous = {row['id']: row for row in interval_structures(interval.id)}
    ids = values.get('estructura_ids', list(previous))
    if not isinstance(ids, list) or len(ids) > 500 or any(isinstance(value, bool) or not isinstance(value, int) or value <= 0 for value in ids) or len(set(ids)) != len(ids):
        raise ProductionLaborError('Selecciona estructuras de Alcance válidas, sin repetirlas.')
    if not ids:
        return []
    if not get_schema_capabilities().supports_labor_scope:
        raise ProductionLaborError('Relacionar el tareo con Alcance requiere la revisión 20261001_0082.', code='SCHEMA_REQUIRED')
    rows = OTEstructura.query.filter(OTEstructura.id.in_(ids), OTEstructura.ot_id == order_id).order_by(OTEstructura.id).with_for_update().all()
    if len(rows) != len(ids):
        raise ProductionLaborError('Elige estructuras de la misma OT del tramo.')
    contexts = {row['id']: row for row in structure_contexts(rows)}
    for row in rows:
        if row.id not in previous and (row.estado != 'ACTIVA' or db.session.get(OTAlcance, row.alcance_id).estado != 'CONFIRMADO'):
            raise ProductionLaborError('Elige estructuras activas de un alcance confirmado.')
    if lot_id not in (None, ''):
        covered = {row.estructura_id for row in PLCoberturaEstructura.query.filter_by(pl_id=lot_id)}
        if not set(ids).issubset(covered):
            raise ProductionLaborError('El lote seleccionado no cubre todas las estructuras del tramo. Revisa el vínculo o deja el PL pendiente.')
    # Keep the site/type at declaration time even if scope is edited later.
    return [previous.get(row.id, contexts[row.id]) for row in rows]


def save_structure_context(interval_id, contexts):
    if not get_schema_capabilities().supports_labor_scope:
        return
    previous = {row.estructura_id: row for row in ProductionLaborStructure.query.filter_by(tramo_id=interval_id)}
    selected = {row['id'] for row in contexts}
    for structure_id in previous.keys() - selected:
        db.session.delete(previous[structure_id])
    for context in contexts:
        if context['id'] not in previous:
            db.session.add(ProductionLaborStructure(tramo_id=interval_id, estructura_id=context['id'], contexto=context))


def common_photo_structures(evidence):
    """A group photograph keeps structure context only with unanimous matches."""
    sets = [set(row['id'] for row in match.get('estructuras', [])) for match in evidence]
    if not sets or not sets[0] or any(value != sets[0] for value in sets[1:]):
        return []
    return evidence[0]['estructuras']
