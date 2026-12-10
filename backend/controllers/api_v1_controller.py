"""Versioned JSON boundary for the full React migration."""

import concurrent.futures
from copy import deepcopy
import math
import os
import threading
import time
import re
from functools import wraps

from flask import Blueprint, current_app, g, jsonify, request
from flask_login import current_user, login_user, logout_user
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from db_config import db
from extensions import limiter
from models.auth_security import AuthUserPresence
from models.usuario import LEGACY_ROLE_ASSIGNMENTS, RolSistema, Usuario
from utils.auth import permission_required as _page_permission_required
from utils.clock import utc_now_aware
from utils.rbac_catalog import PERMISSION_SEED, ROLE_KEYS
from utils.plant_time import plant_day
from utils.runtime_settings import local_operational_cache_allowed
from utils.schema_capabilities import get_schema_capabilities

from read_models.order_read_model import (
    MAX_PAGE_SIZE,
    get_order_summary,
    list_orders,
    resolve_order_ref,
)
from read_models.production_read_model import (
    TRACKING_ATTENTION_FILTERS,
    get_production_tracking,
    list_production_orders,
)
from read_models.production_order_read_model import get_production_order_workspace
from read_models.execution_read_model import order_incidents
from read_models.dashboard_read_model import (
    DashboardPeriodError, build_dashboard, resolve_period,
)
from services.photo_report_builder import REPORT_TEMPLATES, TEMPLATE_BY_PROCESS, build_photo_report_html
from services.written_report_builder import validate_written_report, build_written_report_html
from services.control_report_builder import (
    COMPONENT_LIMIT, CONTROL_REPORTS, PHOTO_KINDS, build_control_report_html, validate_control_report,
)
from services.auth_security_service import (
    authenticate,
    complete_admin_password_reset,
    last_successful_logins,
    complete_required_password_change,
    normalize_username,
    password_change_required,
    pending_password_reset_requests,
    record_mfa_failure,
    record_mfa_login_success,
    request_password_reset,
)
from services import password_reset_codes
from services import mfa_service
from services.work_order_service import (
    WorkOrderConflict,
    WorkOrderNotFound,
    WorkOrderValidationError,
    apply_work_order_update,
    create_work_order,
    lock_work_order_by_id,
    validate_work_order_payload,
)
from services.ot_origin_document_service import (
    OriginAnalysisExpired,
    OriginDocumentError,
    OriginDocumentSchemaError,
    OriginDocumentStorageError,
    analyze_upload,
    confirm_origin_document,
    documentary_commitment,
)
from services import standby_service
from services.user_presence_service import (
    presence_by_user,
    record_heartbeat,
    record_sign_out,
)
from services.production_lifecycle import is_closed_state, lifecycle_state
from services.standby_service import StandbyError
from controllers.production_execution_controller import register_execution_routes
from controllers.general_production_report_controller import register_general_report_routes
from controllers.production_lifecycle_controller import register_lifecycle_routes
from controllers.production_labor_controller import register_labor_routes
from controllers.photo_inbox_controller import register_photo_inbox_routes
from controllers.production_route_controller import register_route_routes
from controllers.requirements_controller import register_requirement_routes
from controllers.planning_controller import register_planning_routes
from controllers.attendance_controller import register_attendance_routes
from controllers.notifications_controller import register_notification_routes
from controllers.support_controller import register_support_routes
from controllers.order_scope_controller import register_scope_routes
from controllers.structure_progress_controller import register_structure_progress_routes
from controllers.ot_header_photo_controller import register_header_photo_routes
from controllers.order_dispatch_controller import register_dispatch_routes
from controllers.simple_production_controller import register_simple_production_routes
from services import ot_header_photo_service as header_photos
from services import onboarding_service
from services import auth_sessions
from services.auth_security_service import validate_password
from services.auth_security_service import record_account_event

import controllers.reporte_fotografico_controller as photo_reports
from controllers.reporte_fotografico_controller import (
    REPORT_RATE_LIMIT,
    _report_rate_limit_key,
)


api_v1_bp = Blueprint('api_v1_bp', __name__, url_prefix='/api/v1')

LOGIN_IP_RATE_LIMIT = os.environ.get(
    'LOGIN_IP_RATE_LIMIT',
    os.environ.get('LOGIN_RATE_LIMIT', '5 per minute'),
)
LOGIN_USERNAME_RATE_LIMIT = os.environ.get(
    'LOGIN_USERNAME_RATE_LIMIT',
    '10 per 15 minutes',
)
PASSWORD_RESET_IP_RATE_LIMIT = os.environ.get(
    'PASSWORD_RESET_IP_RATE_LIMIT',
    '5 per hour',
)
PASSWORD_RESET_USERNAME_RATE_LIMIT = os.environ.get(
    'PASSWORD_RESET_USERNAME_RATE_LIMIT',
    '3 per hour',
)
#: Intentos de escribir el código desde una dirección; cada código además se
#: anula tras ``ATTEMPTS_PER_CODE`` fallos.
PASSWORD_RESET_CODE_CONFIRM_RATE_LIMIT = os.environ.get(
    'PASSWORD_RESET_CODE_CONFIRM_RATE_LIMIT',
    '20 per hour',
)
#: Client-side revalidation window; keeps a 4-8 user deployment from
#: re-aggregating the whole period on a short polling loop.
DASHBOARD_CLIENT_CACHE_SECONDS = max(
    0, int(os.environ.get('DASHBOARD_CLIENT_CACHE_SECONDS', '30'))
)


def api_error(code: str, message: str, status: int):
    return jsonify({'error': {'code': code, 'message': message}}), status


def _submitted_username_rate_key():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        data = {}
    return f'username:{normalize_username(data.get("username")) or "missing"}'


def _submitted_username_address_rate_key():
    """Usuario enviado + dirección, para el límite del login.

    Con sólo el usuario, diez peticiones de cualquiera dejaban al dueño de la
    cuenta sin poder entrar desde ningún lado (TSM-SEC-003). Rotar
    direcciones contra una cuenta lo frena ahora el bloqueo de cuenta
    persistente de ``auth_security_service`` (``ACCOUNT_LOCK_THRESHOLD``).
    """
    return f'{_submitted_username_rate_key()}|{request.remote_addr or "unknown"}'


@api_v1_bp.before_app_request
def enforce_required_password_change():
    """Keep an admin-reset session inside the password-change boundary."""
    # Todas las rutas de datos viven en blueprints, incluidas las antiguas.
    # La aplicación sirve fuera de ellos el shell React, recursos y salud;
    # deben seguir disponibles para completar el cambio de contraseña.
    if request.blueprint is None:
        return None
    if not current_user.is_authenticated:
        return None
    if request.endpoint in {
        'api_v1_bp.current_session',
        'api_v1_bp.api_login',
        'api_v1_bp.api_logout',
        'api_v1_bp.change_required_password',
    }:
        return None
    if password_change_required(current_user.id):
        return api_error(
            'PASSWORD_CHANGE_REQUIRED',
            'Debes cambiar la contraseña temporal antes de continuar.',
            403,
        )
    if request.endpoint in _MFA_ENROLLMENT_ENDPOINTS:
        return None
    if mfa_service.enrollment_required(current_user):
        return api_error(
            'MFA_ENROLLMENT_REQUIRED',
            'Activa el segundo factor de tu cuenta antes de continuar.',
            403,
        )
    return None


#: Rutas que siguen abiertas mientras un administrador da de alta su factor.
_MFA_ENROLLMENT_ENDPOINTS = frozenset({
    'api_v1_bp.api_mfa_status',
    'api_v1_bp.api_mfa_setup',
    'api_v1_bp.api_mfa_confirm',
})


def api_permission_required(permission_key, *alternatives):
    def decorator(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if not current_user.is_authenticated:
                return api_error(
                    'AUTHENTICATION_REQUIRED',
                    'Inicia sesión para continuar.',
                    401,
                )
            if not any(current_user.has_permission(key) for key in (permission_key, *alternatives)):
                return api_error(
                    'PERMISSION_DENIED',
                    'No tienes permiso para consultar este recurso.',
                    403,
                )
            return view(*args, **kwargs)

        return wrapped
    return decorator


def _current_permissions():
    return _current_permissions_for(current_user)


register_execution_routes(api_v1_bp, api_error, api_permission_required)
register_general_report_routes(api_v1_bp, api_error, api_permission_required)
register_lifecycle_routes(api_v1_bp, api_error, api_permission_required)
register_labor_routes(api_v1_bp, api_error, api_permission_required)
register_photo_inbox_routes(api_v1_bp, api_error, api_permission_required)
register_route_routes(api_v1_bp, api_error, api_permission_required)
register_requirement_routes(api_v1_bp, api_error, api_permission_required)
register_planning_routes(api_v1_bp, api_error, api_permission_required)
register_attendance_routes(api_v1_bp, api_error, api_permission_required)
register_notification_routes(api_v1_bp, api_error, api_permission_required)
register_support_routes(api_v1_bp, api_error, api_permission_required)
register_scope_routes(api_v1_bp, api_error, api_permission_required)
register_structure_progress_routes(api_v1_bp, api_error, api_permission_required)
from controllers.packing_progress_controller import register_packing_progress_routes
register_packing_progress_routes(api_v1_bp, api_error, api_permission_required)
register_header_photo_routes(api_v1_bp, api_error, api_permission_required)
register_dispatch_routes(api_v1_bp, api_error, api_permission_required)
register_simple_production_routes(api_v1_bp, api_error, api_permission_required)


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
                'credential_change_required': password_change_required(current_user.id),
                'mfa_enrollment_required': mfa_service.enrollment_required(current_user),
                'user': {
                    'id': current_user.id,
                    'display_name': current_user.nombre,
                    'roles': sorted(current_user.role_keys),
                    'permissions': _current_permissions(),
                    'onboarding': _onboarding_state(current_user),
                },
            },
        })
    response.headers['Cache-Control'] = 'no-store'
    return response


def _onboarding_state(user):
    """Recorridos pendientes. Informativo: nunca impide abrir la sesión."""
    try:
        return onboarding_service.state_for(user)
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_onboarding_state_failed')
        return None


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
            start_from=request.args.get('start_from', ''),
            start_to=request.args.get('start_to', ''),
            with_operational=request.args.get('include') == 'operational',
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
        'summary': result.summary,
    })


@api_v1_bp.put('/orders/<int:order_id>/note')
@api_permission_required('ot.note.edit')
def order_note_update(order_id):
    """Guarda la nota operativa vigente de una OT sin pasar por Editar OT.

    Es contexto, no edición: por eso tiene su propio permiso y no toca el
    estado, las fechas ni el avance. Un texto vacío quita la nota. Cada cambio
    queda en la auditoría con el texto anterior.
    """
    from db_config import db as session_db
    from services.order_note_service import (
        OrderNoteError, OrderNoteSchemaError, update_note,
    )

    payload = request.get_json(silent=True) or {}
    try:
        note = update_note(order_id, payload.get('texto'), actor=current_user)
        session_db.session.commit()
    except OrderNoteSchemaError as error:
        session_db.session.rollback()
        return api_error('SCHEMA_REQUIRED', str(error), 409)
    except LookupError as error:
        session_db.session.rollback()
        return api_error('NOT_FOUND', str(error), 404)
    except OrderNoteError as error:
        session_db.session.rollback()
        return api_error('INVALID_NOTE', str(error), 422)
    return jsonify({'data': note})


@api_v1_bp.post('/orders/origin-document/analyses')
def analyze_origin_document_resource():
    """Analiza el PDF de origen y devuelve la propuesta para revisión.

    No guarda nada en la OT: el PDF y la propuesta quedan en un borrador que
    caduca. Lo que se guarda es lo que la persona confirma al crear o editar
    la OT (``documento_origen`` en POST/PATCH ``/orders``).

    Sin ``order_id`` es el alta y exige ``ot.create``; con ``order_id`` compara
    contra la OT existente y exige ``ot.edit``.
    """
    if not current_user.is_authenticated:
        return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión para continuar.', 401)
    raw_order_id = str(request.form.get('order_id') or '').strip()
    order_id = None
    if raw_order_id:
        if not raw_order_id.isdigit():
            return api_error('INVALID_ORDER', 'La OT indicada no es válida.', 400)
        order_id = int(raw_order_id)
    required = 'ot.edit' if order_id is not None else 'ot.create'
    if not current_user.has_permission(required):
        return api_error(
            'PERMISSION_DENIED', 'No tienes permiso para consultar este recurso.', 403,
        )

    upload = request.files.get('file')
    if upload is None:
        return api_error('FILE_REQUIRED', 'Selecciona el PDF de la OT.', 400)
    from services.ot_origin_document_service import MAX_BYTES

    try:
        analysis = analyze_upload(
            upload.filename, upload.stream.read(MAX_BYTES + 1),
            actor=current_user, order_id=order_id,
        )
        db.session.commit()
    except OriginDocumentSchemaError as error:
        db.session.rollback()
        return api_error('SCHEMA_REQUIRED', str(error), 409)
    except OverflowError as error:
        db.session.rollback()
        return api_error('FILE_TOO_LARGE', str(error), 413)
    except LookupError as error:
        db.session.rollback()
        return api_error('ORDER_NOT_FOUND', str(error), 404)
    except OriginDocumentError as error:
        db.session.rollback()
        return api_error('INVALID_DOCUMENT', str(error), 422)
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_origin_document_analysis_failed')
        return api_error(
            'ANALYSIS_FAILED', 'No se pudo analizar el documento.', 500,
        )
    return jsonify({'data': analysis}), 201


def _origin_document_failure(exc):
    if isinstance(exc, OriginDocumentSchemaError):
        return api_error('SCHEMA_REQUIRED', str(exc), 409)
    if isinstance(exc, OriginAnalysisExpired):
        return api_error('ORIGIN_ANALYSIS_EXPIRED', str(exc), 410)
    if isinstance(exc, OriginDocumentStorageError):
        return api_error('ORIGIN_DOCUMENT_STORAGE_FAILED', str(exc), exc.status)
    return api_error('INVALID_ORIGIN_DOCUMENT', str(exc), 422)


@api_v1_bp.get('/orders/<order_ref>/identity')
# La producción de la OT (planta) lee el encabezado, los mensajes y las incidencias sin abrir Órdenes.
@api_permission_required('ot.view', 'production.order.view')
def order_identity_resource(order_ref):
    """Identidad de una OT a partir de lo que venga en la URL del navegador.

    Las rutas públicas del frontend usan el número de OT; el resto de la API
    sigue trabajando con la clave interna.  Este endpoint es el único puente
    entre ambas y es deliberadamente barato: una fila, sin calcular avances.
    """
    try:
        identity = resolve_order_ref(order_ref)
    except Exception:
        current_app.logger.exception(
            'api_v1_order_identity_failed', extra={'ot_ref': order_ref}
        )
        return api_error('ORDER_UNAVAILABLE', 'No se pudo resolver la orden.', 500)
    if identity is None:
        return api_error('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
    return jsonify({'data': identity})


@api_v1_bp.get('/orders/<int:order_id>')
# La producción de la OT (planta) lee el encabezado, los mensajes y las incidencias sin abrir Órdenes.
@api_permission_required('ot.view', 'production.order.view')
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


def _order_resource_payload(order_id):
    """Same resource shape the GET endpoint returns, for mutation responses."""
    payload = get_order_summary(order_id)
    if payload is None:
        return None
    payload['legacy_routes'] = _visible_legacy_routes(payload)
    return payload


def _work_order_failure(exc):
    if isinstance(exc, WorkOrderNotFound):
        return api_error('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
    if isinstance(exc, WorkOrderConflict):
        response, status = api_error(exc.code, exc.message, 409)
        if exc.current_version is not None:
            body = response.get_json()
            body['error']['current_version'] = exc.current_version
            response = jsonify(body)
        return response, status
    return api_error('INVALID_ORDER', str(exc), 400)


@api_v1_bp.post('/orders')
@api_permission_required('ot.create')
def create_order_resource():
    """Versioned OT creation; domain rules live in work_order_service.

    Con ``documento_origen`` (``{analisis_id, datos}``) confirma además los
    datos revisados del PDF en la misma transacción; el PDF en sí no se
    almacena.
    """
    confirmed = None
    try:
        body = request.get_json(silent=True)
        payload = validate_work_order_payload(body, mode='create')
        documento = body.get('documento_origen') if isinstance(body, dict) else None
        if documento is not None:
            payload['doc_fecha_termino'] = documentary_commitment(documento)
        order = create_work_order(payload, actor=current_user)
        if documento is not None:
            confirmed = confirm_origin_document(
                order, documento, actor=current_user, is_new=True,
            )
        db.session.commit()
    except (OriginDocumentError, OriginDocumentStorageError) as exc:
        db.session.rollback()
        return _origin_document_failure(exc)
    except (WorkOrderValidationError, WorkOrderConflict, WorkOrderNotFound) as exc:
        db.session.rollback()
        return _work_order_failure(exc)
    except IntegrityError:
        db.session.rollback()
        return _order_integrity_failure(body, 'create')
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_order_create_failed')
        return api_error(
            'ORDER_CREATE_FAILED', 'No se pudo crear la orden.', 500
        )
    return jsonify({
        'data': _order_resource_payload(order.item),
        'origin_document': confirmed,
    }), 201


def _order_integrity_failure(body, action, *, order_id=None):
    """Una restricción de la base rechazó la OT: decir cuál, no adivinar.

    Antes toda violación se informaba como «ya existe una OT con ese código»,
    también una clave foránea o un NOT NULL. Quien guardaba buscaba un
    duplicado que no existía y el fallo real no quedaba en ningún registro.
    """
    from models.catalogo_ot import CatalogoOT

    code = str((body or {}).get('ot') or '').strip() if isinstance(body, dict) else ''
    taken = CatalogoOT.query.filter(CatalogoOT.ot == code)
    if order_id is not None:
        taken = taken.filter(CatalogoOT.item != order_id)
    if code and db.session.query(taken.exists()).scalar():
        return api_error('ORDER_CODE_EXISTS', 'Ya existe una OT con ese código.', 409)
    current_app.logger.exception(f'api_v1_order_{action}_integrity_failed', extra={'ot_id': order_id})
    return api_error(
        'ORDER_CREATE_FAILED' if action == 'create' else 'ORDER_UPDATE_FAILED',
        'La base de datos rechazó la orden por una restricción de integridad.', 500,
    )


@api_v1_bp.patch('/orders/<int:order_id>')
@api_permission_required('ot.edit')
def update_order_resource(order_id):
    """Versioned OT edit under optimistic concurrency on catalogo_ot.version.

    Con ``documento_origen`` confirma el PDF cargado sobre la OT existente. Los
    datos que llegan son los que la persona eligió tras ver las diferencias; el
    término original, inmutable, nunca se reescribe.
    """
    confirmed = None
    try:
        body = request.get_json(silent=True)
        payload = validate_work_order_payload(body, mode='edit')
        documento = body.get('documento_origen') if isinstance(body, dict) else None
        order = lock_work_order_by_id(order_id)
        if order is None:
            raise WorkOrderNotFound('La OT especificada no existe.')
        # The OT code identifies the resource: the URL wins over the body.
        if payload['ot'] != order.ot:
            raise WorkOrderConflict(
                'ORDER_CODE_IMMUTABLE',
                'El código de OT no puede modificarse desde esta operación.',
                current_version=int(order.version or 1),
            )
        apply_work_order_update(order, payload, actor=current_user)
        if documento is not None:
            confirmed = confirm_origin_document(
                order, documento, actor=current_user, is_new=False,
            )
        db.session.commit()
    except (OriginDocumentError, OriginDocumentStorageError) as exc:
        db.session.rollback()
        return _origin_document_failure(exc)
    except (WorkOrderValidationError, WorkOrderConflict, WorkOrderNotFound) as exc:
        db.session.rollback()
        return _work_order_failure(exc)
    except IntegrityError:
        db.session.rollback()
        return _order_integrity_failure(request.get_json(silent=True), 'update', order_id=order_id)
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'api_v1_order_update_failed', extra={'ot_id': order_id}
        )
        return api_error(
            'ORDER_UPDATE_FAILED', 'No se pudo actualizar la orden.', 500
        )
    return jsonify({
        'data': _order_resource_payload(order_id),
        'origin_document': confirmed,
    })


@api_v1_bp.get('/orders/<int:order_id>/workspace')
# La producción de la OT (planta) lee el encabezado, los mensajes y las incidencias sin abrir Órdenes.
@api_permission_required('ot.view', 'production.order.view')
def order_workspace_resource(order_id):
    """Read-only OT detail. Operational matrix stays under Production."""
    try:
        from controllers.gestion_ot_controller import (
            _build_tracking_summary, content_access, tracking_content_for_user,
        )
        from models.documento_seguimiento import DocumentoSeguimiento
        from services.packing_progress_service import order_packing_metrics

        summary = get_order_summary(order_id)
        if summary is None:
            return api_error('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
        # ``ot.view`` abre la OT; mensajes, fotografías y documentos exigen
        # además su propio permiso de lectura. Sin él la sección llega como
        # ``None`` (sin permiso), no vacía.
        access = content_access(current_user)
        tracking = tracking_content_for_user(
            _build_tracking_summary(order_id), current_user,
        )
        schema_capabilities = get_schema_capabilities()
        documents = DocumentoSeguimiento.query.filter_by(ot_id=order_id).order_by(
            DocumentoSeguimiento.fecha_actualizacion.desc(),
            DocumentoSeguimiento.id.desc(),
        ).all() if access['documents'] else []
        uploaders = {
            user.id: user.nombre for user in Usuario.query.filter(
                Usuario.id.in_({
                    document.actualizado_por_id for document in documents
                    if document.actualizado_por_id
                } or {0})
            )
        }
        documents_by_category = {
            category: [
                {
                    'id': document.id,
                    'category': document.categoria,
                    'drive_file_id': document.drive_file_id,
                    'nombre': document.nombre,
                    'name': document.nombre,
                    'mime_type': document.mime_type,
                    'size': document.tamano,
                    'folder_name': document.carpeta_nombre,
                    'previewable': bool(document.es_previsualizable),
                    'preview_url': (
                        f'/api/seguimiento/documentos/{document.id}/contenido'
                        if document.es_previsualizable else None
                    ),
                    'download_url': f'/api/seguimiento/documentos/{document.id}/descargar',
                    'thumbnail_url': f'/api/seguimiento/documentos/{document.id}/miniatura',
                    'uploaded_by': uploaders.get(document.actualizado_por_id),
                    'fecha_actualizacion': document.fecha_actualizacion.isoformat(),
                    'updated_at': document.fecha_actualizacion.isoformat(),
                }
                for document in documents if document.categoria == category
            ]
            for category in ('reportes', 'otros')
        } if access['documents'] else None
        # A subsection that cannot be served by the live schema is reported as
        # such instead of being silently emptied or failing the whole response.
        section_errors = {}
        if not tracking.get('personnel_positions_available', True):
            section_errors['personnel_positions'] = {
                'code': 'SCHEMA_REQUIRED',
                'message': (
                    'El catálogo de puestos requiere la revisión de base de '
                    'datos 20260905_0027; el resto del seguimiento sí está '
                    'disponible.'
                ),
            }
        return jsonify({'data': {
            'order': summary,
            'tracking': {**tracking, 'section_errors': section_errors, 'packing_metrics': order_packing_metrics(order_id)},
            'documents': documents_by_category,
            'header_cover': header_photos.cover_payload(order_id) if access['photos'] else None,
            'section_errors': section_errors,
            'capabilities': {
                'edit_ot': current_user.has_permission('ot.edit'),
                # Full scope belongs to its preparers (system admin / office).
                # Labor keeps its separate, limited structure context.
                'view_scope': current_user.has_permission('ot.scope.edit'),
                # El botón lleva a /production/orders/<id>, que exige
                # `production.order.view`. Decidirlo con `production.view`
                # —que tienen nueve roles— lo mostraba a quien luego era
                # rebotado a su perfil: una acción ofrecida y negada.
                'open_production': current_user.has_permission('production.order.view'),
                # Tracking content is mutated by production.edit only.
                'manage_tracking': current_user.has_permission('production.edit'),
                # Photo report stays a Reports action (docs/TRACEABILITY_MATRIX.md).
                'generate_photo_report': current_user.has_permission('reports.generate'),
                # Lectura del contenido publicado: cada uno con su permiso.
                'view_messages': access['messages'],
                'view_photos': access['photos'],
                'edit_header_photo': header_photos.drive_available() and header_photos.can_edit(current_user),
                'header_photo_available': header_photos.available(),
                'view_documents': access['documents'],
                'tracking_documents_v2': bool(getattr(
                    schema_capabilities,
                    'supports_tracking_documents_v2',
                    False,
                )),
            },
        }})
    except ValueError:
        return api_error('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
    except Exception:
        current_app.logger.exception('api_v1_order_workspace_failed', extra={'ot_id': order_id})
        return api_error('ORDER_WORKSPACE_UNAVAILABLE', 'No se pudo cargar el detalle de la OT.', 500)


@api_v1_bp.get('/orders/<int:order_id>/incidents')
# La producción de la OT (planta) lee el encabezado, los mensajes y las incidencias sin abrir Órdenes.
@api_permission_required('ot.view', 'production.order.view')
def order_incidents_resource(order_id):
    """Read-only production incidents for the OT consultation workspace."""
    try:
        if get_order_summary(order_id) is None:
            return api_error('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
        incidents = order_incidents(order_id)
        return jsonify({
            'data': incidents,
            'meta': {'count': len(incidents), 'limit': 100},
        })
    except Exception:
        current_app.logger.exception(
            'api_v1_order_incidents_failed', extra={'ot_id': order_id}
        )
        return api_error(
            'ORDER_INCIDENTS_UNAVAILABLE',
            'No se pudieron cargar las incidencias de la OT.',
            500,
        )


@api_v1_bp.get('/orders/<int:order_id>/standby')
@api_permission_required('ot.view')
def order_standby_collection(order_id):
    """Paradas de la OT, abiertas y cerradas, con su duración derivada."""
    if get_order_summary(order_id) is None:
        return api_error('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
    try:
        rows = standby_service.standbys_for_order(order_id)
    except Exception:
        current_app.logger.exception(
            'api_v1_order_standby_failed', extra={'ot_id': order_id}
        )
        return api_error(
            'ORDER_STANDBY_UNAVAILABLE',
            'No se pudieron cargar las paradas de la OT.',
            500,
        )
    open_rows = [row for row in rows if not row.resuelto]
    return jsonify({
        'data': [standby_service.to_dict(row) for row in rows],
        'meta': {
            'count': len(rows),
            'open': len(open_rows),
            # Una OT puede estar en ejecución y detenida a la vez: esto es una
            # condición, no un estado, y no reemplaza al operacional.
            'on_standby': bool(open_rows),
            'total_hours': round(
                standby_service.total_standby_hours(order_id), 2
            ),
        },
    })


@api_v1_bp.post('/orders/<int:order_id>/standby')
@api_permission_required('ot.edit')
def open_order_standby(order_id):
    """Detiene la OT sin cambiar su estado operacional."""
    body = request.get_json(silent=True) or {}
    try:
        standby = standby_service.open_standby(
            order_id,
            motivo=body.get('motivo'),
            actor=current_user,
            severidad=str(body.get('severidad') or 'MEDIA').upper(),
            alcance=str(body.get('alcance') or 'OT').upper(),
            area_solicitante=body.get('area_solicitante'),
        )
        db.session.commit()
    except StandbyError as exc:
        db.session.rollback()
        return api_error('INVALID_STANDBY', str(exc), 400)
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'api_v1_order_standby_open_failed', extra={'ot_id': order_id}
        )
        return api_error(
            'STANDBY_OPEN_FAILED', 'No se pudo registrar la parada.', 500
        )
    return jsonify({'data': standby_service.to_dict(standby)}), 201


@api_v1_bp.post('/orders/<int:order_id>/standby/<int:standby_id>/resolve')
@api_permission_required('ot.edit')
def resolve_order_standby(order_id, standby_id):
    body = request.get_json(silent=True) or {}
    try:
        standby = standby_service.close_standby(
            standby_id, resolucion=body.get('resolucion'), actor=current_user,
        )
        if standby.ot_id != order_id:
            db.session.rollback()
            return api_error(
                'STANDBY_NOT_FOUND', 'La parada no pertenece a esta OT.', 404
            )
        db.session.commit()
    except StandbyError as exc:
        db.session.rollback()
        return api_error('INVALID_STANDBY', str(exc), 400)
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'api_v1_order_standby_resolve_failed',
            extra={'ot_id': order_id, 'standby_id': standby_id},
        )
        return api_error(
            'STANDBY_RESOLVE_FAILED', 'No se pudo resolver la parada.', 500
        )
    return jsonify({'data': standby_service.to_dict(standby)})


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
@api_permission_required('production.order.view')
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
    production_open = not is_closed_state(lifecycle_state(order_id))
    can_edit = production_open and current_user.has_permission('production.edit')
    payload['capabilities'] = {
        'view': True,
        'edit': can_edit,
        # Registrar el avance diario (planta desde el celular) sin gestionar producción.
        'record': production_open and current_user.has_permission('production.progress.record'),
        # Gestionar producción (lotes, Excel, personal, eliminar lotes o códigos): sólo el
        # administrador del sistema. Oficina y planta cambian de lote y registran el avance.
        'manage': can_edit and current_user.has_role('administrador_sistema'),
        'execute': (
            can_edit
            and payload['route_configuration']['executable']
            and get_schema_capabilities().supports_v5_production_execution
        ),
        'configure_route': (
            production_open
            and current_user.has_permission('production.process.edit')
            and not payload['route_configuration']['locked']
        ),
        'view_tracking': (
            current_user.has_permission('production.summary.view')
            or current_user.has_permission('production.view')
        ),
        'view_reports': current_user.has_permission('reports.view'),
        # El panel de avance por estructuras sólo se carga si la OT tiene
        # alguna plantilla con cobertura; una OT antigua no paga la petición.
        'structure_batches': _order_has_structure_templates(order_id),
    }
    if not payload['capabilities']['view_reports']:
        payload['legacy_routes'].pop('reports', None)
    return jsonify({'data': payload})


def _order_has_structure_templates(order_id):
    if not getattr(get_schema_capabilities(), 'supports_structure_batches', False):
        return False
    from models.alcance_ot import PLCoberturaEstructura

    return db.session.query(PLCoberturaEstructura.id).filter_by(ot_id=order_id).first() is not None


@api_v1_bp.get('/production/tracking')
# La lista de Producción: también la abre la planta (production.tracking.view), que llena el avance.
@api_permission_required('production.summary.view', 'production.tracking.view')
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
@limiter.limit(LOGIN_IP_RATE_LIMIT)
@limiter.limit(LOGIN_USERNAME_RATE_LIMIT, key_func=_submitted_username_address_rate_key)
def api_login():
    data = request.get_json(silent=True) or {}
    if not isinstance(data.get('username'), str) or not isinstance(data.get('password'), str):
        return api_error('INVALID_REQUEST', 'Usuario y contraseña deben ser texto.', 400)
    if len(data['username'].strip()) > 50 or len(data['password']) > 128:
        return api_error('INVALID_REQUEST', 'Usuario o contraseña supera el tamaño permitido.', 400)
    username = str(data.get('username') or '').strip().lower()
    password = str(data.get('password') or '')

    if not username or not password:
        return api_error(
            'MISSING_CREDENTIALS',
            'Usuario y contraseña son obligatorios.',
            400,
        )

    try:
        result, user, info = authenticate(username, password)
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_login_security_state_failed')
        return api_error(
            'LOGIN_UNAVAILABLE',
            'No pudimos iniciar sesión en este momento. Inténtalo nuevamente.',
            500,
        )

    if result == 'invalid':
        remaining = info['remaining_attempts']
        return jsonify({'error': {
            'code': 'INVALID_CREDENTIALS',
            'message': (
                'Usuario o contraseña incorrectos. '
                + ('Te queda 1 intento.' if remaining == 1 else f'Te quedan {remaining} intentos.')
            ),
            'remaining_attempts': remaining,
        }}), 401
    if result == 'locked':
        retry_after = info['retry_after_seconds']
        minutes = math.ceil(retry_after / 60)
        response = jsonify({'error': {
            'code': 'LOGIN_LOCKED',
            'message': (
                'Demasiados intentos fallidos. Podrás intentarlo nuevamente en '
                + ('1 minuto.' if minutes == 1 else f'{minutes} minutos.')
            ),
            'retry_after_seconds': retry_after,
        }})
        response.headers['Retry-After'] = str(retry_after)
        return response, 429
    if result == 'mfa_required':
        # Falta el código del segundo factor. La cookie sólo recuerda qué
        # cuenta y qué contraseña verificada esperan; los intentos se cuentan
        # en la base (services/mfa_service.py).
        from flask import session
        session.clear()
        session[_MFA_PENDING_KEY] = {
            'user_id': user.id,
            'fingerprint': info['credential_fingerprint'],
            'issued_at': int(utc_now_aware().timestamp()),
        }
        return jsonify({'data': {'authenticated': False, 'mfa_required': True, 'user': None}})

    return _complete_login(user, info['credential_fingerprint'])


#: Clave de la cookie para el ingreso que espera el código del segundo factor.
_MFA_PENDING_KEY = 'mfa_pending'
#: Minutos para escribir el código después de la contraseña.
_MFA_PENDING_SECONDS = 5 * 60


def _complete_login(user, verified_fingerprint):
    try:
        auth_sessions.start(user, verified_fingerprint=verified_fingerprint)
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_session_start_failed')
        return api_error('LOGIN_UNAVAILABLE', 'No se pudo establecer una sesión segura. Inténtalo nuevamente.', 503)
    login_user(user)
    from flask import session
    session.permanent = True
    return jsonify({
        'data': {
            'authenticated': True,
            'credential_change_required': password_change_required(user.id),
            'mfa_enrollment_required': mfa_service.enrollment_required(user),
            'user': {
                'id': user.id,
                'display_name': user.nombre,
                'roles': sorted(user.role_keys),
                'permissions': _current_permissions_for(user),
            },
        },
    })


def _pending_mfa_user():
    from flask import session
    pending = session.get(_MFA_PENDING_KEY)
    if not isinstance(pending, dict):
        return None, None
    issued_at = pending.get('issued_at')
    if not isinstance(issued_at, int) or utc_now_aware().timestamp() - issued_at > _MFA_PENDING_SECONDS:
        session.pop(_MFA_PENDING_KEY, None)
        return None, None
    user = db.session.get(Usuario, pending.get('user_id'))
    fingerprint = pending.get('fingerprint')
    if user is None or not user.activo or not isinstance(fingerprint, str):
        session.pop(_MFA_PENDING_KEY, None)
        return None, None
    return user, fingerprint


def _mfa_locked_response(factor):
    retry_after = mfa_service.retry_after_seconds(factor)
    minutes = max(1, math.ceil(retry_after / 60))
    response = jsonify({'error': {
        'code': 'MFA_LOCKED',
        'message': (
            'Demasiados códigos incorrectos. Podrás intentarlo nuevamente en '
            + ('1 minuto.' if minutes == 1 else f'{minutes} minutos.')
        ),
        'retry_after_seconds': retry_after,
    }})
    response.headers['Retry-After'] = str(retry_after)
    return response, 429


@api_v1_bp.post('/auth/mfa/verify')
@limiter.limit(LOGIN_IP_RATE_LIMIT)
def api_login_mfa_verify():
    """Segundo paso del ingreso: el código de la aplicación autenticadora."""
    user, fingerprint = _pending_mfa_user()
    if user is None:
        return api_error(
            'MFA_SESSION_EXPIRED',
            'El ingreso venció. Escribe de nuevo tu usuario y contraseña.',
            401,
        )
    factor = mfa_service.factor_for(user.id)
    if factor is None or factor.confirmed_at is None:
        from flask import session
        session.pop(_MFA_PENDING_KEY, None)
        return api_error(
            'MFA_SESSION_EXPIRED',
            'El ingreso venció. Escribe de nuevo tu usuario y contraseña.',
            401,
        )
    data = request.get_json(silent=True) or {}
    result = mfa_service.verify(factor, data.get('code'))
    if result != 'ok':
        record_mfa_failure(user)
        db.session.commit()
        if result == 'locked':
            from flask import session
            session.pop(_MFA_PENDING_KEY, None)
            return _mfa_locked_response(factor)
        return api_error('INVALID_MFA_CODE', 'El código no es válido o ya se usó. Revisa la aplicación y vuelve a intentarlo.', 401)
    from flask import session
    session.pop(_MFA_PENDING_KEY, None)
    record_mfa_login_success(user)
    return _complete_login(user, fingerprint)


def _mfa_unavailable_response():
    return api_error(
        'MFA_UNAVAILABLE',
        'La verificación en dos pasos estará disponible cuando se actualice la base de datos.',
        503,
    )


@api_v1_bp.get('/auth/mfa')
def api_mfa_status():
    if not current_user.is_authenticated:
        return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión para continuar.', 401)
    factor = mfa_service.factor_for(current_user.id)
    response = jsonify({'data': {
        'available': mfa_service.available(),
        'enabled': factor is not None and factor.confirmed_at is not None,
        'required': mfa_service.required_for_admins() and mfa_service.is_admin(current_user),
        'confirmed_at': factor.confirmed_at.isoformat() if factor is not None and factor.confirmed_at else None,
    }})
    response.headers['Cache-Control'] = 'no-store'
    return response


@api_v1_bp.post('/auth/mfa/setup')
def api_mfa_setup():
    """Genera el secreto para la aplicación autenticadora (aún sin activar)."""
    if not current_user.is_authenticated:
        return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión para continuar.', 401)
    if not mfa_service.available():
        return _mfa_unavailable_response()
    factor = mfa_service.start_enrollment(current_user)
    if factor is None:
        return api_error('MFA_ALREADY_ENABLED', 'El segundo factor ya está activo en tu cuenta.', 409)
    db.session.commit()
    response = jsonify({'data': {
        'secret': factor.secret,
        'otpauth_uri': mfa_service.provisioning_uri(factor.secret, current_user.username),
    }})
    response.headers['Cache-Control'] = 'no-store'
    return response


@api_v1_bp.post('/auth/mfa/confirm')
@limiter.limit(LOGIN_IP_RATE_LIMIT)
def api_mfa_confirm():
    if not current_user.is_authenticated:
        return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión para continuar.', 401)
    if not mfa_service.available():
        return _mfa_unavailable_response()
    data = request.get_json(silent=True) or {}
    result = mfa_service.confirm_enrollment(current_user, data.get('code'))
    if result == 'not_started':
        return api_error('MFA_NOT_STARTED', 'Primero genera la clave del segundo factor.', 409)
    if result == 'ok':
        record_account_event('MFA_ENABLED', current_user)
    db.session.commit()
    if result == 'locked':
        return _mfa_locked_response(mfa_service.factor_for(current_user.id))
    if result == 'invalid':
        return api_error('INVALID_MFA_CODE', 'El código no coincide. Revisa la hora del teléfono y vuelve a intentarlo.', 400)
    return jsonify({'data': {'enabled': True}})


@api_v1_bp.post('/auth/mfa/disable')
@limiter.limit(LOGIN_IP_RATE_LIMIT)
def api_mfa_disable():
    """Quitar el segundo factor pide la contraseña y un código vigente."""
    if not current_user.is_authenticated:
        return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión para continuar.', 401)
    if mfa_service.required_for_admins() and mfa_service.is_admin(current_user):
        return api_error('MFA_REQUIRED', 'Los administradores deben mantener el segundo factor.', 409)
    factor = mfa_service.factor_for(current_user.id)
    if factor is None or factor.confirmed_at is None:
        return api_error('MFA_NOT_ENABLED', 'Tu cuenta no tiene segundo factor activo.', 409)
    data = request.get_json(silent=True) or {}
    password = data.get('password')
    if not isinstance(password, str) or not check_password_hash(current_user.password_hash, password):
        return api_error('INVALID_CREDENTIALS', 'La contraseña no es correcta.', 400)
    result = mfa_service.verify(factor, data.get('code'))
    if result != 'ok':
        record_mfa_failure(current_user)
        db.session.commit()
        if result == 'locked':
            return _mfa_locked_response(factor)
        return api_error('INVALID_MFA_CODE', 'El código no es válido o ya se usó.', 400)
    mfa_service.remove(current_user.id)
    record_account_event('MFA_DISABLED', current_user)
    db.session.commit()
    return jsonify({'data': {'enabled': False}})


@api_v1_bp.post('/auth/logout')
def api_logout():
    try:
        auth_sessions.revoke_current()
        db.session.commit()
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_session_revocation_failed')
        return api_error('LOGOUT_UNAVAILABLE', 'No se pudo cerrar la sesión de forma segura. Vuelve a intentarlo.', 503)
    if current_user.is_authenticated:
        try:
            record_sign_out(current_user.id)
        except Exception:
            # La presencia es informativa: nunca impide cerrar sesión.
            db.session.rollback()
            current_app.logger.exception('api_v1_presence_sign_out_failed')
    logout_user()
    from flask import session
    session.clear()
    return jsonify({'data': {'success': True}})


@api_v1_bp.post('/auth/presence')
def api_presence_heartbeat():
    """Pulso liviano del SPA: la aplicación sigue abierta.

    Responde 204 sin cuerpo y no renueva la cookie de sesión (ver
    ``_PresenceAwareSessionInterface`` en app.py): una pestaña olvidada no
    debe mantener viva la sesión más allá de su vencimiento normal.
    """
    if not current_user.is_authenticated:
        return api_error('UNAUTHENTICATED', 'Sesión no iniciada.', 401)
    g.keep_session_expiry = True
    data = request.get_json(silent=True) or {}
    try:
        idle_seconds = int(data.get('idle_seconds') or 0)
    except (TypeError, ValueError):
        idle_seconds = 0
    try:
        record_heartbeat(current_user.id, idle_seconds, data.get('visible', True))
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_presence_heartbeat_failed')
    return '', 204


@api_v1_bp.post('/auth/password-reset-requests')
@limiter.limit(PASSWORD_RESET_IP_RATE_LIMIT)
@limiter.limit(
    PASSWORD_RESET_USERNAME_RATE_LIMIT,
    key_func=_submitted_username_rate_key,
)
def create_password_reset_request():
    data = request.get_json(silent=True) or {}
    if not isinstance(data.get('username'), str) or len(data['username'].strip()) > 50:
        return api_error('INVALID_REQUEST', 'El usuario debe ser texto de hasta 50 caracteres.', 400)
    username = normalize_username(data.get('username'))
    if not username:
        return api_error('MISSING_USERNAME', 'Ingresa tu usuario.', 400)
    try:
        request_password_reset(username)
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_password_reset_request_failed')
        return api_error(
            'PASSWORD_RESET_UNAVAILABLE',
            'No pudimos registrar la solicitud en este momento. Inténtalo nuevamente.',
            500,
        )
    return jsonify({
        'data': {
            'message': 'Si la cuenta existe, se registró una solicitud de restablecimiento.',
        },
    }), 202


def _submitted_identifier_rate_key():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        data = {}
    value = data.get('username')
    return f'reset-code:{(value.strip().lower() if isinstance(value, str) else "") or "missing"}'


@api_v1_bp.get('/auth/password-reset-code')
def password_reset_code_availability():
    """Si el ingreso puede ofrecer el código por correo (si no, la solicitud al administrador)."""
    return jsonify({'data': {'available': password_reset_codes.available()}})


@api_v1_bp.post('/auth/password-reset-code')
@limiter.limit(PASSWORD_RESET_IP_RATE_LIMIT)
@limiter.limit(PASSWORD_RESET_USERNAME_RATE_LIMIT, key_func=_submitted_identifier_rate_key)
def request_password_reset_code():
    data = request.get_json(silent=True) or {}
    identifier = data.get('username') if isinstance(data, dict) else None
    if not isinstance(identifier, str) or not identifier.strip():
        return api_error('MISSING_USERNAME', 'Escribe tu usuario o tu correo.', 400)
    if len(identifier.strip()) > 120:
        return api_error('INVALID_REQUEST', 'El usuario o correo es demasiado largo.', 400)
    try:
        password_reset_codes.request_code(identifier)
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_password_reset_code_failed')
        return api_error(
            'PASSWORD_RESET_UNAVAILABLE',
            'No pudimos enviar el código en este momento. Inténtalo nuevamente.',
            500,
        )
    return jsonify({'data': {
        'message': 'Si la cuenta tiene un correo registrado, le enviamos un código.',
    }}), 202


@api_v1_bp.post('/auth/password-reset-code/confirm')
@limiter.limit(PASSWORD_RESET_CODE_CONFIRM_RATE_LIMIT)
def confirm_password_reset_code():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        data = {}
    result, message = password_reset_codes.reset_with_code(
        data.get('username'),
        data.get('code'),
        data.get('password') or '',
        data.get('password_confirmation') or '',
    )
    if result == 'validation':
        return api_error('VALIDATION', message, 400)
    if result != 'success':
        return api_error('INVALID_RESET_CODE', message, 400)
    return jsonify({'data': {'success': True}})


@api_v1_bp.get('/auth/password-reset-requests')
@api_permission_required('users.manage')
def list_password_reset_requests():
    return jsonify({'data': {'requests': pending_password_reset_requests()}})


@api_v1_bp.post('/auth/password-reset-requests/<int:request_id>/complete')
@api_permission_required('users.manage')
def admin_complete_password_reset(request_id):
    data = request.get_json(silent=True) or {}
    result, message = complete_admin_password_reset(
        request_id,
        data.get('password') or '',
        data.get('password_confirmation') or '',
        current_user.id,
    )
    if result == 'validation':
        return api_error('VALIDATION', message, 400)
    if result == 'not_found':
        return api_error('RESET_REQUEST_NOT_FOUND', message, 404)
    return jsonify({'data': {'success': True}})


@api_v1_bp.post('/auth/password')
def change_required_password():
    if not current_user.is_authenticated:
        return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión para continuar.', 401)
    data = request.get_json(silent=True) or {}
    result, message = complete_required_password_change(
        current_user,
        data.get('password') or '',
        data.get('password_confirmation') or '',
    )
    if result == 'validation':
        return api_error('VALIDATION', message, 400)
    if result == 'not_required':
        return api_error('PASSWORD_CHANGE_NOT_REQUIRED', message, 409)
    auth_sessions.refresh_credential(current_user, verified_fingerprint=message)
    return jsonify({'data': {'success': True}})


#: Legacy endpoint vocabulary is normalized by ``Usuario.has_permission`` and
#: grants nothing on its own, so it must never be advertised as a capability.
_LEGACY_PERMISSION_ALIASES = frozenset({
    'produccion.ver', 'produccion.editar', 'reportes.generar',
})


def _current_permissions_for(user):
    """Effective capability union actually honoured by the server.

    Roles are additive, so this is the union across every active role.  The
    canonical catalog is not the whole story: a permission an administrator
    created through ``permissions.manage`` is enforced by ``has_permission``
    but is absent from ``PERMISSION_SEED``.  Filtering by the catalog alone
    under-reported those grants, leaving the client with a narrower capability
    set than the API enforces.
    """
    effective = {
        key for key, _label in PERMISSION_SEED if user.has_permission(key)
    }
    for role in getattr(user, 'roles', ()):
        if not role.activo:
            continue
        for permission in role.permisos:
            if permission.clave in _LEGACY_PERMISSION_ALIASES:
                continue
            if permission.clave == '*':
                continue
            effective.add(permission.clave)
    return sorted(effective)


# ---------------------------------------------------------------------------
# Dashboard API (for React — reuses existing logic from mes_controller)
# ---------------------------------------------------------------------------

#: El dashboard arma sus cifras cargando miles de filas de avance: cerca de un
#: segundo de CPU por petición. Quienes lo abren dentro de este lapso reciben
#: el mismo cálculo en vez de repetirlo cada uno; las cifras llegan con, como
#: mucho, este retraso. Cero lo desactiva.
DASHBOARD_ANALYTICS_TTL_SECONDS = max(0, int(os.environ.get('DASHBOARD_ANALYTICS_TTL_SECONDS', '30')))
_dashboard_analytics_cache = {}
_dashboard_analytics_lock = threading.Lock()


def _dashboard_analytics(period, include_confidential):
    if (DASHBOARD_ANALYTICS_TTL_SECONDS <= 0 or current_app.config.get('TESTING')
            or not local_operational_cache_allowed()):
        return build_dashboard(period, include_confidential=include_confidential)
    key = (period, include_confidential)
    now = time.monotonic()
    with _dashboard_analytics_lock:
        cached = _dashboard_analytics_cache.get(key)
        if cached and cached[0] > now:
            return cached[1]
    # Se calcula fuera del candado: otro periodo no tiene por qué esperar.
    value = build_dashboard(period, include_confidential=include_confidential)
    with _dashboard_analytics_lock:
        for stale in [k for k, (expires, _) in _dashboard_analytics_cache.items() if expires <= now]:
            _dashboard_analytics_cache.pop(stale, None)
        _dashboard_analytics_cache[key] = (time.monotonic() + DASHBOARD_ANALYTICS_TTL_SECONDS, value)
    return value


@api_v1_bp.get('/dashboard')
@api_permission_required('dashboard.view')
def dashboard_data():
    """Dashboard V2: real production analytics for one global period.

    Consultation only - nothing here mutates or stores anything.  The legacy
    catalog/operations payload is preserved under ``legacy`` so existing
    consumers keep working while the SPA moves to the analytics contract.
    """
    try:
        period = resolve_period(
            request.args.get('from'), request.args.get('to')
        )
    except DashboardPeriodError as exc:
        return api_error('INVALID_PERIOD', str(exc), 400)

    # Cost and HH have separate capabilities. Never redact the shared cached
    # object in place: another role may be allowed to read those same figures.
    include_confidential = current_user.has_permission('production.labor_cost.view')
    try:
        analytics = _dashboard_analytics(period, include_confidential)
    except Exception:
        current_app.logger.exception('api_v1_dashboard_analytics_failed')
        return api_error(
            'DASHBOARD_UNAVAILABLE', 'No se pudo cargar el dashboard.', 500,
        )

    if not any(current_user.has_permission(key) for key in (
        'dashboard.labor.view', 'production.labor.view', 'production.labor_cost.view',
    )):
        analytics = deepcopy(analytics)
        analytics.pop('confidential', None)
        for key in ('man_hours', 'participating_workers'):
            analytics['kpis'][key] = None
        analytics['charts'] = {key: [] for key in analytics['charts']}
        analytics['labor_quality'] = {
            'overtime_hours': None, 'unpriced_hours': None,
            'unpriced_records': 0, 'cost_center_hours': [],
        }
        for row in analytics['orders']:
            for key in ('man_hours', 'participating_workers', 'worker_days', 'effective_days'):
                row[key] = None
        for key in ('orders', 'lowest_progress'):
            for row in analytics['current'][key]:
                row['man_hours_period'] = None

    # The previous catalog/operations payload stays at the top level so existing
    # consumers keep working while the SPA adopts the analytics contract.  It is
    # supplementary: its failure must not take the analytics down with it.
    legacy = {'summary': None, 'operations': None}
    try:
        from controllers.mes_controller import (
            _dashboard_catalog_summary,
            _build_dashboard_operations_payload,
            _cached_dashboard_value,
        )
        legacy = {
            'summary': _cached_dashboard_value('summary', _dashboard_catalog_summary),
            'operations': _cached_dashboard_value(
                'operations', _build_dashboard_operations_payload
            ),
        }
    except Exception:
        current_app.logger.exception('api_v1_dashboard_legacy_failed')

    response = jsonify({'data': {**analytics, **legacy}})
    # A dashboard is a point-in-time read; let the client revalidate instead of
    # polling a heavier aggregate every few seconds.
    response.headers['Cache-Control'] = (
        f'private, max-age={DASHBOARD_CLIENT_CACHE_SECONDS}'
    )
    return response


# ---------------------------------------------------------------------------
# Warehouse API (for React — reuses existing logic from mes_controller)
# ---------------------------------------------------------------------------

@api_v1_bp.get('/warehouse/orders')
@api_permission_required('warehouse.view')
def warehouse_orders_collection():
    """Catálogo de almacén paginado.

    `summary` y `facets` se calculan siempre sobre el catálogo completo, no
    sobre la página: son el total de requerimientos y el contador de cada
    pestaña, y convertirlos en «los de esta página» los volvería una cifra
    distinta según dónde estuviera el usuario.
    """
    from controllers.mes_controller import (
        WAREHOUSE_MAX_PAGE_SIZE, WAREHOUSE_PAGE_SIZE, _warehouse_catalog,
    )

    page = _positive_integer('page', 1)
    page_size = _positive_integer('page_size', WAREHOUSE_PAGE_SIZE)
    if page is None or page_size is None or page_size > WAREHOUSE_MAX_PAGE_SIZE:
        return api_error(
            'INVALID_PAGINATION',
            f'page y page_size deben ser enteros positivos; page_size máximo {WAREHOUSE_MAX_PAGE_SIZE}.',
            400,
        )
    search = str(request.args.get('search') or '').strip()
    if len(search) > 100:
        return api_error('INVALID_SEARCH', 'La búsqueda admite hasta 100 caracteres.', 422)

    try:
        payload = _warehouse_catalog(
            page=page,
            page_size=page_size,
            search=search,
            state=str(request.args.get('state') or '').strip(),
        )
    except Exception:
        current_app.logger.exception('api_v1_warehouse_orders_failed')
        return api_error(
            'WAREHOUSE_UNAVAILABLE',
            'No se pudo cargar el catálogo de almacén.',
            500,
        )
    return jsonify(payload)


@api_v1_bp.get('/warehouse/orders/<int:order_id>/supplies')
@api_permission_required('warehouse.view')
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
        # Último acceso: se deriva del registro de seguridad del propio login.
        # Viaja sólo en esta respuesta, que ya exige `users.manage`, así que no
        # queda expuesto a nadie más ni hace falta un permiso nuevo.
        ultimo_acceso = last_successful_logins([u.id for u in users])
        # Presencia: activo ahora / pestaña abierta sin uso / desconectado.
        # Misma respuesta protegida, una consulta más.
        presencia = presence_by_user([u.id for u in users])
        correos = password_reset_codes.emails_by_user([u.id for u in users])
        return jsonify({
            'data': {
                'users': [
                    {
                        'id': u.id,
                        'nombre': u.nombre,
                        'username': u.username,
                        'activo': u.activo,
                        'roles': sorted(u.role_keys),
                        # None = nunca inició sesión. No se rellena con una
                        # fecha inventada para cuentas antiguas.
                        'ultimo_acceso': (
                            ultimo_acceso[u.id].isoformat()
                            if u.id in ultimo_acceso else None
                        ),
                        'presencia': presencia[u.id],
                        'email': correos.get(u.id),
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


def _user_snapshot(user):
    """Lo que define el acceso de una cuenta. Nunca la contraseña ni su hash."""
    return {
        'username': user.username,
        'nombre': user.nombre,
        'activo': bool(user.activo),
        'roles': sorted(role.clave for role in user.roles),
    }


def _record_user_event(accion, user, **kwargs):
    from services import audit_trail

    return audit_trail.record(
        accion, entidad_tipo='usuario', entidad_id=user.id, actor=current_user, **kwargs,
    )


@api_v1_bp.post('/users')
@api_permission_required('users.manage')
def create_user():
    data = request.get_json(silent=True) or {}
    if any(not isinstance(data.get(key), str) for key in ('nombre', 'username', 'password')):
        return api_error('VALIDATION', 'Nombre, usuario y contraseña deben ser texto.', 400)
    if not isinstance(data.get('roles'), list) or any(not isinstance(key, str) for key in data['roles']):
        return api_error('VALIDATION', 'Roles inválidos.', 400)
    nombre = str(data.get('nombre') or '').strip()
    username = str(data.get('username') or '').strip().lower()
    password = str(data.get('password') or '')
    role_keys = list(dict.fromkeys(data.get('roles') or []))

    if not nombre or len(nombre) > 100:
        return api_error('VALIDATION', 'El nombre es obligatorio (máx 100).', 400)
    if not _USERNAME_PATTERN.fullmatch(username):
        return api_error('VALIDATION', 'Usuario inválido (3-50 chars, minúsculas/números/._-).', 400)
    password_error = validate_password(password, password)
    if password_error:
        return api_error('VALIDATION', password_error, 400)
    if not role_keys or not set(role_keys).issubset(ROLE_KEYS):
        return api_error('VALIDATION', 'Roles inválidos.', 400)

    if Usuario.query.filter(func.lower(Usuario.username) == username).first():
        return api_error('DUPLICATE', 'El usuario ya existe.', 409)
    email = data.get('email')
    if email is not None and not isinstance(email, str):
        return api_error('VALIDATION', 'El correo debe ser texto.', 400)
    email_problem = password_reset_codes.email_error(email)
    if email_problem:
        return api_error('VALIDATION', email_problem, 400)
    if password_reset_codes.email_in_use_by_other(email, None):
        return api_error('DUPLICATE_EMAIL', 'Ese correo ya es de otro usuario.', 409)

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
        db.session.flush()
        # Sólo las cuentas nuevas ven el recorrido de bienvenida al entrar.
        onboarding_service.assign_welcome(user)
        password_reset_codes.set_email(user, email)
        _record_user_event('USUARIO_CREADO', user, despues=_user_snapshot(user))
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
    except IntegrityError:
        db.session.rollback()
        if Usuario.query.filter(func.lower(Usuario.username) == username).first():
            return api_error('DUPLICATE', 'El usuario ya existe.', 409)
        current_app.logger.exception('api_v1_create_user_integrity_failed')
        return api_error('CREATE_FAILED', 'Error al crear el usuario.', 500)
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_create_user_failed')
        return api_error('CREATE_FAILED', 'Error al crear el usuario.', 500)


@api_v1_bp.put('/users/<int:user_id>')
@api_permission_required('users.manage')
def update_user(user_id):
    user = db.session.get(Usuario, user_id, with_for_update=True, populate_existing=True)
    if user is None:
        return api_error('NOT_FOUND', 'Usuario no encontrado.', 404)

    data = request.get_json(silent=True) or {}
    if any(not isinstance(data.get(key), str) for key in ('nombre', 'username')):
        return api_error('VALIDATION', 'Nombre y usuario deben ser texto.', 400)
    if not isinstance(data.get('roles'), list) or any(not isinstance(key, str) for key in data['roles']):
        return api_error('VALIDATION', 'Roles inválidos.', 400)
    if 'activo' in data and type(data['activo']) is not bool:
        return api_error('VALIDATION', 'activo debe ser un booleano.', 400)
    if data.get('password') is not None and not isinstance(data['password'], str):
        return api_error('VALIDATION', 'La contraseña debe ser texto.', 400)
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
    if new_password:
        password_error = validate_password(new_password, new_password)
        if password_error:
            return api_error('VALIDATION', password_error, 400)

    existing = Usuario.query.filter(
        func.lower(Usuario.username) == username, Usuario.id != user_id
    ).first()
    if existing:
        return api_error('DUPLICATE', 'El usuario ya existe.', 409)

    email_sent = 'email' in data
    email = data.get('email')
    if email is not None and not isinstance(email, str):
        return api_error('VALIDATION', 'El correo debe ser texto.', 400)
    email_problem = password_reset_codes.email_error(email)
    if email_problem:
        return api_error('VALIDATION', email_problem, 400)
    if password_reset_codes.email_in_use_by_other(email, user_id):
        return api_error('DUPLICATE_EMAIL', 'Ese correo ya es de otro usuario.', 409)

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
        before = _user_snapshot(user)
        user.nombre = nombre
        user.username = username
        user.rol = 'editor' if 'produccion_oficina' in role_keys else 'viewer'
        user.roles = roles
        user.activo = activo
        if new_password:
            user.password_hash = generate_password_hash(new_password)
        if email_sent:
            password_reset_codes.set_email(user, email)
        from services import audit_trail
        audit_trail.record_change(
            'USUARIO_MODIFICADO', entidad_tipo='usuario', entidad_id=user.id,
            before=before, after=_user_snapshot(user), actor=current_user,
        )
        if new_password:
            _record_user_event('USUARIO_CONTRASENA_RESTABLECIDA', user, metadata={'via': 'edicion_de_cuenta'})
            verified_fingerprint = auth_sessions.credential_fingerprint(user)
        db.session.commit()
        if new_password and user.id == current_user.id:
            auth_sessions.refresh_credential(user, verified_fingerprint=verified_fingerprint)
        return jsonify({
            'data': {
                'id': user.id,
                'nombre': user.nombre,
                'username': user.username,
                'activo': user.activo,
                'roles': sorted(user.role_keys),
            },
        })
    except IntegrityError:
        db.session.rollback()
        if Usuario.query.filter(func.lower(Usuario.username) == username, Usuario.id != user_id).first():
            return api_error('DUPLICATE', 'El usuario ya existe.', 409)
        current_app.logger.exception('api_v1_update_user_integrity_failed')
        return api_error('UPDATE_FAILED', 'Error al actualizar el usuario.', 500)
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_update_user_failed')
        return api_error('UPDATE_FAILED', 'Error al actualizar el usuario.', 500)


# Account plumbing dies with the account. Everything else that points at a user
# is operational attribution — who created an OT, who reported an incident, who
# was assigned to a process — and must survive, so deletion is refused instead
# of letting the SET NULL rules quietly erase authorship.
_ACCOUNT_ONLY_USER_TABLES = frozenset({
    'usuario_roles',
    'auth_login_state',
    'auth_password_reset_requests',
    'auth_security_events',
    'auth_user_presence',
    'auth_sessions',
    'auth_mfa_factors',
    'auth_user_emails',
    'auth_password_reset_codes',
    # Estado personal de la campana: qué recibió, qué silenció, qué vio. No es
    # autoría de nada; la confirmación de lectura de un mensaje sí lo es y por
    # eso no está aquí.
    'notificacion_destinatarios',
    'notificacion_suscripciones',
    'notificacion_alertas_vistas',
    # Si la cuenta tiene pendiente o ya hizo el recorrido de bienvenida.
    'usuario_recorridos',
})


def _user_operational_references(user_id):
    """Rows outside account plumbing that still attribute work to this user."""
    references = {}
    for table in db.metadata.sorted_tables:
        if table.name in _ACCOUNT_ONLY_USER_TABLES:
            continue
        for column in table.columns:
            if not any(
                fk.column.table.name == 'usuarios' for fk in column.foreign_keys
            ):
                continue
            total = (
                db.session.query(func.count())
                .select_from(table)
                .filter(column == user_id)
                .scalar()
            ) or 0
            if total:
                references[f'{table.name}.{column.name}'] = int(total)
    return references


@api_v1_bp.get('/users/<int:user_id>/deletion-preview')
@api_permission_required('users.manage')
def user_deletion_preview(user_id):
    """Tell the admin up front whether this account can be erased."""
    user = db.session.get(Usuario, user_id)
    if user is None:
        return api_error('NOT_FOUND', 'Usuario no encontrado.', 404)
    try:
        references = _user_operational_references(user_id)
    except Exception:
        current_app.logger.exception('api_v1_user_deletion_preview_failed')
        return api_error(
            'DELETION_PREVIEW_FAILED',
            'No se pudo verificar el historial del usuario.',
            500,
        )
    return jsonify({
        'data': {
            'id': user.id,
            'username': user.username,
            'nombre': user.nombre,
            'deletable': not references and user.id != current_user.id,
            'is_self': user.id == current_user.id,
            'reference_count': sum(references.values()),
            'references': references,
        },
    })


@api_v1_bp.delete('/users/<int:user_id>')
@api_permission_required('users.manage')
def delete_user(user_id):
    """Erase an account outright.

    This is not deactivation: it removes the credential and its role links for
    good. It only applies to accounts that never touched operations (a typo, a
    duplicate, a test account). Anything with production history keeps its
    identity and must be deactivated instead.
    """
    user = db.session.get(Usuario, user_id)
    if user is None:
        return api_error('NOT_FOUND', 'Usuario no encontrado.', 404)

    if user.id == current_user.id:
        return api_error('SELF_DELETE', 'No puedes eliminar tu propia cuenta.', 403)

    if user.has_role('administrador_sistema'):
        remaining_admins = sum(
            1
            for candidate in Usuario.query.filter(Usuario.id != user_id).all()
            if candidate.activo and candidate.has_role('administrador_sistema')
        )
        if remaining_admins == 0:
            return api_error(
                'LAST_ADMIN',
                'No puedes eliminar al último administrador activo del sistema.',
                409,
            )

    try:
        references = _user_operational_references(user_id)
        if references:
            total = sum(references.values())
            return api_error(
                'USER_HAS_HISTORY',
                'Este usuario tiene '
                f'{total} referencia(s) en la operación (OT, producción, '
                'documentos o mensajes). Eliminarlo borraría esa autoría: '
                'desactívalo en su lugar.',
                409,
            )

        username = user.username
        nombre = user.nombre
        _record_user_event('USUARIO_ELIMINADO', user, antes=_user_snapshot(user))
        user.roles = []
        AuthUserPresence.query.filter_by(user_id=user_id).delete(
            synchronize_session=False
        )
        from services.notification_service import forget_user
        forget_user(user_id)
        onboarding_service.forget_user(user_id)
        db.session.delete(user)
        db.session.commit()
        current_app.logger.info(
            'api_v1_user_deleted',
            extra={'deleted_username': username, 'actor_id': current_user.id},
        )
        return jsonify({
            'data': {'id': user_id, 'username': username, 'nombre': nombre, 'deleted': True},
        })
    except IntegrityError:
        db.session.rollback()
        return api_error(
            'USER_HAS_HISTORY',
            'El usuario está referenciado por registros operativos: '
            'desactívalo en su lugar.',
            409,
        )
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_delete_user_failed')
        return api_error('DELETE_FAILED', 'Error al eliminar el usuario.', 500)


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
    if not isinstance(data.get('nombre'), str) or not isinstance(data.get('username'), str):
        return api_error('VALIDATION', 'El nombre y el usuario deben ser texto.', 400)
    nombre = data['nombre'].strip()
    username = data['username'].strip().lower()

    if not nombre or len(nombre) > 100:
        return api_error('VALIDATION', 'El nombre es obligatorio (máximo 100 caracteres).', 400)
    if not _USERNAME_PATTERN.fullmatch(username):
        return api_error('VALIDATION', 'Usuario inválido.', 400)

    existing = Usuario.query.filter(
        func.lower(Usuario.username) == username, Usuario.id != current_user.id
    ).first()
    if existing:
        return api_error('DUPLICATE', 'El usuario ya existe.', 409)

    try:
        usuario = db.session.get(Usuario, current_user.id, with_for_update=True, populate_existing=True)
        before = (usuario.nombre, usuario.username)
        usuario.nombre = nombre
        usuario.username = username
        if before != (usuario.nombre, usuario.username):
            record_account_event('PROFILE_UPDATED', usuario)
        db.session.commit()
        return jsonify({
            'data': {
                'id': usuario.id,
                'nombre': usuario.nombre,
                'username': usuario.username,
            },
        })
    except IntegrityError:
        db.session.rollback()
        if Usuario.query.filter(func.lower(Usuario.username) == username, Usuario.id != current_user.id).first():
            return api_error('DUPLICATE', 'El usuario ya existe.', 409)
        current_app.logger.exception('api_v1_update_profile_integrity_failed')
        return api_error('UPDATE_FAILED', 'Error al actualizar el perfil.', 500)
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_update_profile_failed')
        return api_error('UPDATE_FAILED', 'Error al actualizar el perfil.', 500)


@api_v1_bp.put('/profile/password')
def change_password():
    if not current_user.is_authenticated:
        return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión.', 401)

    data = request.get_json(silent=True) or {}
    if any(not isinstance(data.get(key), str) for key in ('current_password', 'new_password', 'confirmation')):
        return api_error('VALIDATION', 'Las contraseñas deben ser texto.', 400)
    current_password = data['current_password']
    new_password = data['new_password']
    confirmation = data['confirmation']

    if not current_password or not new_password or not confirmation:
        return api_error('VALIDATION', 'Completa todos los campos.', 400)
    validation_error = validate_password(new_password, confirmation)
    if validation_error or len(current_password) > 128:
        return api_error('VALIDATION', validation_error or 'La contraseña actual supera el máximo permitido.', 400)

    try:
        usuario = db.session.get(Usuario, current_user.id, with_for_update=True, populate_existing=True)
        if not check_password_hash(usuario.password_hash, current_password):
            db.session.rollback()
            return api_error('INVALID_PASSWORD', 'La contraseña actual no es correcta.', 400)
        usuario.password_hash = generate_password_hash(new_password)
        verified_fingerprint = auth_sessions.credential_fingerprint(usuario)
        record_account_event('PASSWORD_CHANGED', usuario)
        db.session.commit()
        auth_sessions.refresh_credential(usuario, verified_fingerprint=verified_fingerprint)
        return jsonify({'data': {'success': True}})
    except Exception:
        db.session.rollback()
        current_app.logger.exception('api_v1_change_password_failed')
        return api_error('UPDATE_FAILED', 'Error al cambiar la contraseña.', 500)


# ---------------------------------------------------------------------------
# Photographic report API (for React — server-side HTML generation)
# ---------------------------------------------------------------------------

_MAX_REPORT_DATE_LENGTH = 20
#: Lo que la persona escribe sobre un proceso: un párrafo, no un informe.
_MAX_REPORT_DESCRIPTION_LENGTH = 600
_MAX_REPORT_DESCRIPTIONS = 60
_MAX_REPORT_PROCESS_NAME_LENGTH = 100
_MAX_REPORT_SITE_LENGTH = 150


def _report_selection_keys(raw_items):
    """Traduce el array JSON de imágenes seleccionadas al formato de clave
    heredado "proceso::id::etiqueta" que consume `_parse_selected_images`,
    sin duplicar ninguna de sus validaciones."""
    if not isinstance(raw_items, list):
        raise ValueError('La selección de imágenes no es válida.')

    keys = []
    data_uri_by_id = {}
    for item in raw_items:
        if not isinstance(item, dict):
            raise ValueError('La selección de imágenes no es válida.')

        process_name = str(item.get('process_name') or '').strip()
        image_id = str(item.get('image_id') or '').strip()
        image_label = str(item.get('image_label') or '').strip()
        if '::' in process_name or '::' in image_id or '::' in image_label:
            raise ValueError('La selección de imágenes no es válida.')

        data_uri = item.get('data_uri')
        if data_uri is not None and not isinstance(data_uri, str):
            raise ValueError('La selección de imágenes no es válida.')

        keys.append(f'{process_name}::{image_id}::{image_label}')
        if data_uri:
            data_uri_by_id[image_id] = data_uri

    return keys, data_uri_by_id


def _group_report_processes(results, descriptions=None):
    """Agrupa las imágenes procesadas por proceso, fijando 'MATERIA PRIMA'
    primero — igual que el antiguo `generar_reporte_pdf`.

    `descriptions` lleva lo que la persona escribió sobre cada proceso, por
    nombre; se imprime tal cual bajo sus fotos.
    """
    descriptions = descriptions or {}
    processes_map = {}
    for result in results:
        process_name = result['process_name']
        processes_map.setdefault(
            process_name,
            {
                'nombre': process_name,
                'imagenes': [],
                'descripcion': descriptions.get(process_name, ''),
            },
        )['imagenes'].append(result['image'])

    raw_material_key = next(
        (key for key in processes_map if 'MATERIA PRIMA' in key.upper()),
        None,
    )
    final_processes = (
        [processes_map.pop(raw_material_key)] if raw_material_key else []
    )
    final_processes.extend(processes_map.values())
    return final_processes


#: Reportes fotográficos que se arman a la vez. Cada uno mantiene vivos hasta
#: REPORT_WORKERS bitmaps: dos reportes con 3 hilos medían ~760 MB, así que un
#: tercero podía agotar la memoria del contenedor y reiniciarlo con las
#: peticiones de todos adentro. El siguiente espera su turno un momento y, si
#: no llega, recibe un aviso para reintentar en vez de tumbar el servicio.
MAX_CONCURRENT_REPORTS = max(1, int(os.environ.get('MAX_CONCURRENT_REPORTS', '2')))
REPORT_SLOT_WAIT_SECONDS = max(0.0, float(os.environ.get('REPORT_SLOT_WAIT_SECONDS', '30')))
_report_slots = threading.BoundedSemaphore(MAX_CONCURRENT_REPORTS)


@api_v1_bp.post('/production/orders/<int:order_id>/photo-report')
@api_permission_required('reports.generate')
@limiter.limit(
    REPORT_RATE_LIMIT,
    methods=['POST'],
    key_func=_report_rate_limit_key,
)
def generate_photo_report(order_id):
    if not _report_slots.acquire(timeout=REPORT_SLOT_WAIT_SECONDS):
        current_app.logger.warning(
            'report_slots_busy',
            extra={'ot_id': order_id, 'user_id': current_user.get_id(), 'slots': MAX_CONCURRENT_REPORTS},
        )
        return api_error(
            'REPORTS_BUSY',
            'Se están generando otros reportes en este momento. Inténtalo de nuevo en un minuto.',
            429,
        )
    try:
        return _build_photo_report(order_id)
    finally:
        _report_slots.release()


def _build_photo_report(order_id, progress_report=None, control_kind=None):
    if photo_reports.Image is None:
        return api_error(
            'IMAGE_LIBRARY_UNAVAILABLE',
            'Pillow no está disponible en el servidor.',
            500,
        )

    try:
        data = request.get_json(silent=True) or {}
        raw_items = data.get('selected_images') or []

        if not raw_items:
            return api_error('MISSING_SELECTION', 'No se seleccionaron imágenes.', 400)
        if not isinstance(raw_items, list):
            return api_error(
                'INVALID_IMAGE_SELECTION', 'La selección de imágenes no es válida.', 400
            )
        if len(raw_items) > photo_reports.MAX_REPORT_IMAGES:
            return api_error(
                'TOO_MANY_IMAGES',
                f'Solo se permiten {photo_reports.MAX_REPORT_IMAGES} imágenes por reporte.',
                413,
            )

        structure_custom = str(data.get('structure_custom') or '').strip()
        if len(structure_custom) > photo_reports.MAX_REPORT_TEXT_LENGTH:
            return api_error(
                'INVALID_REPORT_TEXT', 'La descripción del reporte es demasiado extensa.', 400
            )

        date_custom = str(data.get('date_custom') or '').strip()
        if len(date_custom) > _MAX_REPORT_DATE_LENGTH:
            return api_error('INVALID_REPORT_DATE', 'La fecha del reporte no es válida.', 400)

        # Sin plantilla, el formato histórico: los clientes anteriores no la envían.
        template = str(data.get('template') or TEMPLATE_BY_PROCESS).strip()
        if template not in REPORT_TEMPLATES:
            return api_error('INVALID_REPORT_TEMPLATE', 'La plantilla del reporte no es válida.', 400)

        site_custom = str(data.get('site_custom') or '').strip()
        if len(site_custom) > _MAX_REPORT_SITE_LENGTH:
            return api_error('INVALID_REPORT_SITE', 'El site del reporte es demasiado largo.', 400)

        # Sólo cambian los datos impresos; la identidad y los datos de la OT se conservan.
        header_overrides = {}
        for field, report_key, limit in (
            ('client_custom', 'cliente', 200),
            ('order_number_custom', 'ot', 50),
            ('process_custom', 'proceso', _MAX_REPORT_PROCESS_NAME_LENGTH),
        ):
            if field not in data:
                continue
            value = data[field]
            if not isinstance(value, str) or len(value.strip()) > limit:
                return api_error('INVALID_REPORT_HEADER', 'Revisa los datos generales del reporte.', 400)
            header_overrides[report_key] = value.strip()

        raw_descriptions = data.get('process_descriptions') or {}
        if (
            not isinstance(raw_descriptions, dict)
            or len(raw_descriptions) > _MAX_REPORT_DESCRIPTIONS
            or any(
                not isinstance(name, str) or not isinstance(text, str)
                or len(name) > _MAX_REPORT_PROCESS_NAME_LENGTH
                or len(text) > _MAX_REPORT_DESCRIPTION_LENGTH
                for name, text in raw_descriptions.items()
            )
        ):
            return api_error(
                'INVALID_REPORT_DESCRIPTION',
                f'Cada descripción admite hasta {_MAX_REPORT_DESCRIPTION_LENGTH} caracteres.',
                400,
            )
        process_descriptions = {
            name: text.strip() for name, text in raw_descriptions.items() if text.strip()
        }

        try:
            raw_keys, data_uri_by_id = _report_selection_keys(raw_items)
            selected_images = photo_reports._parse_selected_images(raw_keys)
        except ValueError as error:
            return api_error('INVALID_IMAGE_SELECTION', str(error), 400)

        if progress_report is not None:
            if [p['id'] for p in progress_report['photos']] != [item['image_id'] for item in selected_images]:
                return api_error('INVALID_IMAGE_SELECTION', 'Las fotos y sus descripciones deben conservar el mismo orden.', 400)

        if len(selected_images) > photo_reports.MAX_REPORT_IMAGES:
            return api_error(
                'TOO_MANY_IMAGES',
                f'Solo se permiten {photo_reports.MAX_REPORT_IMAGES} imágenes por reporte.',
                413,
            )

        local_images = [item for item in selected_images if item['is_local']]
        if len(local_images) > photo_reports.MAX_REPORT_LOCAL_IMAGES:
            return api_error(
                'TOO_MANY_LOCAL_IMAGES',
                f'Solo se permiten {photo_reports.MAX_REPORT_LOCAL_IMAGES} imágenes locales por reporte.',
                413,
            )

        from models.catalogo_ot import CatalogoOT
        ot_object = db.session.get(CatalogoOT, order_id)
        if ot_object is None:
            return api_error('ORDER_NOT_FOUND', 'La OT no existe.', 404)

        if progress_report is not None and all(item['is_local'] for item in selected_images):
            folder_found, available_images = True, []
        else:
            drive_service = photo_reports.get_drive_service()
            if drive_service is None:
                return api_error(
                    'DRIVE_UNAVAILABLE', 'No fue posible conectar con Google Drive.', 503
                )

            folder_found, available_images = photo_reports.images_for_report(
                drive_service, ot_object,
            )
        if not folder_found:
            return api_error(
                'PHOTO_FOLDER_NOT_FOUND',
                'No se encontró la carpeta de fotografías de esta OT.',
                404,
            )

        available_by_id = {
            str(image.get('id')): image
            for image in available_images
            if image.get('id')
        }

        drive_selected_ids = {
            item['image_id'] for item in selected_images if not item['is_local']
        }
        unauthorized_ids = drive_selected_ids.difference(available_by_id)
        if unauthorized_ids:
            current_app.logger.warning(
                'report_image_not_in_ot',
                extra={
                    'ot_id': order_id,
                    'user_id': current_user.get_id(),
                    'invalid_count': len(unauthorized_ids),
                },
            )
            return api_error(
                'IMAGE_NOT_OWNED',
                'Una o más imágenes no pertenecen a la carpeta de esta OT.',
                409,
            )

        # A published photograph is stored as a reference: the row knows its
        # Drive id and its name, never its MIME type or its size. The guards
        # below need both, so Drive is asked about the *selected* files only —
        # never about the folder they live in. Without this every OT that has
        # published evidence failed its own report with INVALID_IMAGE_TYPE,
        # because an absent mimeType can never start with "image/".
        needs_metadata = [
            image_id for image_id in drive_selected_ids
            if not data_uri_by_id.get(image_id)
            and not (
                str(available_by_id[image_id].get('mimeType') or '')
                and str(available_by_id[image_id].get('size') or '')
            )
        ]
        if needs_metadata:
            from services import drive_media
            described = drive_media.describe_files(drive_service, needs_metadata)
            for image_id, metadata in described.items():
                available_by_id[image_id] = {**available_by_id[image_id], **metadata}
            missing = [image_id for image_id in needs_metadata if image_id not in described]
            if missing:
                return api_error(
                    'IMAGE_METADATA_UNAVAILABLE',
                    'Google Drive no describió una de las fotografías seleccionadas.',
                    502,
                )

        client_images = {}
        client_total_bytes = 0
        local_total_bytes = 0
        estimated_total_bytes = 0

        for item in selected_images:
            image_id = item['image_id']
            client_value = data_uri_by_id.get(image_id)

            if item['is_local'] and not client_value:
                return api_error(
                    'MISSING_LOCAL_IMAGE_DATA', 'Una imagen local no contiene datos.', 400
                )

            if client_value:
                try:
                    image_bytes, _ = photo_reports._decode_client_image(client_value)
                    # Abrirla ahora evita enviar archivos inválidos a los hilos.
                    test_image = photo_reports._open_validated_image(image_bytes)
                    test_image.close()
                except ValueError as error:
                    return api_error('IMAGE_TOO_LARGE', str(error), 413)

                client_images[image_id] = image_bytes
                client_total_bytes += len(image_bytes)
                estimated_total_bytes += len(image_bytes)
                if item['is_local']:
                    local_total_bytes += len(image_bytes)
                continue

            metadata = available_by_id[image_id]
            mime_type = str(metadata.get('mimeType') or '')
            declared_size = int(metadata.get('size') or 0)
            if not mime_type.startswith('image/'):
                return api_error(
                    'INVALID_IMAGE_TYPE', 'Uno de los archivos seleccionados no es una imagen.', 422
                )
            if declared_size <= 0 or declared_size > photo_reports.MAX_REPORT_IMAGE_BYTES:
                return api_error('IMAGE_TOO_LARGE', 'Una imagen supera el tamaño permitido.', 413)
            estimated_total_bytes += declared_size

        if client_total_bytes > photo_reports.MAX_REPORT_TOTAL_BYTES:
            return api_error(
                'TOTAL_SIZE_EXCEEDED', 'Las imágenes enviadas superan el límite total permitido.', 413
            )
        if local_total_bytes > photo_reports.MAX_REPORT_LOCAL_TOTAL_BYTES:
            return api_error(
                'LOCAL_TOTAL_SIZE_EXCEEDED', 'Las imágenes locales superan el límite total permitido.', 413
            )
        if estimated_total_bytes > photo_reports.MAX_REPORT_SOURCE_TOTAL_BYTES:
            return api_error(
                'TOTAL_SIZE_EXCEEDED', 'El conjunto de imágenes supera el tamaño total permitido.', 413
            )

        report_ot = ot_object.to_dict()
        report_ot.update(header_overrides)
        if 'structure_custom' in data:
            report_ot['descripcion'] = structure_custom
        if 'date_custom' in data:
            report_ot['fecha_iniciado'] = date_custom
        if 'site_custom' in data:
            report_ot['site'] = site_custom

        flask_app = current_app._get_current_object()

        def process_image(item):
            image_id = item['image_id']
            process_name = item['process_name']
            with flask_app.app_context():
                try:
                    if image_id in client_images:
                        image = photo_reports._open_validated_image(client_images[image_id])
                        prepared = control_kind and any(p['id'] == image_id and p.get('prepared') for p in progress_report['photos'])
                        if control_kind and progress_report['cropBottom'] and not prepared:
                            cropped = image.crop((0, 0, image.width, max(1, round(image.height * (1 - progress_report['cropBottom'] / 100)))))
                            image.close()
                            image = cropped
                        encoded, encoded_size = photo_reports._prepare_report_image(
                            image, already_cropped=True,
                        )
                        image.close()
                    else:
                        thread_service = photo_reports.get_drive_service()
                        if thread_service is None:
                            raise RuntimeError('No fue posible crear el cliente de Drive.')
                        image_bytes, _ = photo_reports.report_source_image(
                            thread_service, image_id,
                        )
                        image = photo_reports._open_validated_image(image_bytes)
                        if control_kind and progress_report['cropBottom']:
                            cropped = image.crop((0, 0, image.width, max(1, round(image.height * (1 - progress_report['cropBottom'] / 100)))))
                            image.close()
                            image = cropped
                        encoded, encoded_size = photo_reports._prepare_report_image(
                            image, already_cropped=progress_report is not None,
                        )
                        image.close()

                    return {
                        'ok': True,
                        'process_name': process_name,
                        'image_id': image_id,
                        'encoded_size': encoded_size,
                        'image': {'url': f'data:image/jpeg;base64,{encoded}'},
                    }
                except Exception as error:
                    current_app.logger.exception(
                        'report_image_processing_failed',
                        extra={
                            'ot_id': order_id,
                            'image_id': image_id,
                            'error_type': type(error).__name__,
                        },
                    )
                    return {'ok': False, 'image_id': image_id}

        with concurrent.futures.ThreadPoolExecutor(
            max_workers=min(photo_reports.REPORT_WORKERS, len(selected_images)),
        ) as executor:
            results = list(executor.map(process_image, selected_images))

        failed_results = [result for result in results if not result['ok']]
        if failed_results:
            return api_error(
                'IMAGE_PROCESSING_FAILED',
                f'No se pudieron procesar {len(failed_results)} imágenes. '
                'Revisa que sigan disponibles y dentro de los límites.',
                422,
            )

        rendered_image_bytes = sum(result['encoded_size'] for result in results)
        if rendered_image_bytes > photo_reports.MAX_REPORT_RENDERED_TOTAL_BYTES:
            current_app.logger.warning(
                'report_rendered_payload_too_large',
                extra={
                    'ot_id': order_id,
                    'image_count': len(results),
                    'rendered_image_bytes': rendered_image_bytes,
                    'rendered_limit_bytes': photo_reports.MAX_REPORT_RENDERED_TOTAL_BYTES,
                },
            )
            return api_error(
                'RENDERED_PAYLOAD_TOO_LARGE',
                'Las fotografías optimizadas todavía superan el tamaño seguro del reporte. '
                'Selecciona menos fotografías e inténtalo de nuevo.',
                413,
            )

        final_processes = _group_report_processes(results, process_descriptions)
        if not final_processes:
            return api_error(
                'IMAGE_PROCESSING_FAILED', 'No se pudo procesar ninguna imagen seleccionada.', 422
            )

        # El instante viaja en UTC explícito; la fecha impresa es la del día en
        # la planta (el contenedor corre en UTC y desde las 19:00 de Lima ya
        # marcaría el día siguiente).
        generated_at = utc_now_aware()
        html_report = (build_control_report_html if control_kind else build_written_report_html)(
            progress_report, control_kind or 'progress', photo_reports.get_logo_base64(),
            images={result['image_id']: result['image']['url'] for result in results},
        ) if progress_report is not None else build_photo_report_html(
            report_ot,
            final_processes,
            photo_reports.get_logo_base64(),
            plant_day(generated_at).strftime('%d/%m/%Y'),
            organization_name=current_app.config.get('ORGANIZATION_NAME', ''),
            organization_website=current_app.config.get('ORGANIZATION_WEBSITE', ''),
            organization_contact=current_app.config.get('ORGANIZATION_CONTACT', ''),
            product_name=current_app.config.get('PRODUCT_NAME', 'TSM Core'),
            template=template,
        )

        current_app.logger.info(
            'report_generated',
            extra={
                'ot_id': order_id,
                'user_id': current_user.get_id(),
                'image_count': len(selected_images),
                'local_image_count': len(local_images),
                'rendered_image_bytes': rendered_image_bytes,
                'template': progress_report['template'] if progress_report is not None else template,
            },
        )

        return jsonify({
            'data': {
                'html_report': html_report,
                'image_count': len(selected_images),
                'generated_at': generated_at.isoformat(timespec='seconds'),
            },
        })
    except Exception:
        current_app.logger.exception(
            'report_generation_failed',
            extra={'user_id': current_user.get_id()},
        )
        return api_error(
            'REPORT_GENERATION_FAILED',
            'Ocurrió un error interno al generar el reporte.',
            500,
        )


def _written_payload(kind, *, preview=False):
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValueError('El contenido del informe no es válido.')
    return validate_written_report(data.get('report'), kind, allow_empty=preview)


@api_v1_bp.post('/production/orders/<int:order_id>/report-preview')
@api_permission_required('reports.generate')
def preview_written_report(order_id):
    from models.catalogo_ot import CatalogoOT
    if db.session.get(CatalogoOT, order_id) is None:
        return api_error('ORDER_NOT_FOUND', 'La OT no existe.', 404)
    data = request.get_json(silent=True)
    kind = data.get('kind') if isinstance(data, dict) else None
    try:
        report = (validate_control_report(data.get('report'), kind, allow_empty=True)
                  if isinstance(kind, str) and kind in CONTROL_REPORTS else _written_payload(kind, preview=True))
    except ValueError as error:
        return api_error('INVALID_REPORT_CONTENT', str(error), 400)
    builder = build_control_report_html if kind in CONTROL_REPORTS else build_written_report_html
    return jsonify({'data': {'html_report': builder(
        report, kind, photo_reports.get_logo_base64(), preview=True,
    )}})


@api_v1_bp.post('/production/orders/<int:order_id>/production-report')
@api_permission_required('reports.generate')
@limiter.limit(REPORT_RATE_LIMIT, methods=['POST'], key_func=_report_rate_limit_key)
def generate_production_report(order_id):
    from models.catalogo_ot import CatalogoOT
    if db.session.get(CatalogoOT, order_id) is None:
        return api_error('ORDER_NOT_FOUND', 'La OT no existe.', 404)
    try:
        report = _written_payload('production')
    except ValueError as error:
        return api_error('INVALID_REPORT_CONTENT', str(error), 400)
    current_app.logger.info('production_report_generated', extra={
        'ot_id': order_id, 'user_id': current_user.get_id(),
        'activity_count': len(report['activities']),
    })
    return jsonify({'data': {
        'html_report': build_written_report_html(report, 'production', photo_reports.get_logo_base64()),
        'image_count': 0,
        'generated_at': utc_now_aware().isoformat(timespec='seconds'),
    }})


@api_v1_bp.post('/production/orders/<int:order_id>/progress-report')
@api_permission_required('reports.generate')
@limiter.limit(REPORT_RATE_LIMIT, methods=['POST'], key_func=_report_rate_limit_key)
def generate_progress_report(order_id):
    try:
        report = _written_payload('progress')
    except ValueError as error:
        return api_error('INVALID_REPORT_CONTENT', str(error), 400)
    if not _report_slots.acquire(timeout=REPORT_SLOT_WAIT_SECONDS):
        return api_error('REPORTS_BUSY', 'Se están generando otros reportes. Inténtalo de nuevo en un minuto.', 429)
    try:
        return _build_photo_report(order_id, progress_report=report)
    finally:
        _report_slots.release()


@api_v1_bp.post('/production/orders/<int:order_id>/control-report/<kind>')
@api_permission_required('reports.generate')
@limiter.limit(REPORT_RATE_LIMIT, methods=['POST'], key_func=_report_rate_limit_key)
def generate_control_report(order_id, kind):
    from models.catalogo_ot import CatalogoOT
    if db.session.get(CatalogoOT, order_id) is None:
        return api_error('ORDER_NOT_FOUND', 'La OT no existe.', 404)
    data = request.get_json(silent=True)
    try:
        report = validate_control_report(data.get('report') if isinstance(data, dict) else None, kind)
    except ValueError as error:
        return api_error('INVALID_REPORT_CONTENT', str(error), 400)
    if kind in PHOTO_KINDS and report['photos']:
        if not _report_slots.acquire(timeout=REPORT_SLOT_WAIT_SECONDS):
            return api_error('REPORTS_BUSY', 'Se están generando otros reportes. Inténtalo de nuevo en un minuto.', 429)
        try:
            return _build_photo_report(order_id, progress_report=report, control_kind=kind)
        finally:
            _report_slots.release()
    current_app.logger.info('control_report_generated', extra={
        'ot_id': order_id, 'user_id': current_user.get_id(), 'kind': kind,
    })
    return jsonify({'data': {
        'html_report': build_control_report_html(report, kind, photo_reports.get_logo_base64()),
        'image_count': 0,
        'generated_at': utc_now_aware().isoformat(timespec='seconds'),
    }})


@api_v1_bp.get('/production/orders/<int:order_id>/control-report-source')
@api_permission_required('reports.generate')
def control_report_source(order_id):
    """Read-only packing snapshot; membership is checked before returning components.

    A packing entry is not proof of material availability. Start unconfirmed.
    """
    from models.catalogo_ot import CatalogoOT
    from models.produccion import PackingList, ComponenteOT
    if db.session.get(CatalogoOT, order_id) is None:
        return api_error('ORDER_NOT_FOUND', 'La OT no existe.', 404)
    packing_lists = db.session.execute(db.select(PackingList).where(
        PackingList.ot_id == order_id, PackingList.archivado.is_(False),
    ).order_by(PackingList.orden, PackingList.id)).scalars().all()
    selected = None
    if 'packing_list_id' in request.args:
        packing_id = _positive_integer('packing_list_id', None)
        selected = next((p for p in packing_lists if p.id == packing_id), None)
        if selected is None:
            return api_error('PACKING_LIST_NOT_FOUND', 'El packing list no pertenece a esta OT.', 404)
    rows = []
    if selected:
        rows = db.session.execute(db.select(ComponenteOT).where(
            ComponenteOT.pl_id == selected.id,
        ).order_by(ComponenteOT.id).limit(COMPONENT_LIMIT + 1)).scalars().all()
        if len(rows) > COMPONENT_LIMIT:
            return api_error('PACKING_LIST_TOO_LARGE',
                             f'El packing list supera {COMPONENT_LIMIT} componentes. Divide el informe por alcance.', 413)
    return jsonify({'data': {
        'packing_lists': [{'id': p.id, 'name': p.nombre, 'version': p.version} for p in packing_lists],
        'packing_name': selected.nombre if selected else '',
        'components': [{
            'mark': row.marca or '', 'quantity': str(row.cantidad),
            'detail': ' / '.join(filter(None, (row.descripcion, row.ubicacion))),
            'profile': row.perfil or '', 'status': 'Por confirmar',
        } for row in rows],
    }})
