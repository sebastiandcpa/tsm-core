"""Small V1 lifecycle HTTP adapter; no warehouse/quality/dispatch workflow."""
from flask import current_app, jsonify, request
from flask_login import current_user
from db_config import db
from models.catalogo_ot import CatalogoOTV5
from services.production_lifecycle import LifecycleError, lifecycle_summary, transition
from utils.schema_capabilities import get_schema_capabilities


def register_lifecycle_routes(bp, api_error, permission_required):
    @bp.get('/orders/<int:order_id>/lifecycle')
    @permission_required('ot.view')
    def order_lifecycle(order_id):
        if not get_schema_capabilities().supports_v5_production_execution:
            return jsonify({'data': None})
        try:
            data = lifecycle_summary(order_id)
            admin = current_user.has_role('administrador_sistema', 'admin')
            data['can_complete'] = admin and current_user.has_permission('production.complete')
            data['can_close'] = admin and current_user.has_permission('ot.close')
            return jsonify({'data': data})
        except LifecycleError as exc:
            return api_error('ORDER_NOT_FOUND', str(exc), 404)

    @bp.post('/orders/<int:order_id>/commands/<command>')
    @permission_required('ot.view')
    def order_lifecycle_command(order_id, command):
        if command not in {'complete-production', 'close'}:
            return api_error('UNKNOWN_COMMAND', 'Comando desconocido.', 404)
        data = request.get_json(silent=True)
        if not isinstance(data, dict) or type(data.get('expected_version')) is not int or data['expected_version'] < 1:
            return api_error('INVALID_REQUEST', 'Se requiere expected_version entero positivo.', 400)
        try:
            replayed = transition(order_id, command, current_user, data['expected_version'])
            order = db.session.get(CatalogoOTV5, order_id)
            receipt = {'replayed': replayed, 'version': order.version,
                'stored_state': order.estado_operacional, 'production_status': 'COMPLETED',
                'ot_status': 'CLOSED' if order.estado_operacional == 'CERRADA' else 'ACTIVE'}
            db.session.commit()
            from controllers.mes_controller import invalidate_dashboard_cache
            invalidate_dashboard_cache()
            return jsonify({'data': receipt})
        except PermissionError as exc:
            db.session.rollback()
            return api_error('PERMISSION_DENIED', str(exc), 403)
        except LifecycleError as exc:
            db.session.rollback()
            return api_error('INVALID_TRANSITION', str(exc), 409)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('production_lifecycle_failed', extra={'order_id': order_id})
            return api_error('LIFECYCLE_FAILED', 'No se pudo guardar el cambio de estado. Recarga antes de reintentar.', 500)
