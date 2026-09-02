"""Versioned JSON boundary for the full React migration."""

import re
from functools import wraps

from flask import Blueprint, current_app, jsonify, request
from flask_login import current_user, login_user, logout_user
from werkzeug.security import check_password_hash, generate_password_hash

from db_config import db
from models.usuario import LEGACY_ROLE_ASSIGNMENTS, RolSistema, Usuario
from utils.auth import permission_required as _page_permission_required
from utils.rbac_catalog import ROLE_KEYS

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


# ---------------------------------------------------------------------------
# Auth: Login / Logout (for React SPA)
# ---------------------------------------------------------------------------

@api_v1_bp.post('/auth/login')
def api_login():
    data = request.get_json(silent=True) or {}
    username = str(data.get('username') or '').strip().lower()
    password = str(data.get('password') or '')

    if not username or not password:
        return api_error(
            'MISSING_CREDENTIALS',
            'Usuario y contraseña son obligatorios.',
            400,
        )

    user = Usuario.get_by_username(username)
    if user is None or not check_password_hash(user.password_hash, password):
        return api_error(
            'INVALID_CREDENTIALS',
            'Usuario o contraseña incorrectos.',
            401,
        )
    if not user.activo:
        return api_error(
            'ACCOUNT_DISABLED',
            'Tu cuenta está desactivada. Contacta al administrador.',
            403,
        )

    login_user(user)
    from flask import session
    session.permanent = True
    return jsonify({
        'data': {
            'authenticated': True,
            'user': {
                'id': user.id,
                'display_name': user.nombre,
                'roles': sorted(user.role_keys),
                'permissions': _current_permissions_for(user),
            },
        },
    })


@api_v1_bp.post('/auth/logout')
def api_logout():
    logout_user()
    return jsonify({'data': {'success': True}})


def _current_permissions_for(user):
    keys = (
        'ot.view', 'ot.create', 'ot.edit',
        'production.view', 'production.edit',
        'production.summary.view',
        'warehouse.view', 'reports.view', 'users.manage',
    )
    return [key for key in keys if user.has_permission(key)]


# ---------------------------------------------------------------------------
# Dashboard API (for React — reuses existing logic from mes_controller)
# ---------------------------------------------------------------------------

@api_v1_bp.get('/dashboard')
@api_permission_required('ot.view')
def dashboard_data():
    try:
        from controllers.mes_controller import (
            _dashboard_catalog_summary,
            _build_dashboard_operations_payload,
            _cached_dashboard_value,
        )
        summary = _cached_dashboard_value('summary', _dashboard_catalog_summary)
        operations = _cached_dashboard_value(
            'operations', _build_dashboard_operations_payload
        )
        return jsonify({
            'data': {
                'summary': summary,
                'operations': operations,
            },
        })
    except Exception:
        current_app.logger.exception('api_v1_dashboard_failed')
        return api_error(
            'DASHBOARD_UNAVAILABLE',
            'No se pudo cargar el dashboard.',
            500,
        )


# ---------------------------------------------------------------------------
# Warehouse API (for React — reuses existing logic from mes_controller)
# ---------------------------------------------------------------------------

@api_v1_bp.get('/warehouse/orders')
@api_permission_required('ot.view')
def warehouse_orders_collection():
    try:
        from controllers.mes_controller import _warehouse_orders
        orders = _warehouse_orders()
        return jsonify({'data': orders})
    except Exception:
        current_app.logger.exception('api_v1_warehouse_orders_failed')
        return api_error(
            'WAREHOUSE_UNAVAILABLE',
            'No se pudo cargar el catálogo de almacén.',
            500,
        )


@api_v1_bp.get('/warehouse/orders/<int:order_id>/supplies')
@api_permission_required('ot.view')
def warehouse_order_supplies(order_id):
    try:
        from controllers.mes_controller import _warehouse_supplies, _warehouse_kpis
        from models.catalogo_ot import CatalogoOT
        work_order = db.session.get(CatalogoOT, order_id)
        if work_order is None or work_order.archivado:
            return api_error('ORDER_NOT_FOUND', 'La orden no existe.', 404)
        supplies = _warehouse_supplies(work_order)
        kpis = _warehouse_kpis(supplies)
        return jsonify({
            'data': {
                'supplies': supplies,
                'kpis': kpis,
            },
        })
    except Exception:
        current_app.logger.exception('api_v1_warehouse_supplies_failed')
        return api_error(
            'WAREHOUSE_SUPPLIES_UNAVAILABLE',
            'No se pudieron cargar los requerimientos.',
            500,
        )


# ---------------------------------------------------------------------------
# Reports API (for React — simple OT list)
# ---------------------------------------------------------------------------

@api_v1_bp.get('/reports/orders')
@api_permission_required('reports.view')
def reports_orders():
    try:
        from models.catalogo_ot import CatalogoOT
        work_orders = (
            CatalogoOT.query.filter_by(archivado=False)
            .order_by(CatalogoOT.item.desc())
            .all()
        )
        return jsonify({
            'data': [
                {
                    'id': ot.item,
                    'number': ot.ot,
                    'client': ot.cliente,
                    'description': ot.descripcion or '-',
                    'status': ot.estado,
                }
                for ot in work_orders
            ],
        })
    except Exception:
        current_app.logger.exception('api_v1_reports_orders_failed')
        return api_error(
            'REPORTS_UNAVAILABLE',
            'No se pudo cargar la lista de reportes.',
            500,
        )


# ---------------------------------------------------------------------------
# User Management API (for React — admin)
# ---------------------------------------------------------------------------

_USERNAME_PATTERN = re.compile(r'^[a-z0-9._-]{3,50}$')
_MIN_PASSWORD_LENGTH = 8


@api_v1_bp.get('/users')
@api_permission_required('users.manage')
def users_collection():
    try:
        users = Usuario.query.order_by(
            Usuario.activo.desc(), Usuario.nombre.asc()
        ).all()
        roles = (
            RolSistema.query.filter_by(activo=True)
            .order_by(RolSistema.nombre.asc())
            .all()
        )
        stats = {
            'total': len(users),
            'active': sum(1 for u in users if u.activo),
            'admins': sum(u.has_role('administrador_sistema') for u in users),
            'office': sum(u.has_role('produccion_oficina') for u in users),
            'plant': sum(u.has_role('produccion_planta') for u in users),
        }
        return jsonify({
            'data': {
                'users': [
                    {
                        'id': u.id,
                        'nombre': u.nombre,
                        'username': u.username,
                        'activo': u.activo,
                        'roles': sorted(u.role_keys),
                    }
                    for u in users
                ],
                'roles': [
                    {'clave': r.clave, 'nombre': r.nombre}
                    for r in roles
                ],
                'stats': stats,
            },
        })
    except Exception:
        current_app.logger.exception('api_v1_users_list_failed')
        return api_error('USERS_UNAVAILABLE', 'No se pudieron cargar los usuarios.', 500)


@api_v1_bp.post('/users')
@api_permission_required('users.manage')
def create_user():
    data = request.get_json(silent=True) or {}
    nombre = str(data.get('nombre') or '').strip()
    username = str(data.get('username') or '').strip().lower()
    password = str(data.get('password') or '')
    role_keys = list(dict.fromkeys(data.get('roles') or []))

    if not nombre or len(nombre) > 100:
        return api_error('VALIDATION', 'El nombre es obligatorio (máx 100).', 400)
    if not _USERNAME_PATTERN.fullmatch(username):
        return api_error('VALIDATION', 'Usuario inválido (3-50 chars, minúsculas/números/._-).', 400)
    if len(password) < _MIN_PASSWORD_LENGTH:
        return api_error('VALIDATION', f'Contraseña mínimo {_MIN_PASSWORD_LENGTH} caracteres.', 400)
    if not role_keys or not set(role_keys).issubset(ROLE_KEYS):
        return api_error('VALIDATION', 'Roles inválidos.', 400)

    if Usuario.query.filter(Usuario.username == username).first():
        return api_error('DUPLICATE', 'El usuario ya existe.', 409)

    roles = (
        RolSistema.query
        .filter(RolSistema.clave.in_(role_keys), RolSistema.activo.is_(True))
        .all()
    )
    if len(roles) != len(set(role_keys)):
        return api_error('VALIDATION', 'Uno o más roles no existen.', 400)

    legacy_role = 'editor' if 'produccion_oficina' in role_keys else 'viewer'
    try:
        user = Usuario(
            nombre=nombre,
            username=username,
            rol=legacy_role,
            activo=True,
            password_hash=generate_password_hash(password),
            roles=roles,
        )
        db.session.add(user)
        db.session.commit()
        return jsonify({
            'data': {
                'id': user.id,
                'nombre': user.nombre,
                'username': user.username,
                'activo': user.activo,
                'roles': sorted(user.role_keys),
            },
        }), 201
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_create_user_failed')
        return api_error('CREATE_FAILED', 'Error al crear el usuario.', 500)


@api_v1_bp.put('/users/<int:user_id>')
@api_permission_required('users.manage')
def update_user(user_id):
    user = db.session.get(Usuario, user_id)
    if user is None:
        return api_error('NOT_FOUND', 'Usuario no encontrado.', 404)

    data = request.get_json(silent=True) or {}
    nombre = str(data.get('nombre') or '').strip()
    username = str(data.get('username') or '').strip().lower()
    activo = bool(data.get('activo', user.activo))
    role_keys = list(dict.fromkeys(data.get('roles') or []))
    new_password = str(data.get('password') or '')

    if not nombre or len(nombre) > 100:
        return api_error('VALIDATION', 'El nombre es obligatorio.', 400)
    if not _USERNAME_PATTERN.fullmatch(username):
        return api_error('VALIDATION', 'Usuario inválido.', 400)
    if not role_keys or not set(role_keys).issubset(ROLE_KEYS):
        return api_error('VALIDATION', 'Roles inválidos.', 400)
    if new_password and len(new_password) < _MIN_PASSWORD_LENGTH:
        return api_error('VALIDATION', f'Contraseña mínimo {_MIN_PASSWORD_LENGTH} chars.', 400)

    existing = Usuario.query.filter(
        Usuario.username == username, Usuario.id != user_id
    ).first()
    if existing:
        return api_error('DUPLICATE', 'El usuario ya existe.', 409)

    if user.id == current_user.id:
        existing_keys = {r.clave for r in user.roles}
        if set(role_keys) != existing_keys or not activo:
            return api_error('SELF_EDIT', 'No puedes cambiar tus roles ni desactivarte.', 403)

    roles = (
        RolSistema.query
        .filter(RolSistema.clave.in_(role_keys), RolSistema.activo.is_(True))
        .all()
    )
    if len(roles) != len(set(role_keys)):
        return api_error('VALIDATION', 'Roles inválidos.', 400)

    try:
        user.nombre = nombre
        user.username = username
        user.rol = 'editor' if 'produccion_oficina' in role_keys else 'viewer'
        user.roles = roles
        user.activo = activo
        if new_password:
            user.password_hash = generate_password_hash(new_password)
        db.session.commit()
        return jsonify({
            'data': {
                'id': user.id,
                'nombre': user.nombre,
                'username': user.username,
                'activo': user.activo,
                'roles': sorted(user.role_keys),
            },
        })
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_update_user_failed')
        return api_error('UPDATE_FAILED', 'Error al actualizar el usuario.', 500)


# ---------------------------------------------------------------------------
# Profile API (for React — own user)
# ---------------------------------------------------------------------------

@api_v1_bp.get('/profile')
def profile_data():
    if not current_user.is_authenticated:
        return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión.', 401)
    return jsonify({
        'data': {
            'id': current_user.id,
            'nombre': current_user.nombre,
            'username': current_user.username,
            'roles': sorted(current_user.role_keys),
            'activo': current_user.activo,
        },
    })


@api_v1_bp.put('/profile')
def update_profile():
    if not current_user.is_authenticated:
        return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión.', 401)

    data = request.get_json(silent=True) or {}
    nombre = str(data.get('nombre') or '').strip()
    username = str(data.get('username') or '').strip().lower()

    if not nombre:
        return api_error('VALIDATION', 'El nombre es obligatorio.', 400)
    if len(username) < 3 or ' ' in username:
        return api_error('VALIDATION', 'Usuario inválido.', 400)

    existing = Usuario.query.filter(
        Usuario.username == username, Usuario.id != current_user.id
    ).first()
    if existing:
        return api_error('DUPLICATE', 'El usuario ya existe.', 409)

    try:
        usuario = db.session.get(Usuario, current_user.id)
        usuario.nombre = nombre
        usuario.username = username
        db.session.commit()
        return jsonify({
            'data': {
                'id': usuario.id,
                'nombre': usuario.nombre,
                'username': usuario.username,
            },
        })
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_update_profile_failed')
        return api_error('UPDATE_FAILED', 'Error al actualizar el perfil.', 500)


@api_v1_bp.put('/profile/password')
def change_password():
    if not current_user.is_authenticated:
        return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión.', 401)

    data = request.get_json(silent=True) or {}
    current_password = str(data.get('current_password') or '')
    new_password = str(data.get('new_password') or '')
    confirmation = str(data.get('confirmation') or '')

    if not current_password or not new_password or not confirmation:
        return api_error('VALIDATION', 'Completa todos los campos.', 400)
    if not check_password_hash(current_user.password_hash, current_password):
        return api_error('INVALID_PASSWORD', 'La contraseña actual no es correcta.', 400)
    if len(new_password) < 8:
        return api_error('VALIDATION', 'La nueva contraseña debe tener al menos 8 caracteres.', 400)
    if new_password != confirmation:
        return api_error('VALIDATION', 'La confirmación no coincide.', 400)

    try:
        usuario = db.session.get(Usuario, current_user.id)
        usuario.password_hash = generate_password_hash(new_password)
        db.session.commit()
        return jsonify({'data': {'success': True}})
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_change_password_failed')
        return api_error('UPDATE_FAILED', 'Error al cambiar la contraseña.', 500)
