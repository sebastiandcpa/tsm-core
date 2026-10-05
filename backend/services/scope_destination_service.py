"""An explicit Sub-OT + site destination, saved in one transaction."""
from db_config import db
from models.alcance_ot import OTAlcance, OTEstructura
from models.catalogo_ot import OTSubOTEstado
from services import ot_scope_service as scope
from services.ot_scope_service import ScopeError


def save_destination(order_id, data, *, actor):
    scope.require_schema()
    scope._lock_order(order_id, ampliar=True)
    sub_id = scope._entero(data.get('sub_ot_id'), 'La Sub-OT', minimo=1, requerido=False)
    sub = db.session.get(OTSubOTEstado, sub_id) if sub_id else None
    if sub_id and (not sub or sub.ot_id != order_id or sub.estado != 'VIGENTE'):
        raise ScopeError('SUB_OT_NOT_FOUND', 'Selecciona una Sub-OT vigente de esta OT.', 404)
    if not sub_id and OTSubOTEstado.query.filter_by(ot_id=order_id, estado='VIGENTE').first():
        raise ScopeError('SUB_OT_REQUIRED', 'Selecciona la Sub-OT a la que pertenece este site.')
    items = OTAlcance.query.filter_by(ot_id=order_id, sub_ot_id=sub_id,
        granularidad='ESTRUCTURAS').filter(OTAlcance.estado != 'RETIRADO').with_for_update().all()
    item_id = data.get('alcance_id')
    if item_id:
        item = scope._alcance_vivo(order_id, scope._entero(item_id, 'El alcance', minimo=1))
        if item.sub_ot_id != sub_id or item.granularidad != 'ESTRUCTURAS':
            raise ScopeError('INVALID_SCOPE', 'El alcance seleccionado no corresponde a esta Sub-OT.')
    elif len(items) > 1:
        raise ScopeError('SCOPE_REQUIRED', 'Esta Sub-OT tiene varios alcances. Selecciona el que corresponde.')
    else:
        item = items[0] if items else scope.create_scope_item(order_id, {
            'sub_ot_id': sub_id, 'granularidad': 'ESTRUCTURAS', 'unidad': 'ESTRUCTURA',
        }, actor=actor)
    if item_id:
        scope._check_version(item, scope._version(data.get('expected_alcance_version')), 'El alcance')
    confirmation = data.get('confirmacion')
    if confirmation is not None:
        if not getattr(actor, 'has_permission', lambda _: False)('ot.scope.confirm'):
            raise ScopeError('PERMISSION_DENIED', 'No tienes permiso para confirmar cantidades.', 403)
        if not isinstance(confirmation, dict):
            raise ScopeError('INVALID_SCOPE', 'Revisa la confirmación de cantidad.')
        scope.register_clarification(order_id, item.id, {
            **confirmation, 'confirmar': True, 'expected_version': item.version,
        }, actor=actor)
    if item.estado != 'CONFIRMADO':
        raise ScopeError('SCOPE_NOT_CONFIRMED', 'Confirma la cantidad de esta Sub-OT para habilitar el site en Packing Lists.', 409)
    structure_id = data.get('estructura_id')
    if structure_id:
        structure = scope.update_structure(order_id, scope._entero(structure_id, 'La estructura', minimo=1), {
            'expected_version': data.get('expected_version'), 'alcance_id': item.id,
            'expected_alcance_version': item.version, 'motivo': data.get('motivo'),
        }, actor=actor)
    else:
        codes = {code for (code,) in db.session.query(OTEstructura.codigo).filter_by(ot_id=order_id)}
        number = 1
        while f'T{number:02d}' in codes:
            number += 1
        result = scope.create_structures(order_id, item.id, {
            'codigos': [f'T{number:02d}'], 'tipo_diseno': data.get('tipo_diseno'),
        }, actor=actor)
        structure = scope._estructura(order_id, result['ids'][0])
    if data.get('site_id') and data.get('site'):
        raise ScopeError('INVALID_SITE', 'Elige un site existente o registra uno nuevo.')
    site = scope.create_site(data['site'], actor=actor) if data.get('site') else scope._site_activo(data.get('site_id'))
    scope.assign_site(order_id, {'site_id': site.id, 'motivo': data.get('motivo'),
        'estructuras': [{'id': structure.id, 'version': structure.version}]}, actor=actor)
    return structure.id
