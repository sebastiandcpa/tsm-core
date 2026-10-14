from flask import current_app, jsonify, request
from flask_login import current_user
from db_config import db
from services import order_dispatch_service as dispatch


def register_dispatch_routes(bp, api_error, permission_required):
    @bp.get('/orders/<int:order_id>/dispatch')
    @permission_required('ot.view')
    def order_dispatch(order_id):
        try:
            data = dispatch.summary(order_id)
            data['can_record'] = current_user.has_permission('ot.dispatch')
            return jsonify({'data': data})
        except dispatch.DispatchError as exc:
            db.session.rollback()
            return api_error(exc.code, exc.message, exc.status)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('order_dispatch_read_failed', extra={'ot_id': order_id})
            return api_error('DISPATCH_UNAVAILABLE', 'No se pudo consultar el despacho.', 503)

    @bp.put('/orders/<int:order_id>/dispatch')
    @permission_required('ot.dispatch')
    def record_order_dispatch(order_id):
        try:
            receipt = dispatch.record(order_id, request.get_json(silent=True), current_user)
            db.session.commit()
            from controllers.mes_controller import invalidate_dashboard_cache
            invalidate_dashboard_cache()
            return jsonify({'data': receipt})
        except dispatch.DispatchError as exc:
            db.session.rollback()
            return api_error(exc.code, exc.message, exc.status)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('order_dispatch_failed', extra={'ot_id': order_id})
            return api_error('DISPATCH_FAILED', 'No se pudo guardar el despacho. Recarga antes de reintentar.', 500)
