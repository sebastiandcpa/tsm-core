"""Versioned JSON boundary for the incremental React migration."""

from functools import wraps

from flask import Blueprint, current_app, jsonify, request
from flask_login import current_user

from utils.order_read_model import MAX_PAGE_SIZE, get_order_summary, list_orders
from utils.production_read_model import (
    TRACKING_ATTENTION_FILTERS,
    get_production_tracking,
    list_production_orders,
)
from utils.production_order_read_model import get_production_order_workspace


api_v1_bp = Blueprint('api_v1_bp', __name__, url_prefix='/api/v1')


def api_error(code: str, message: str, status: int):
    return jsonify({'error': {'code': code, 'message': message}}), status


def api_permission_required(permission_key):
    def decorator(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if not current_user.is_authenticated:
                return api_error(
                    'AUTHENTICATION_REQUIRED',
                    'Inicia sesión para continuar.',
                    401,
                )
            if not current_user.has_permission(permission_key):
                return api_error(
                    'PERMISSION_DENIED',
                    'No tienes permiso para consultar este recurso.',
                    403,
                )
            return view(*args, **kwargs)

        return wrapped
    return decorator


def _current_permissions():
    keys = (
        'ot.view', 'ot.create', 'ot.edit',
        'production.view', 'production.edit',
        'production.summary.view',
        'warehouse.view', 'reports.view', 'users.manage',
    )
    return [key for key in keys if current_user.has_permission(key)]


def _visible_legacy_routes(order):
    routes = order.get('legacy_routes', {})
    visible = {'orders': routes['orders']}
    if current_user.has_permission('production.view'):
        visible['production'] = routes['production']
    if (
        current_user.has_permission('production.summary.view')
        or current_user.has_permission('production.view')
    ):
        visible['tracking'] = routes['tracking']
    if current_user.has_permission('warehouse.view'):
        visible['warehouse'] = routes['warehouse']
    return visible


@api_v1_bp.get('/auth/me')
def current_session():
    if not current_user.is_authenticated:
        response = jsonify({'data': {'authenticated': False, 'user': None}})
    else:
        response = jsonify({
            'data': {
                'authenticated': True,
                'user': {
                    'id': current_user.id,
                    'display_name': current_user.nombre,
                    'roles': sorted(current_user.role_keys),
                    'permissions': _current_permissions(),
                },
            },
        })
    response.headers['Cache-Control'] = 'no-store'
    return response


def _positive_integer(name, default):
    raw_value = request.args.get(name, default)
    try:
        value = int(raw_value)
    except (TypeError, ValueError):
        return None
    return value if value > 0 else None


@api_v1_bp.get('/orders')
@api_permission_required('ot.view')
def orders_collection():
    page = _positive_integer('page', 1)
    page_size = _positive_integer('page_size', 25)
    if page is None or page_size is None or page_size > MAX_PAGE_SIZE:
        return api_error(
            'INVALID_PAGINATION',
            f'page y page_size deben ser enteros positivos; page_size máximo {MAX_PAGE_SIZE}.',
            400,
        )
    search = str(request.args.get('search') or '').strip()
    if len(search) > 100:
        return api_error('INVALID_SEARCH', 'La búsqueda admite hasta 100 caracteres.', 422)

    try:
        result = list_orders(
            page=page,
            page_size=page_size,
            search=search,
            status=request.args.get('status', ''),
        )
    except Exception:
        current_app.logger.exception('api_v1_orders_list_failed')
        return api_error(
            'ORDERS_UNAVAILABLE',
            'No se pudieron cargar las órdenes.',
            500,
        )
    return jsonify({
        'data': result.items,
        'meta': {
            'page': result.page,
            'page_size': result.page_size,
            'total': result.total,
            'total_pages': result.total_pages,
        },
    })


@api_v1_bp.get('/orders/<int:order_id>')
@api_permission_required('ot.view')
def order_resource(order_id):
    try:
        order = get_order_summary(order_id)
    except Exception:
        current_app.logger.exception(
            'api_v1_order_detail_failed', extra={'ot_id': order_id}
        )
        return api_error(
            'ORDER_UNAVAILABLE',
            'No se pudo cargar la orden.',
            500,
        )
    if order is None:
        return api_error('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
    order['legacy_routes'] = _visible_legacy_routes(order)
    return jsonify({'data': order})


@api_v1_bp.get('/production/orders')
@api_permission_required('production.view')
def production_orders_collection():
    page = _positive_integer('page', 1)
    page_size = _positive_integer('page_size', 18)
    if page is None or page_size is None or page_size > MAX_PAGE_SIZE:
        return api_error(
            'INVALID_PAGINATION',
            f'page y page_size deben ser enteros positivos; page_size máximo {MAX_PAGE_SIZE}.',
            400,
        )
    search = str(request.args.get('search') or '').strip()
    if len(search) > 100:
        return api_error('INVALID_SEARCH', 'La búsqueda admite hasta 100 caracteres.', 422)

    try:
        result = list_production_orders(
            page=page,
            page_size=page_size,
            search=search,
            status=request.args.get('status', ''),
        )
    except Exception:
        current_app.logger.exception('api_v1_production_orders_failed')
        return api_error(
            'PRODUCTION_ORDERS_UNAVAILABLE',
            'No se pudo cargar la cola de producción.',
            500,
        )
    return jsonify({
        'data': result.items,
        'meta': {
            'page': result.page,
            'page_size': result.page_size,
            'total': result.total,
            'total_pages': result.total_pages,
        },
        'summary': result.summary,
        'facets': {'statuses': result.statuses},
    })


@api_v1_bp.get('/production/orders/<int:order_id>')
@api_permission_required('production.view')
def production_order_resource(order_id):
    packing_list_id = None
    if 'packing_list_id' in request.args:
        packing_list_id = _positive_integer('packing_list_id', None)
        if packing_list_id is None:
            return api_error(
                'INVALID_PACKING_LIST',
                'packing_list_id debe ser un entero positivo.',
                422,
            )

    try:
        payload = get_production_order_workspace(order_id, packing_list_id)
    except Exception:
        current_app.logger.exception(
            'api_v1_production_order_failed', extra={'ot_id': order_id}
        )
        return api_error(
            'PRODUCTION_ORDER_UNAVAILABLE',
            'No se pudo cargar el workspace de producción.',
            500,
        )
    if payload is None:
        return api_error(
            'PRODUCTION_ORDER_NOT_FOUND',
            'La orden de producción solicitada no existe.',
            404,
        )
    if payload.pop('invalid_packing_list', False):
        return api_error(
            'PACKING_LIST_NOT_FOUND',
            'El Packing List no pertenece a esta orden.',
            404,
        )
    payload['capabilities'] = {
        'view': True,
        'edit': current_user.has_permission('production.edit'),
        'view_tracking': (
            current_user.has_permission('production.summary.view')
            or current_user.has_permission('production.view')
        ),
        'view_reports': current_user.has_permission('reports.view'),
    }
    if not payload['capabilities']['view_reports']:
        payload['legacy_routes'].pop('reports', None)
    return jsonify({'data': payload})


@api_v1_bp.get('/production/tracking')
@api_permission_required('production.summary.view')
def production_tracking_resource():
    search = str(request.args.get('search') or '').strip()
    if len(search) > 100:
        return api_error(
            'INVALID_SEARCH',
            'La búsqueda admite hasta 100 caracteres.',
            422,
        )
    attention = str(request.args.get('attention') or 'all').strip().lower()
    if attention not in TRACKING_ATTENTION_FILTERS:
        return api_error(
            'INVALID_ATTENTION_FILTER',
            'El filtro de atención solicitado no es válido.',
            422,
        )

    try:
        payload = get_production_tracking(
            search=search,
            attention=attention,
        )
    except Exception:
        current_app.logger.exception('api_v1_production_tracking_failed')
        return api_error(
            'PRODUCTION_TRACKING_UNAVAILABLE',
            'No se pudo cargar el seguimiento de producción.',
            500,
        )
    return jsonify({'data': payload})
