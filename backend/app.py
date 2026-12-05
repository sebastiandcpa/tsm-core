import os
import re
from datetime import timedelta
from pathlib import Path
from flask import Flask, Response, g, jsonify, redirect, request, url_for
from flask.sessions import SecureCookieSessionInterface
from whitenoise import WhiteNoise
from dotenv import load_dotenv
from db_config import db
from extensions import limiter, migrate
from flask_login import LoginManager, current_user
from flask_wtf.csrf import CSRFError, CSRFProtect, generate_csrf
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError
from utils.database_settings import apply_ssl_defaults, describe, engine_options
from utils.http_compression import install_compression
from utils.host_redirect import legacy_redirect_url
from utils.logging_config import configure_structured_logging
from utils.request_origin import cross_site_source, parse_trusted_origins
from utils.security_headers import (
    content_security_policy,
    inline_script_hashes,
    is_public_host,
    public_hosts,
    robots_tag,
    robots_txt,
    sitemap_xml,
)
from werkzeug.middleware.proxy_fix import ProxyFix

PROJECT_ROOT = Path(__file__).resolve().parent
REPO_ROOT = PROJECT_ROOT.parent
_runtime_environment = os.environ.get('APP_ENV', '').strip().lower()

# Keep committed/default configuration separate from machine-local secrets.
# `.env.local` has the highest priority only during local execution so stale
# variables configured by an IDE cannot silently replace the intended values.
# Both files live at the repo root, not next to this app package.
load_dotenv(REPO_ROOT / '.env')
if os.environ.get('APP_ENV', '').strip().lower() not in {'test', 'production', 'staging'}:
    load_dotenv(REPO_ROOT / '.env.local', override=True)


def _normalize_database_url(raw_value):
    """Normalize common dashboard copy/paste formats without logging secrets."""
    if not raw_value:
        raise ValueError("DATABASE_URL no encontrada.")

    value = raw_value.strip().lstrip('\ufeff')
    if value.upper().startswith('DATABASE_URL='):
        value = value.split('=', 1)[1].strip()

    value = value.strip('"\'')
    if not value.startswith(('postgresql://', 'postgres://', 'sqlite:')):
        match = re.search(r'postgres(?:ql)?://[^\s\'\"]+', value)
        if match:
            value = match.group(0).rstrip(';')

    if value.startswith('postgres://'):
        value = value.replace('postgres://', 'postgresql://', 1)

    try:
        parsed_url = make_url(value)
    except ArgumentError as exc:
        raise ValueError(
            'DATABASE_URL tiene un formato invalido; pegue solo la connection string.'
        ) from exc

    placeholder_hosts = {'host', 'host-pooler', 'hostname', 'localhost.example'}
    if (
        parsed_url.drivername.startswith('postgres')
        and (parsed_url.host or '').lower() in placeholder_hosts
    ):
        raise ValueError(
            'DATABASE_URL contiene valores de ejemplo. '
            'Configura la conexión real en .env.local.'
        )

    return value


def _classify_database_error(error):
    """Return a safe diagnostic code without exposing the database URL."""
    messages = []
    current = error
    visited = set()

    while current is not None and id(current) not in visited:
        visited.add(id(current))
        messages.append(str(current).lower())
        current = getattr(current, 'orig', None) or getattr(current, '__cause__', None)

    message = ' '.join(messages)

    if any(marker in message for marker in (
        'password authentication failed',
        'authentication failed',
        'tenant or user not found',
    )):
        return 'authentication_failed'
    if any(marker in message for marker in (
        'could not translate host name',
        'name or service not known',
        'nodename nor servname provided',
        'getaddrinfo failed',
    )):
        return 'dns_failed'
    if 'connection refused' in message:
        return 'connection_refused'
    if any(marker in message for marker in ('timeout expired', 'timed out', 'connection timeout')):
        return 'connection_timeout'
    if 'database' in message and 'does not exist' in message:
        return 'database_not_found'
    if 'role' in message and 'does not exist' in message:
        return 'role_not_found'
    if any(marker in message for marker in ('invalid connection option', 'invalid dsn')):
        return 'invalid_connection_option'
    if any(marker in message for marker in ('ssl error', 'certificate verify failed')):
        return 'ssl_error'
    if any(marker in message for marker in ('network is unreachable', 'network unreachable')):
        return 'network_unavailable'

    return 'connection_failed'


def _env_flag(name, default=False):
    """Parse a boolean environment flag and fail closed on unknown values."""
    raw_value = os.environ.get(name)
    if raw_value is None:
        return default
    return raw_value.strip().lower() in {'1', 'true', 'yes', 'on'}


app = Flask(
    __name__,
    template_folder='templates',
    static_folder='static',
    static_url_path='/static'
)

app.config['PRODUCT_NAME'] = os.environ.get('PRODUCT_NAME', 'TSM Core').strip()
app.config['PRODUCT_TAGLINE'] = os.environ.get(
    'PRODUCT_TAGLINE',
    'Technology for Smart Manufacturing',
).strip()
app.config['PRODUCT_DOMAIN'] = os.environ.get(
    'PRODUCT_DOMAIN',
    'https://tsmcore.com',
).strip()
app.config['ORGANIZATION_NAME'] = os.environ.get('ORGANIZATION_NAME', '').strip()
# Logotipo del encabezado del reporte fotográfico. El asset vive en el
# repositorio (`static/images/`), así que el contenedor lo lleva consigo y no
# depende de ninguna carpeta de la máquina; la variable de entorno sigue
# permitiendo sustituirlo por el de otra organización.
# Un valor vacío en el entorno significa «usa el del proyecto», no «sin
# logotipo»: .env.example declara la clave vacía y así el reporte no se queda
# sin marca sólo porque la variable exista.
app.config['ORGANIZATION_LOGO_FILENAME'] = (
    os.environ.get('ORGANIZATION_LOGO_FILENAME', '').strip()
    or 'nuevologo.png'
)
if app.config['ORGANIZATION_LOGO_FILENAME']:
    app.config['ORGANIZATION_LOGO_FILENAME'] = os.path.basename(
        app.config['ORGANIZATION_LOGO_FILENAME']
    )
app.config['ORGANIZATION_WEBSITE'] = os.environ.get(
    'ORGANIZATION_WEBSITE',
    '',
).strip()
app.config['ORGANIZATION_CONTACT'] = os.environ.get(
    'ORGANIZATION_CONTACT',
    '',
).strip()

proxy_hops = max(0, int(os.environ.get('TRUST_PROXY_HOPS', '1')))
app.wsgi_app = ProxyFix(
    app.wsgi_app,
    x_for=proxy_hops,
    x_proto=proxy_hops,
    x_host=proxy_hops,
    x_prefix=proxy_hops,
)

app.wsgi_app = WhiteNoise(app.wsgi_app, root=str(PROJECT_ROOT / 'static'), prefix='static/')

secret_key = os.environ.get('SECRET_KEY')
if not secret_key:
    raise RuntimeError('SECRET_KEY no está configurada')
is_production = (
    os.environ.get('APP_ENV', '').lower() == 'production'
)
if is_production and len(secret_key) < 32:
    raise RuntimeError('SECRET_KEY debe tener al menos 32 caracteres en producción')
app.config['SECRET_KEY'] = secret_key
app.config['SESSION_COOKIE_PATH'] = '/'

session_hours = max(1, int(os.environ.get('SESSION_LIFETIME_HOURS', '8')))
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(hours=session_hours)
app.config['SESSION_REFRESH_EACH_REQUEST'] = True


class _PresenceAwareSessionInterface(SecureCookieSessionInterface):
    """Sesión deslizante que no se renueva con el pulso de presencia.

    ``SESSION_REFRESH_EACH_REQUEST`` extiende el vencimiento con cada petición.
    El pulso de ``/api/v1/auth/presence`` marca ``g.keep_session_expiry`` para
    que una pestaña olvidada no mantenga la sesión abierta indefinidamente: la
    sesión sigue venciendo a las ``SESSION_LIFETIME_HOURS`` sin uso real.
    """

    def should_set_cookie(self, app, session):
        if g.get('keep_session_expiry') and not session.modified:
            return False
        return super().should_set_cookie(app, session)


app.session_interface = _PresenceAwareSessionInterface()
app.config['WTF_CSRF_TIME_LIMIT'] = session_hours * 60 * 60
app.config['WTF_CSRF_SSL_STRICT'] = os.environ.get(
    'WTF_CSRF_SSL_STRICT',
    'True' if is_production else 'False',
).lower() == 'true'
app.config['SESSION_COOKIE_SECURE'] = os.environ.get(
    'SESSION_COOKIE_SECURE',
    'True',
).lower() == 'true'
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'
app.config['SESSION_COOKIE_HTTPONLY'] = True
app.config['REQUIRE_BOUND_SESSIONS'] = os.environ.get('APP_ENV', '').lower() != 'test'

default_upload_mb = 50
max_content_mb = max(1, int(os.environ.get('MAX_CONTENT_MB', str(default_upload_mb))))
app.config['MAX_CONTENT_LENGTH'] = max_content_mb * 1024 * 1024
app.config['MAX_FORM_MEMORY_SIZE'] = max_content_mb * 1024 * 1024


def required_body_bytes_for_reports(report_total_bytes):
    """Cuerpo HTTP que exige el presupuesto de imágenes del reporte.

    Las fotografías editadas y las del equipo viajan como `data:` dentro del
    JSON, así que los bytes que el reporte autoriza llegan en Base64: un tercio
    más, más el envoltorio del propio JSON.

    Existe porque los dos límites se fijan en variables distintas y pueden
    separarse sin que nadie lo note: bajar `MAX_CONTENT_MB` por debajo de esto
    hace que Werkzeug corte la petición ANTES de que el controlador pueda
    explicar nada, y el usuario ve un 413 sin motivo sobre un reporte que el
    servidor sí permite.
    """
    return int(report_total_bytes * 4 / 3) + (1024 * 1024)


_report_total_bytes = max(
    1, int(os.environ.get('MAX_REPORT_TOTAL_BYTES', str(32 * 1024 * 1024))),
)
_required_body_bytes = required_body_bytes_for_reports(_report_total_bytes)
if app.config['MAX_CONTENT_LENGTH'] < _required_body_bytes:
    app.logger.warning(
        'max_content_below_report_budget max_content_mb=%s report_total_mb=%s '
        'required_mb=%s',
        max_content_mb,
        round(_report_total_bytes / (1024 * 1024), 1),
        round(_required_body_bytes / (1024 * 1024), 1),
    )
app.config['RATELIMIT_STORAGE_URI'] = os.environ.get(
    'RATELIMIT_STORAGE_URI',
    'memory://',
)
app.config['RATELIMIT_HEADERS_ENABLED'] = True
from utils.runtime_settings import runtime_topology
app.config['MES_RUNTIME_TOPOLOGY'] = runtime_topology()
app.config['MES_SCALED_RUNTIME'] = app.config['MES_RUNTIME_TOPOLOGY']['scaled']
if app.config['RATELIMIT_STORAGE_URI'].startswith(('redis://', 'rediss://', 'redis+cluster://')):
    app.config['RATELIMIT_STORAGE_OPTIONS'] = {'socket_connect_timeout': 2, 'socket_timeout': 2}
_connection_budget = os.environ.get('DB_CONNECTION_BUDGET', '').strip()
try:
    app.config['MES_DATABASE_CONNECTION_BUDGET'] = int(_connection_budget) if _connection_budget else None
    if _connection_budget and int(_connection_budget) < 1:
        raise ValueError
except ValueError:
    app.config['MES_DATABASE_CONNECTION_BUDGET'] = None
    app.config['MES_RUNTIME_TOPOLOGY']['issues'].append('INVALID_DB_CONNECTION_BUDGET')

db_url = _normalize_database_url(os.environ.get('DATABASE_URL'))
# Provider neutral: the target is whatever DATABASE_URL names.  A managed
# PostgreSQL URL without an explicit sslmode gets one, and the pool is sized
# and recycled for a managed server's idle timeouts.
db_url = apply_ssl_defaults(db_url)

app.config['SQLALCHEMY_DATABASE_URI'] = db_url
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['SQLALCHEMY_ENGINE_OPTIONS'] = engine_options(db_url)

db.init_app(app)
migrate.init_app(app, db)
@app.before_request
def redirect_legacy_app_host():
    # app.tsmcore.com → mes.tsmcore.com (ver utils/host_redirect.py).
    target = legacy_redirect_url(request.host, request.method, request.full_path)
    if target:
        return redirect(target, code=301)
    return None


@app.before_request
def limit_small_json_bodies():
    # Account commands and plant updates contain bounded text, not attachments.
    # Register before the limiter: its username key parses the login JSON.
    if (request.method in {'POST', 'PUT', 'PATCH', 'DELETE'}
            and request.path.startswith(('/api/v1/auth/', '/api/v1/profile', '/api/v1/users', '/api/v1/shared/order-progress'))):
        request.max_content_length = min(app.config['MAX_CONTENT_LENGTH'], 16 * 1024)
    if request.method == 'POST' and request.path == '/api/v1/shared/packing-progress':
        request.max_content_length = min(app.config['MAX_CONTENT_LENGTH'], 256 * 1024)


limiter.init_app(app)
# Primero en registrarse, último en ejecutarse: Flask llama los
# `after_request` en orden inverso, y comprimir tiene que ser el paso
# final, cuando el cuerpo y las cabeceras ya no van a cambiar.
install_compression(app)
configure_structured_logging(app)
csrf = CSRFProtect(app)
if is_production and app.config['RATELIMIT_STORAGE_URI'] == 'memory://':
    app.logger.warning('production_rate_limit_uses_local_memory')

login_manager = LoginManager()
login_manager.init_app(app)
    # login_view is not used since unauthorized_handler handles redirects/401
login_manager.login_message = "Por favor, inicia sesión para acceder a TSM Core."
login_manager.login_message_category = "error"


def _expects_json_response():
    return (
        request.path.startswith('/api/')
        or request.path.startswith('/reporte/api/')
        or request.headers.get('X-Requested-With') == 'XMLHttpRequest'
        or request.accept_mimetypes.best == 'application/json'
    )


@login_manager.unauthorized_handler
def unauthorized():
    message = 'Tu sesión venció. Inicia sesión nuevamente y repite la operación.'
    if _expects_json_response():
        return jsonify({
            'success': False,
            'error': message,
            'code': 'authentication_required',
        }), 401
    return redirect('/login')

# --- AÑADIDO: Importamos los modelos DESPUÉS de inicializar la app ---
from models.usuario import Usuario
from models.auth_security import AuthLoginState, AuthPasswordResetRequest, AuthSecurityEvent, AuthUserPresence
from models.catalogo_ot import CatalogoOT
from models.simple_production import SimpleProduction, SimpleDeliverable, SimpleProductionEvent
from models.packing_progress import PackingProgress, PackingProgressEvent, PackingSourceFile
from models.alcance_ot import AvanceLote, OTAlcance, OTEstructura, OTEstructuraTipo, Site
from models.produccion import PackingList, ComponenteOT, BitacoraOT, FotoSeguimiento
from models.production_labor_intervals import ProductionLaborInterval, ProductionLaborOperation
from models.photo_inbox import PhotoInbox
from models.documento_seguimiento import DocumentoSeguimiento
from models.requerimiento import Requerimiento, RequerimientoDetalle
from models.asistencia import AttendanceDevice, AttendanceEvent, AttendancePerson

@login_manager.user_loader
def load_user(user_id):
    from services import auth_sessions
    user = Usuario.get_by_id(user_id)
    return user if user and user.activo and auth_sessions.valid(user) else None

# --- Importamos y registramos los blueprints ---
from controllers.gestion_ot_controller import gestion_ot_bp
from controllers.reporte_fotografico_controller import reporte_bp
from controllers.produccion_controller import produccion_bp
from controllers.documentos_seguimiento_controller import documentos_seguimiento_bp
from controllers.mes_controller import mes_bp
from controllers.api_v1_controller import api_v1_bp

app.register_blueprint(gestion_ot_bp)
app.register_blueprint(reporte_bp)
app.register_blueprint(produccion_bp)
app.register_blueprint(documentos_seguimiento_bp)
app.register_blueprint(mes_bp)
app.register_blueprint(api_v1_bp)
csrf.exempt(api_v1_bp)

# The v1 blueprint keeps its established JSON API exemption. Its browser
# boundary is the HttpOnly SameSite session cookie plus JSON-only requests;
# the SPA also echoes the published XSRF token even though this blueprint does
# not currently validate it. Do not mistake Referrer-Policy response headers
# for an Origin/Referer request check.
#
# These endpoints predate /api/v1 but are consumed by the SPA exactly like it,
# so they get the same treatment - individually, never blueprint-wide, so no
# route gains an exemption it was not audited for.  Every one of them is a
# JSON-only route already guarded by @login_required plus a capability check.
SPA_JSON_ENDPOINTS = (
    'produccion_bp.crear_pl',              # POST   /api/produccion/packing_lists
    'produccion_bp.renombrar_pl',          # PUT    /api/produccion/packing_lists/<id>
    'produccion_bp.eliminar_pl',           # DELETE /api/produccion/packing_lists/<id>
    'produccion_bp.actualizar_periodo_pl',  # PUT   /api/produccion/packing_lists/<id>/periodo
    'produccion_bp.reordenar_pls',         # POST   /api/produccion/packing_lists/reordenar
    'produccion_bp.importar_excel',        # POST   /api/produccion/importar
    'produccion_bp.importar_nueva_packing_list',  # POST /api/produccion/packing_lists/importar
    'mes_bp.update_supply_state',          # PUT    /api/mes/almacen/componentes/<id>/estado
)
for _endpoint in SPA_JSON_ENDPOINTS:
    view = app.view_functions.get(_endpoint)
    if view is None:  # pragma: no cover - guards a renamed endpoint
        raise RuntimeError(f'Endpoint {_endpoint} no existe; revisa SPA_JSON_ENDPOINTS.')
    csrf.exempt(view)


def _database_unavailable_reason():
    """Return None when PostgreSQL is reachable, otherwise a safe reason code."""
    try:
        db.session.execute(text('SELECT 1'))
    except Exception as error:
        reason = _classify_database_error(error)
        db.session.rollback()
        app.logger.error(
            'database_connectivity_failed reason=%s exception_type=%s',
            reason,
            type(error).__name__,
        )
        return reason
    return None


if is_production and _env_flag('CHECK_DATABASE_ON_STARTUP'):
    with app.app_context():
        startup_database_error = _database_unavailable_reason()
        if startup_database_error:
            raise RuntimeError(
                f'PostgreSQL no esta disponible al iniciar ({startup_database_error}).'
            ) from None


@app.get('/health/live')
@limiter.exempt
def health_live():
    """Liveness probe that does not keep a scale-to-zero database awake."""
    return jsonify({'status': 'ok', 'service': 'tsm-core'})


@app.get('/health')
@app.get('/health/ready')
@limiter.exempt
def health():
    """Comprueba que PostgreSQL responde y que su esquema sirve a este código.

    ``SELECT 1`` sólo prueba la conexión: una base sin migrar, o anterior a la
    revisión mínima, también lo responde, y la revisión nueva recibiría
    tráfico para fallar en la primera lectura. La revisión se lee de la caché
    de capacidades, así que la sonda sigue siendo barata.
    """
    from utils.schema_capabilities import schema_status
    from utils.runtime_settings import configuration_issues

    runtime_issues = configuration_issues(app.config)
    if runtime_issues:
        return jsonify({'status': 'unhealthy', 'reason': 'runtime_configuration',
                        'checks': runtime_issues}), 503
    if app.config.get('MES_SCALED_RUNTIME'):
        try:
            shared_limits_available = limiter.storage.check()
        except Exception:
            shared_limits_available = False
        if not shared_limits_available:
            return jsonify({'status': 'unhealthy', 'reason': 'shared_rate_limit_unavailable'}), 503

    try:
        db.session.execute(text('SELECT 1'))
        schema = schema_status()
    except Exception as error:
        reason = _classify_database_error(error)
        db.session.rollback()
        app.logger.error(
            'healthcheck_database_failed reason=%s exception_type=%s',
            reason,
            type(error).__name__,
        )
        return jsonify({
            'status': 'unhealthy',
            'database': 'unavailable',
            'reason': reason,
        }), 503

    if schema == 'incompatible':
        app.logger.error('healthcheck_schema_incompatible')
        return jsonify({
            'status': 'unhealthy',
            'database': 'available',
            'schema': schema,
        }), 503
    return jsonify({'status': 'ok', 'database': 'available', 'schema': schema})


@app.errorhandler(429)
def ratelimit_exceeded(_error):
    message = 'Demasiados intentos. Espera un momento antes de volver a intentarlo.'
    if _expects_json_response():
        return jsonify({
            'success': False,
            'error': {'code': 'RATE_LIMITED', 'message': message},
        }), 429
    return message, 429


#: Errores que los blueprints heredados producen con `abort()`, y que hasta
#: ahora salían como la página HTML por omisión de Werkzeug.
#:
#: Los controladores de `/api/v1` ya devuelven JSON por su cuenta; los que
#: preceden a `/api/v1` —`/api/produccion`, `/api/seguimiento`, `/reporte/api`—
#: usan `permission_required`, que llama a `abort(403)`. El cliente del SPA
#: espera JSON y recibía HTML, así que el mensaje real del fallo se perdía y la
#: interfaz sólo podía enseñar un error genérico.
#:
#: El reparto lo decide `_expects_json_response()`: una navegación normal del
#: navegador sigue recibiendo la página de siempre.
_JSON_ERROR_CONTRACT = {
    400: ('INVALID_REQUEST', 'La solicitud no es válida.'),
    403: ('FORBIDDEN', 'No tienes permiso para realizar esta operación.'),
    404: ('NOT_FOUND', 'El recurso solicitado no existe.'),
    405: ('METHOD_NOT_ALLOWED', 'La operación no está permitida en esta ruta.'),
    413: ('REQUEST_TOO_LARGE', 'El contenido enviado supera el tamaño permitido.'),
}
# Existing endpoint-specific errors keep their bodies; these handlers also
# cover malformed transport bodies and Werkzeug's global upload limit.


def _json_error_response(status):
    code, message = _JSON_ERROR_CONTRACT[status]
    return jsonify({
        'success': False,
        'error': {'code': code, 'message': message},
    }), status


def _register_json_error_handler(status):
    @app.errorhandler(status)
    def handler(error):
        if _expects_json_response():
            return _json_error_response(status)
        # Werkzeug ya sabe pintar su propia página; devolver la excepción deja
        # intacto el cuerpo HTML que recibía el navegador antes de este cambio.
        return error.get_response()

    handler.__name__ = f'json_error_{status}'


for _status in _JSON_ERROR_CONTRACT:
    _register_json_error_handler(_status)


@app.errorhandler(500)
def internal_error(_error):
    """Nunca describe el fallo: sólo dice que ocurrió y en qué formato.

    El detalle ya está en el registro estructurado con su `request_id`, que es
    donde puede leerlo quien opera el sistema. Repetirlo en la respuesta sería
    contarle al cliente cómo está construido el servidor por dentro.

    El argumento puede ser la excepción original —no una `HTTPException`—
    cuando Flask atiende un fallo no controlado, así que no se le pide nada:
    la respuesta se construye desde cero en los dos formatos.
    """
    message = 'Ocurrió un error inesperado. Vuelve a intentarlo.'
    if _expects_json_response():
        return jsonify({
            'success': False,
            'error': {'code': 'INTERNAL_ERROR', 'message': message},
        }), 500
    return message, 500


@app.errorhandler(CSRFError)
def csrf_error(error):
    message = 'Tu sesión de seguridad venció. Actualiza la página e inténtalo nuevamente.'
    app.logger.warning('csrf_validation_failed', extra={'reason': error.description})
    if _expects_json_response():
        return jsonify({'success': False, 'error': message, 'code': 'csrf_expired'}), 400
    return message, 400


#: Orígenes además del propio host que pueden pedir mutaciones con la sesión
#: (``CSRF_TRUSTED_ORIGINS``). Fuera de producción también se acepta
#: ``localhost``: el servidor de Vite reenvía con otro ``Host``.
app.config.setdefault('CSRF_TRUSTED_ORIGINS', parse_trusted_origins(os.environ.get('CSRF_TRUSTED_ORIGINS')))
app.config.setdefault('CSRF_ALLOW_LOOPBACK_ORIGINS', not is_production)


@app.before_request
def reject_invalid_api_json():
    """Every JSON mutation in the versioned API takes an object, not a scalar.

    Multipart uploads and bodyless commands keep their established contracts.
    Cache Flask's parsed body so endpoint validators use the same value.
    """
    if (request.blueprint == 'api_v1_bp'
            and request.method in {'POST', 'PUT', 'PATCH', 'DELETE'}
            and request.is_json and request.content_length != 0):
        # Delegated controllers already validate their domain bodies and keep
        # their established error contracts (e.g. production conflicts).
        view = app.view_functions.get(request.endpoint)
        if getattr(view, '__module__', None) != 'controllers.api_v1_controller':
            return None
        # Protected controllers authenticate before decoding large report
        # bodies. Device-token endpoints do their own validation after auth.
        if not request.path.startswith('/api/v1/auth/') and not current_user.is_authenticated:
            return None
        if not isinstance(request.get_json(silent=True), dict):
            return jsonify({'error': {'code': 'INVALID_REQUEST',
                'message': 'El cuerpo JSON debe ser un objeto válido.'}}), 400


@app.before_request
def reject_cross_site_mutations():
    """Una mutación pedida desde otro sitio no usa la sesión de nadie.

    Ver ``utils/request_origin.py``: cubre ``/api/v1``, exento de Flask-WTF,
    incluidas sus cargas ``multipart``, sin tocar al agente ni al terminal.
    """
    source = cross_site_source(
        request,
        trusted=app.config['CSRF_TRUSTED_ORIGINS'],
        allow_loopback=app.config['CSRF_ALLOW_LOOPBACK_ORIGINS'],
    )
    if source is None:
        return None
    app.logger.warning(
        'cross_site_mutation_rejected',
        extra={'path': request.path, 'method': request.method, 'source': source[:200]},
    )
    message = 'La operación debe hacerse desde TSM Core. Recarga la página e inténtalo de nuevo.'
    if _expects_json_response():
        return jsonify({'error': {'code': 'CROSS_SITE_REQUEST', 'message': message}}), 403
    return message, 403


#: Cookie the SPA reads to obtain a CSRF token, and the header it must echo
#: back.  Both names are conventional; the header is one of Flask-WTF's
#: defaults (WTF_CSRF_HEADERS), so no extra configuration is required.
CSRF_COOKIE_NAME = 'XSRF-TOKEN'
CSRF_HEADER_NAME = 'X-CSRFToken'


@app.after_request
def issue_csrf_cookie(response):
    """Publish a CSRF token the React client can read and echo back.

    The legacy /api/seguimiento and /api/produccion mutations are deliberately
    CSRF-protected (see tests/test_mvp_hardening.py), but the SPA had no way to
    obtain a token, so every tracking upload failed with csrf_validation_failed.
    Rather than exempting those routes - which would remove a protection the
    project decided to keep - the token is published here and sent back by
    frontend/src/shared/api/client.ts as a header.

    The cookie is intentionally readable by JavaScript: it is the client half
    of a double-submit pair, not a credential.  Session authentication stays in
    the separate HttpOnly session cookie, and the token is still validated
    server-side against the value signed into that session.
    """
    if (
        request.method in ('GET', 'HEAD', 'OPTIONS')
        # Static assets and probes have no client that reads the token, and
        # generate_csrf() touches the session, so they are left alone.
        and not request.path.startswith(('/assets/', '/static/', '/health'))
        and request.path not in ('/o', '/avance-ot', '/detalle-ot')
        and not request.path.startswith('/api/v1/shared/order-progress')
    ):
        try:
            token = generate_csrf()
        except Exception:  # pragma: no cover - only without a secret key
            return response
        response.set_cookie(
            CSRF_COOKIE_NAME,
            token,
            secure=app.config['SESSION_COOKIE_SECURE'],
            httponly=False,
            samesite='Lax',
            path='/',
        )
    return response


#: Hosts que sí deben indexarse. Se resuelve una vez al arrancar: la variable
#: no cambia durante la vida del proceso y así cada respuesta no vuelve a
#: parsear la lista.
PUBLIC_LANDING_HOSTS = public_hosts()

#: `False` publica la política en modo informe (`...-Report-Only`), que registra
#: en la consola del navegador lo que habría bloqueado sin bloquear nada. Es la
#: vía para estrenar la política en un entorno real antes de aplicarla.
CSP_ENFORCED = not _env_flag('CSP_REPORT_ONLY')
CSP_ENABLED = _env_flag('CSP_ENABLED', default=True)

_csp_cache = {'signature': None, 'policy': None}


def _current_csp():
    """Política vigente, recalculada sólo si el `index.html` del build cambió.

    La firma es `(existe, mtime, tamaño)`: un `npm run build` nuevo cambia el
    hash del script del tema, y sin reconocerlo la política quedaría bloqueando
    el script que ella misma autorizaba antes.
    """
    try:
        stat = _REACT_INDEX.stat()
        signature = (True, stat.st_mtime_ns, stat.st_size)
    except OSError:
        signature = (False, 0, 0)

    if _csp_cache['signature'] != signature:
        _csp_cache['policy'] = content_security_policy(
            inline_script_hashes(_REACT_INDEX),
            upgrade_insecure=is_production,
        )
        _csp_cache['signature'] = signature
    return _csp_cache['policy']


@app.after_request
def set_security_headers(response):
    response.headers.setdefault('X-Content-Type-Options', 'nosniff')
    response.headers.setdefault('X-Frame-Options', 'SAMEORIGIN')
    response.headers.setdefault('Referrer-Policy', 'strict-origin-when-cross-origin')
    response.headers.setdefault('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    if (request.path in ('/avance-compartido', '/avance-ot', '/detalle-ot', '/o', '/api/v1/shared/packing-progress')
            or request.path.startswith('/api/v1/shared/order-progress')
            or '/avance/acceso' in request.path or request.path.endswith('/avance/sharing')):
        response.headers['Cache-Control'] = 'no-store'
        response.headers['Referrer-Policy'] = 'no-referrer'
        response.headers['X-Robots-Tag'] = 'noindex, nofollow, noarchive'
    if CSP_ENABLED:
        header = (
            'Content-Security-Policy' if CSP_ENFORCED
            else 'Content-Security-Policy-Report-Only'
        )
        response.headers.setdefault(header, _current_csp())
    # El espacio de trabajo es de uso interno: ninguna respuesta (páginas, API,
    # imágenes) debe indexarse, archivarse ni mostrarse como resultado. Las
    # únicas excepciones son la raíz del host público de la landing y los
    # recursos que esa página referencia.
    if PUBLIC_LANDING_HOSTS:
        # Con el reparto activo la respuesta depende del `Host`, así que una
        # caché compartida no puede reutilizar la de un dominio para el otro.
        # Para el navegador es inocuo: su caché ya es por origen.
        response.vary.add('Host')
    tag = robots_tag(
        public=is_public_host(request.host, PUBLIC_LANDING_HOSTS),
        path=request.path,
    )
    if tag:
        response.headers.setdefault('X-Robots-Tag', tag)
    if is_production and request.is_secure:
        response.headers.setdefault(
            'Strict-Transport-Security',
            'max-age=31536000; includeSubDomains',
        )
    return response


# ---------------------------------------------------------------------------
# SPA: serve React build for all non-API, non-static routes
# ---------------------------------------------------------------------------

_REACT_DIST = REPO_ROOT / 'frontend' / 'dist'
_REACT_INDEX = _REACT_DIST / 'index.html'
_REACT_ASSETS = _REACT_DIST / 'assets'

# Serve the hashed Vite build output (frontend/dist/assets/*) under /assets/
# with a dedicated Flask route rather than a WhiteNoise WSGI mount.
# WhiteNoise indexes its root directory once, at process startup: if
# `npm run build` runs again while this process keeps running (or ran before
# the first build existed), it silently keeps serving a stale file listing —
# real assets 404 even though they exist on disk. `send_from_directory`
# below re-reads the filesystem on every request, so a rebuild is visible
# immediately with no restart required for asset serving specifically.
#: Un año: el máximo que recomienda la especificación de HTTP para contenido
#: que no va a cambiar nunca.
IMMUTABLE_ASSET_MAX_AGE = 31536000

#: Nombre con huella de contenido de Vite: `index-BlQVOHW5.js`.
#:
#: Sólo esos pueden cachearse para siempre, porque un cambio de contenido
#: produce un nombre distinto. En la misma carpeta conviven `favicon.ico`,
#: `favicon.png` y `apple-touch-icon.png`, que NO llevan huella: cachearlos un
#: año significaría que un cambio de icono no llega nunca a quien ya visitó la
#: aplicación.
#:
#: La huella es base64url, así que puede contener guion: `index-DQcf-JVw.css`
#: y `AuthenticatedApp-BBwxorW-.css` son nombres reales de este build. Por eso
#: el guion va DENTRO de la clase de caracteres y la longitud es EXACTA, no
#: «ocho o más»: con el guion dentro y longitud abierta, `apple-touch-icon.png`
#: volvería a pasar por huella porque `touch-icon` son once caracteres válidos.
#: Con longitud exacta no hay ambigüedad: `-touch-ic` no termina en punto.
VITE_CONTENT_HASH_LENGTH = 8
_HASHED_ASSET_PATTERN = re.compile(
    r'-[A-Za-z0-9_-]{%d}\.[A-Za-z0-9]+$' % VITE_CONTENT_HASH_LENGTH
)


def _is_content_hashed(filename):
    return bool(_HASHED_ASSET_PATTERN.search(str(filename)))


@app.get('/assets/<path:filename>')
def react_assets(filename):
    from flask import send_from_directory
    response = send_from_directory(str(_REACT_ASSETS), filename)
    if filename.lower().endswith('.webp'):
        response.mimetype = 'image/webp'
    if _is_content_hashed(filename):
        # `immutable` le dice al navegador que ni siquiera revalide: sin esto
        # cada carga gastaba una petición condicional por archivo sólo para
        # recibir un 304.
        response.headers['Cache-Control'] = (
            f'public, max-age={IMMUTABLE_ASSET_MAX_AGE}, immutable'
        )
    return response


@app.get('/tsm-sac-attendance-template.xlsx')
def tsm_sac_attendance_template():
    """Serve the sanitized attendance workbook copied from Vite's public dir."""
    from flask import send_from_directory
    return send_from_directory(str(_REACT_DIST), 'tsm-sac-attendance-template.xlsx')


@app.get('/favicon.ico')
def favicon():
    """Serve the current Vite-built icon at the conventional browser path."""
    from flask import send_from_directory
    candidates = sorted(
        _REACT_ASSETS.glob('favicon-*.ico'),
        key=lambda path: path.stat().st_mtime,
        reverse=True,
    )
    filename = candidates[0].name if candidates else 'favicon.ico'
    return send_from_directory(str(_REACT_ASSETS), filename)

# Explicit allowlist of React Router client-side routes (see
# frontend/src/app/router/AppRoutes.tsx). Anything not listed here — most
# importantly /assets/* — must never be masked by the SPA fallback.
_SPA_ROUTE_PATTERN = re.compile(
    r'^('
    r'login'
    r'|dashboard'
    # `orders/<id>/edit` y `orders/<id>/reporte-fotografico` son rutas reales
    # del router; sin ellas, recargar esas pantallas devolvia 404.
    r'|orders(?:/new|/[^/]+(?:/edit|/reporte-fotografico|/informes(?:/avance-fotografico|/produccion|/control/(?:semanal|evidencia|fabricacion|logistica))?)?)?'
    r'|production(?:/tracking|/local-demo|/informes-generales|/orders/[^/]+)?'
    r'|avance-compartido|avance-ot|detalle-ot|o'
    r'|production-personnel'
    r'|planning'
    r'|attendance'
    r'|labor(?:/(?:photos|history))?'
    r'|hours-comparison'
    r'|requirements(?:/new|/[^/]+(?:/edit)?)?'
    r'|warehouse(?:/orders/[^/]+)?'
    r'|reports'
    r'|profile'
    r'|settings'
    r')$'
)


def _is_spa_route(path: str) -> bool:
    """Return True when the path is a known React Router client route."""
    if not _REACT_INDEX.is_file():
        return False
    # Never intercept API, static assets, built frontend assets, health
    # endpoints, legacy data endpoints, or explicit legacy login routes.
    if path.startswith(('api/', 'static/', 'assets/', 'health', 'reporte/')) or path == 'logout':
        return False
    return bool(_SPA_ROUTE_PATTERN.match(path))


# ---------------------------------------------------------------------------
# Buscadores: la aplicación es privada y no debe rastrearse ni indexarse
# ---------------------------------------------------------------------------

#: Complementa la cabecera `X-Robots-Tag` que pone `set_security_headers`.
#: Esa cabecera sólo se lee *después* de descargar la página; robots.txt evita
#: el rastreo de entrada. Hasta ahora /robots.txt respondía 404, que los
#: buscadores interpretan como "puedes rastrear todo".
def _public_base_url():
    """Origen absoluto del host público, para las URL que deben serlo.

    `robots.txt` y el sitemap exigen URL absolutas. Se construye con el `Host`
    de la petición —ya resuelto por ProxyFix— y no con `PRODUCT_DOMAIN`: el
    reparto lo decide el `Host`, así que usar otra fuente podría anunciar un
    dominio distinto del que respondió.
    """
    scheme = 'https' if (is_production or request.is_secure) else request.scheme
    return f'{scheme}://{request.host}'


@app.route('/robots.txt')
def robots_txt_resource():
    """El cuerpo depende del `Host`.

    El dominio del espacio de trabajo sigue cerrado por completo; el de la
    landing permite la raíz y cierra la superficie de aplicación. `Vary: Host`
    lo pone `set_security_headers` para todas las respuestas.
    """
    public = is_public_host(request.host, PUBLIC_LANDING_HOSTS)
    body = robots_txt(
        public=public,
        sitemap_url=f'{_public_base_url()}/sitemap.xml' if public else None,
    )
    return Response(body, mimetype='text/plain')


@app.route('/sitemap.xml')
def sitemap_xml_resource():
    """Sitemap del host público. En el dominio privado no existe: 404.

    Lleva una sola URL, la landing, porque es la única página pública que hay.
    No se declara `lastmod`: la fecha real sería la del despliegue del build y
    no se puede conocer aquí con certeza, y un `lastmod` inventado es peor que
    ninguno porque el buscador se lo cree.
    """
    if not is_public_host(request.host, PUBLIC_LANDING_HOSTS):
        from flask import abort
        abort(404)
    return Response(sitemap_xml(_public_base_url()), mimetype='application/xml')


@app.route('/')
def index():
    if _REACT_INDEX.is_file():
        from flask import send_file
        return send_file(_REACT_INDEX, mimetype='text/html')
    
    return (
        "El frontend React no está construido. "
        "Ejecuta 'npm run build' en la carpeta frontend.",
        500
    )


@app.route('/<path:path>')
def spa_fallback(path):
    if _is_spa_route(path):
        from flask import send_file
        return send_file(_REACT_INDEX, mimetype='text/html')
    # Let other registered routes handle the request
    from flask import abort
    abort(404)


if __name__ == '__main__':
    modo_debug = os.environ.get('FLASK_DEBUG', 'False') == 'True'
    app.run(host='0.0.0.0', port=5000, debug=modo_debug)
