"""Protect legacy scope/execution entry points with the same OT lock/state gate."""
from functools import wraps
from flask import jsonify, request
from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import AvanceElementoProceso, ComponenteOT, PackingList
from services.production_lifecycle import LifecycleError, assert_production_writable


def production_write_guard(entity, field):
    def decorate(view):
        @wraps(view)
        def guarded(*args, **kwargs):
            data = request.get_json(silent=True)
            data = data if isinstance(data, dict) else {}
            value = kwargs.get(field, data.get(field))
            loaded = []
            if entity == 'order_code':
                order = CatalogoOT.query.filter_by(ot=str(value or '').strip().upper()).first() if data.get('modo') == 'edit' else None
                value = order.item if order else None
            elif entity == 'packing_order':
                value = value[0] if isinstance(value, list) and value else None
            if entity != 'order_code' and (isinstance(value, bool) or not str(value or '').isdigit()):
                return view(*args, **kwargs)  # Existing controller validates malformed identifiers.
            order_id = value
            if entity == 'progress':
                progress = db.session.get(AvanceElementoProceso, int(value))
                if progress is not None:
                    loaded.append(progress)
                value = progress.componente_id if progress else None
            if entity in {'component', 'progress'}:
                component = db.session.get(ComponenteOT, int(value)) if value else None
                if component is not None:
                    loaded.append(component)
                value = component.pl_id if component else None
            if entity in {'packing', 'packing_order', 'component', 'progress'}:
                packing = db.session.get(PackingList, int(value)) if value else None
                if packing is not None:
                    loaded.append(packing)
                order_id = packing.ot_id if packing else None
            try:
                if order_id:
                    assert_production_writable(int(order_id))
                    if request.blueprint == 'produccion_bp':
                        from services.simple_production import is_simple
                        if is_simple(int(order_id)):
                            raise LifecycleError('Esta OT utiliza entregables de seguimiento simple; no admite ejecución detallada ni Packing List estructurado.')
                    # La lectura que resuelve la OT ocurrió antes de esperar
                    # su bloqueo. El controlador debe leer los hijos actuales.
                    for row in loaded:
                        db.session.expire(row)
                return view(*args, **kwargs)
            except LifecycleError as exc:
                db.session.rollback()
                return jsonify({'success': False, 'error': str(exc)}), 409
        return guarded
    return decorate
