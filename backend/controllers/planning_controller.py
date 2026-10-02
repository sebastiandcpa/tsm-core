"""Versioned API boundary for the planning module."""

from flask import current_app, jsonify, request
from flask_login import current_user

from db_config import db
from read_models.planning_read_model import planning_load, planning_order, planning_orders
from services.planning_service import (
    PlanningError, replace_process_plan, reprogram_commitment, update_order_plan,
)
from utils.schema_capabilities import get_schema_capabilities
from utils.plant_time import plant_day


def register_planning_routes(bp, api_error, permission_required):
    def require_schema(processes=False):
        capabilities = get_schema_capabilities()
        available = capabilities.supports_ot_plan_proceso if processes else capabilities.supports_ot_planificacion
        if available:
            return None
        revision = '20260912_0042' if processes else '20260912_0040'
        return api_error('SCHEMA_REQUIRED', f'Planeamiento requiere Database {revision} o posterior.', 409)

    def failure(exc):
        payload = {'code': exc.code, 'message': str(exc)}
        if exc.current_version is not None:
            payload['current_version'] = exc.current_version
        return jsonify({'error': payload}), exc.status

    @bp.get('/planning/orders')
    @permission_required('planning.view')
    def list_planning_orders():
        unavailable = require_schema(processes=True)
        if unavailable:
            return unavailable
        page = max(request.args.get('page', 1, type=int), 1)
        page_size = min(max(request.args.get('page_size', 25, type=int), 1), 100)
        try:
            return jsonify({'data': planning_orders(
                page=page, page_size=page_size,
                search=request.args.get('search', '').strip()[:120],
            )})
        except Exception:
            db.session.rollback()
            current_app.logger.exception('planning_orders_failed')
            return api_error('PLANNING_UNAVAILABLE', 'No se pudo cargar el tablero de planeamiento.', 500)

    @bp.get('/planning/load')
    @permission_required('planning.view')
    def get_planning_load():
        unavailable = require_schema(processes=True)
        if unavailable:
            return unavailable
        try:
            from datetime import date, timedelta

            today = plant_day()
            default_from = today - timedelta(days=today.weekday())
            date_from = date.fromisoformat(request.args.get('from') or default_from.isoformat())
            date_to = date.fromisoformat(
                request.args.get('to') or (default_from + timedelta(days=55)).isoformat()
            )
            return jsonify({'data': planning_load(date_from, date_to)})
        except ValueError as exc:
            return api_error('INVALID_PLANNING_PERIOD', str(exc), 422)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('planning_load_failed')
            return api_error('PLANNING_UNAVAILABLE', 'No se pudo calcular la carga planificada.', 500)

    @bp.get('/planning/orders/<int:order_id>')
    @permission_required('planning.view')
    def get_planning_order(order_id):
        unavailable = require_schema(processes=True)
        if unavailable:
            return unavailable
        try:
            result = planning_order(order_id)
            return jsonify({'data': result}) if result else api_error('NOT_FOUND', 'La OT no está disponible.', 404)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('planning_order_failed', extra={'ot_id': order_id})
            return api_error('PLANNING_UNAVAILABLE', 'No se pudo cargar el planeamiento de la OT.', 500)

    @bp.put('/planning/orders/<int:order_id>')
    @permission_required('planning.edit')
    def put_planning_order(order_id):
        unavailable = require_schema()
        if unavailable:
            return unavailable
        try:
            payload = request.get_json(silent=True)
            if not isinstance(payload, dict):
                raise PlanningError('INVALID_PLAN', 'Se requiere un objeto JSON.')
            _plan, order = update_order_plan(order_id, payload, current_user)
            db.session.commit()
            return jsonify({'data': planning_order(order_id), 'version': int(order.version or 1)})
        except PlanningError as exc:
            db.session.rollback()
            return failure(exc)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('planning_order_update_failed', extra={'ot_id': order_id})
            return api_error('PLANNING_SAVE_FAILED', 'No se pudo guardar el plan de la OT.', 500)

    @bp.post('/planning/orders/<int:order_id>/reprogram')
    @permission_required('planning.edit')
    def reprogram_planning_order(order_id):
        unavailable = require_schema()
        if unavailable:
            return unavailable
        try:
            payload = request.get_json(silent=True)
            if not isinstance(payload, dict):
                raise PlanningError('INVALID_PLAN', 'Se requiere un objeto JSON.')
            _plan, order = reprogram_commitment(order_id, payload, current_user)
            db.session.commit()
            return jsonify({'data': planning_order(order_id), 'version': int(order.version or 1)})
        except PlanningError as exc:
            db.session.rollback()
            return failure(exc)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('planning_order_reprogram_failed', extra={'ot_id': order_id})
            return api_error('PLANNING_SAVE_FAILED', 'No se pudo reprogramar la OT.', 500)

    @bp.put('/planning/orders/<int:order_id>/processes')
    @permission_required('planning.schedule.edit')
    def put_process_plan(order_id):
        unavailable = require_schema(processes=True)
        if unavailable:
            return unavailable
        try:
            payload = request.get_json(silent=True)
            if not isinstance(payload, dict):
                raise PlanningError('INVALID_PROCESS_PLAN', 'Se requiere un objeto JSON.')
            order = replace_process_plan(order_id, payload, current_user)
            db.session.commit()
            return jsonify({'data': planning_order(order_id), 'version': int(order.version or 1)})
        except PlanningError as exc:
            db.session.rollback()
            return failure(exc)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('planning_process_update_failed', extra={'ot_id': order_id})
            return api_error('PLANNING_SAVE_FAILED', 'No se pudo guardar el plan por proceso.', 500)
