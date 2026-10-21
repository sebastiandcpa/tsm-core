
import base64
import binascii
import concurrent.futures
import datetime
import io
import json
import os
import re
import threading
import time
from db_config import db
from extensions import limiter
from flask import Blueprint, current_app, jsonify, request, send_file, url_for
from flask_login import current_user, login_required
from flask_limiter.util import get_remote_address
from utils.auth import permission_required
try:
    from PIL import Image, ImageOps, UnidentifiedImageError
except ImportError:
    Image = None
    ImageOps = None
    UnidentifiedImageError = OSError
import google.oauth2.service_account
import googleapiclient.discovery
import googleapiclient.http
from models.catalogo_ot import CatalogoOT
from services.drive_media import DRIVE_NUM_RETRIES
SCOPES = ['https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/drive.file']
reporte_bp = Blueprint('reporte_bp', __name__, template_folder='../templates')
DRIVE_FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder'
DRIVE_PHOTOS_FOLDER_NAME = 'FOTOGRAFIAS'
MAX_REPORT_IMAGES = max(1, int(os.environ.get('MAX_REPORT_IMAGES', '40')))
MAX_REPORT_LOCAL_IMAGES = max(0, int(os.environ.get('MAX_REPORT_LOCAL_IMAGES', '4')))
MAX_REPORT_IMAGE_BYTES = max((256 * 1024), int(os.environ.get('MAX_REPORT_IMAGE_BYTES', str(((4 * 1024) * 1024)))))
MAX_REPORT_TOTAL_BYTES = max(MAX_REPORT_IMAGE_BYTES, int(os.environ.get('MAX_REPORT_TOTAL_BYTES', str(((32 * 1024) * 1024)))))
#: Suma de los originales que el servidor descarga de Drive. No viaja en el
#: cuerpo de la petición, así que no depende de MAX_CONTENT_MB: cada imagen se
#: procesa y se reduce por separado, y el pico de memoria lo fija REPORT_WORKERS.
MAX_REPORT_SOURCE_TOTAL_BYTES = max(MAX_REPORT_TOTAL_BYTES, int(os.environ.get('MAX_REPORT_SOURCE_TOTAL_BYTES', str(((160 * 1024) * 1024)))))
MAX_REPORT_LOCAL_TOTAL_BYTES = max(MAX_REPORT_IMAGE_BYTES, int(os.environ.get('MAX_REPORT_LOCAL_TOTAL_BYTES', str(((8 * 1024) * 1024)))))
#: Techo de decodificación, no de cámara.
#:
#: Pillow mantiene varias copias del bitmap vivo mientras valida, rota y
#: recorta, así que el coste en memoria de una fotografía es varias veces su
#: número de píxeles. Medido en este proyecto: una imagen de 12,2 MP lleva el
#: proceso de 100 MB a ~232 MB, y tres de 24,9 MP a la vez a ~682 MB, dentro de
#: un contenedor de 1 GiB. 13 MP cubre con holgura lo que produce cualquier
#: cámara de teléfono en planta (12,2 MP) y acota ese pico.
MAX_REPORT_IMAGE_PIXELS = max(1000000, int(os.environ.get('MAX_REPORT_IMAGE_PIXELS', '13000000')))
MAX_REPORT_TEXT_LENGTH = max(100, int(os.environ.get('MAX_REPORT_TEXT_LENGTH', '500')))
#: Hilos de imagen por reporte.
#:
#: Casi todo el tiempo es espera de red contra Drive, así que varios hilos
#: acortan el reporte aunque haya poca CPU. Cada hilo suma un bitmap vivo al
#: pico de memoria: con 3 hilos, dos reportes simultáneos medían ~759 MB, así
#: que 3 requiere un contenedor de 1,5 GiB o más. Por defecto 1.
REPORT_WORKERS = min(4, max(1, int(os.environ.get('REPORT_WORKERS', '1'))))
REPORT_OUTPUT_MAX_WIDTH = max(320, int(os.environ.get('REPORT_OUTPUT_MAX_WIDTH', '800')))
#: Lado mayor, en píxeles, de la foto que se pide a Drive para el reporte.
#:
#: El reporte sale a REPORT_OUTPUT_MAX_WIDTH. Drive entrega la misma foto ya
#: reducida: unas diez veces menos bytes que el original de 12–16 MP y un
#: bitmap mucho menor en memoria, con el mismo encuadre porque el recorte se
#: hace en proporción. Si Drive no tiene esa versión se baja el original, como
#: antes. Cero vuelve a bajar siempre el original.
REPORT_SOURCE_SIZE = max(0, int(os.environ.get('REPORT_SOURCE_SIZE', '1600')))
REPORT_OUTPUT_JPEG_QUALITY = min(90, max(45, int(os.environ.get('REPORT_OUTPUT_JPEG_QUALITY', '82'))))
MAX_REPORT_RENDERED_IMAGE_BYTES = max((128 * 1024), int(os.environ.get('MAX_REPORT_RENDERED_IMAGE_BYTES', str(((2 * 1024) * 1024)))))
MAX_REPORT_RENDERED_TOTAL_BYTES = max(MAX_REPORT_RENDERED_IMAGE_BYTES, int(os.environ.get('MAX_REPORT_RENDERED_TOTAL_BYTES', str(((20 * 1024) * 1024)))))
DRIVE_HTTP_TIMEOUT_SECONDS = max(5, int(os.environ.get('DRIVE_HTTP_TIMEOUT_SECONDS', '25')))
REPORT_RATE_LIMIT = os.environ.get('REPORT_RATE_LIMIT', '3 per minute')
ALLOW_PARTIAL_DRIVE_FOLDER_MATCH = (os.environ.get('ALLOW_PARTIAL_DRIVE_FOLDER_MATCH', 'False').lower() == 'true')
REPORT_IMAGE_ID_PATTERN = re.compile('^[A-Za-z0-9_-]{1,150}$')
LOCAL_IMAGE_ID_PATTERN = re.compile('^local_[A-Za-z0-9_-]{1,100}$')
ALLOWED_CLIENT_IMAGE_MIME_TYPES = {'image/jpeg', 'image/png', 'image/webp'}
PHOTO_COUNT_CACHE_TTL = max(0, int(os.environ.get('PHOTO_COUNT_CACHE_TTL', '300')))
PHOTO_COUNT_CACHE_MAX_ITEMS = max(1, int(os.environ.get('PHOTO_COUNT_CACHE_MAX_ITEMS', '500')))
_photo_count_cache = {}
_photo_count_cache_lock = threading.Lock()

#: Vista de Drive de UNA OT: dónde está su carpeta y qué imágenes contiene.
#:
#: Abrir el selector costaba entre tres y cuatro viajes secuenciales a Drive
#: —localizar la carpeta de la OT, listar sus subcarpetas y listar las
#: imágenes—, y abrirlo dos veces seguidas los pagaba dos veces. La ventana es
#: corta a propósito: es un acelerador para el uso inmediato, no una copia de
#: Drive. Cualquier escritura sobre la carpeta de la OT la invalida en el acto,
#: así que subir una fotografía nunca obliga a esperar el TTL para verla.
DRIVE_LISTING_CACHE_TTL = max(0, int(os.environ.get('DRIVE_LISTING_CACHE_TTL', '60')))
DRIVE_LISTING_CACHE_MAX_ITEMS = max(
    1, int(os.environ.get('DRIVE_LISTING_CACHE_MAX_ITEMS', '200')),
)
_drive_listing_cache = {}
_drive_listing_cache_lock = threading.Lock()
if (Image is not None):
    Image.MAX_IMAGE_PIXELS = MAX_REPORT_IMAGE_PIXELS

def _report_rate_limit_key():
    if current_user.is_authenticated:
        return f'user:{current_user.get_id()}'
    return f'ip:{get_remote_address()}'

def image_dimensions_are_allowed(image):
    (width, height) = image.size
    return ((width > 0) and (height > 0) and ((width * height) <= MAX_REPORT_IMAGE_PIXELS))

def _drive_credential_missing_fields(credential_data):
    if (not isinstance(credential_data, dict)):
        return ['credentials_object']
    required_fields = {'type', 'client_email', 'private_key', 'token_uri'}
    missing_fields = sorted((field for field in required_fields if (not credential_data.get(field))))
    if (credential_data.get('type') != 'service_account'):
        missing_fields.append('type=service_account')
    return missing_fields

def _split_drive_credential_data():
    'Admite credenciales separadas cuando un proveedor altera el JSON.'
    values = {'type': 'service_account', 'project_id': os.environ.get('GOOGLE_SERVICE_ACCOUNT_PROJECT_ID', '').strip(), 'private_key_id': os.environ.get('GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY_ID', '').strip(), 'private_key': os.environ.get('GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY', '').strip(), 'client_email': os.environ.get('GOOGLE_SERVICE_ACCOUNT_CLIENT_EMAIL', '').strip(), 'client_id': os.environ.get('GOOGLE_SERVICE_ACCOUNT_CLIENT_ID', '').strip(), 'token_uri': os.environ.get('GOOGLE_SERVICE_ACCOUNT_TOKEN_URI', '').strip()}
    return (values if any((values[key] for key in values if (key != 'type'))) else None)

def _load_drive_credential_data():
    'Carga la primera credencial completa y omite fuentes parciales.'
    user_credentials = os.environ.get('GOOGLE_DRIVE_USER_CREDENTIALS', '').strip()
    if user_credentials:
        try:
            data = json.loads(user_credentials)
            if data.get('type') != 'authorized_user' or not all(data.get(key) for key in ('client_id', 'client_secret', 'refresh_token')):
                raise ValueError('invalid user credentials')
            return data
        except (ValueError, TypeError, AttributeError):
            current_app.logger.error('google_drive_user_credentials_invalid')
            return None
    candidates = []
    credentials_base64 = os.environ.get('GOOGLE_CREDENTIALS_BASE64', '').strip()
    if credentials_base64:
        try:
            decoded = base64.b64decode(credentials_base64, validate=True).decode('utf-8-sig')
            candidates.append(('base64', json.loads(decoded, strict=False)))
        except (binascii.Error, UnicodeDecodeError, TypeError, ValueError, json.JSONDecodeError):
            current_app.logger.error('google_credentials_base64_invalid')
    credentials_json = os.environ.get('GOOGLE_CREDENTIALS', '').strip()
    if credentials_json:
        try:
            candidates.append(('json', json.loads(credentials_json, strict=False)))
        except (TypeError, ValueError, json.JSONDecodeError):
            current_app.logger.error('google_credentials_json_invalid')
    split_data = _split_drive_credential_data()
    if split_data:
        candidates.append(('split_env', split_data))
    configured_path = os.environ.get('GOOGLE_APPLICATION_CREDENTIALS', '').strip()
    base_dir = os.path.abspath(os.path.dirname(os.path.dirname(__file__)))
    credentials_path = (configured_path or os.path.join(base_dir, 'credentials.json'))
    if os.path.isfile(credentials_path):
        try:
            with open(credentials_path, 'r', encoding='utf-8-sig') as file:
                candidates.append(('file', json.load(file)))
        except (OSError, TypeError, ValueError, json.JSONDecodeError):
            current_app.logger.exception('google_credentials_file_invalid')
    incomplete_sources = []
    for (source, credential_data) in candidates:
        missing_fields = _drive_credential_missing_fields(credential_data)
        if missing_fields:
            incomplete_sources.append(f"{source}:{'|'.join(missing_fields)}")
            continue
        credential_data = dict(credential_data)
        credential_data['private_key'] = str(credential_data['private_key']).replace('\\n', '\n')
        return credential_data
    if incomplete_sources:
        current_app.logger.error('google_credentials_incomplete sources=%s', ','.join(incomplete_sources))
    else:
        current_app.logger.error('google_credentials_missing')
    return None

#: What a caller should be told when Drive cannot serve a request. "Could not
#: connect" was previously returned for both cases, which sent an operator
#: looking for a network fault when in fact the process had no credentials at
#: all — the two need different actions, so they get different sentences.
DRIVE_NOT_CONFIGURED = (
    'Google Drive no está configurado en este servidor: falta la credencial de '
    'la cuenta de servicio.'
)
DRIVE_UNREACHABLE = 'No fue posible conectar con Google Drive.'
_drive_unavailable = {'reason': None}


def drive_unavailable_message():
    """Why the last client build failed, in terms an operator can act on."""
    return _drive_unavailable['reason'] or DRIVE_UNREACHABLE


_drive_client_lock = threading.Lock()
#: Credentials are process-wide on purpose: they hold the OAuth token, and
#: sharing them is what stops every photograph from paying for a token exchange.
_drive_credentials = {'fingerprint': None, 'credentials': None}
_drive_movement_credentials = {'fingerprint': None, 'credentials': None}
#: The Drive client is NOT process-wide. ``googleapiclient`` drives it through an
#: ``httplib2.Http``, which caches live TLS sockets in ``self.connections`` with
#: no locking at all. Two Flask worker threads answering two <img> requests would
#: then read and write the same socket, which is what produced
#: DECRYPTION_FAILED_OR_BAD_RECORD_MAC, WRONG_VERSION_NUMBER and a connection
#: closed underneath another thread. One client per thread keeps every socket
#: confined to the thread that uses it.
_drive_thread_state = threading.local()
_drive_movement_thread_state = threading.local()


def _credential_fingerprint(credential_data):
    """Identity of the configured service account, holding no secret material."""
    if credential_data.get('type') == 'authorized_user':
        import hashlib
        return ('authorized_user', hashlib.sha256(json.dumps(credential_data, sort_keys=True).encode()).hexdigest())
    return (
        str(credential_data.get('client_email') or ''),
        str(credential_data.get('private_key_id') or ''),
    )


def reset_drive_client_cache():
    """Drop the memoised credentials and this thread's client; used by tests."""
    with _drive_client_lock:
        _drive_credentials.update({'fingerprint': None, 'credentials': None})
        _drive_movement_credentials.update({'fingerprint': None, 'credentials': None})
    _drive_unavailable['reason'] = None
    for state in (_drive_thread_state, _drive_movement_thread_state):
        for attribute in ('fingerprint', 'service', 'session'):
            if hasattr(state, attribute):
                delattr(state, attribute)


def _shared_credentials(credential_data, fingerprint, *, existing_files=False):
    """The one credentials object for this process, and therefore one token."""
    cache = _drive_movement_credentials if existing_files else _drive_credentials
    with _drive_client_lock:
        if (cache['fingerprint'] == fingerprint
                and cache['credentials'] is not None):
            return cache['credentials']
        if credential_data.get('type') == 'authorized_user':
            from google.oauth2.credentials import Credentials
            credentials = Credentials.from_authorized_user_info(credential_data,
                scopes=['https://www.googleapis.com/auth/drive'])
        else:
            credentials = google.oauth2.service_account.Credentials.from_service_account_info(
                credential_data, scopes=['https://www.googleapis.com/auth/drive'] if existing_files else SCOPES,
            )
        cache.update({'fingerprint': fingerprint, 'credentials': credentials})
        return credentials


def _build_drive_client(*, existing_files=False):
    """Return ``(credentials, service)``: a shared token, a thread-owned transport.

    Building the client costs a couple of milliseconds and no network — the
    discovery document ships with the library — so doing it once per worker
    thread is cheap. What must never be shared is the transport underneath it.
    """
    state = _drive_movement_thread_state if existing_files else _drive_thread_state
    credential_data = _load_drive_credential_data()
    if (credential_data is None):
        _drive_unavailable['reason'] = DRIVE_NOT_CONFIGURED
        return (None, None)
    fingerprint = _credential_fingerprint(credential_data)
    credentials = _shared_credentials(credential_data, fingerprint, existing_files=existing_files)
    _drive_unavailable['reason'] = None

    if (getattr(state, 'fingerprint', None) == fingerprint
            and getattr(state, 'service', None) is not None):
        return (credentials, state.service)

    service = googleapiclient.discovery.build(
        'drive', 'v3', credentials=credentials, cache_discovery=False,
    )
    service_http = getattr(service, '_http', None)
    if (service_http is not None):
        service_http.timeout = DRIVE_HTTP_TIMEOUT_SECONDS
    state.fingerprint = fingerprint
    state.service = service
    # A client rebuilt for a new fingerprint must not keep the old session.
    state.session = None
    return (credentials, service)


def get_drive_authorized_session():
    """A requests session for thumbnailLink, owned by the calling thread.

    ``requests.Session`` holds its own connection pool, so it carries the same
    hazard as the httplib2 transport and is kept thread-local for the same
    reason. The credentials it signs with are still the shared ones.
    """
    credentials = _build_drive_client()[0]
    if credentials is None:
        return None
    session = getattr(_drive_thread_state, 'session', None)
    if session is not None:
        return session
    from google.auth.transport.requests import AuthorizedSession

    session = AuthorizedSession(credentials)
    _drive_thread_state.session = session
    return session


def get_drive_service():
    try:
        return _build_drive_client()[1]
    except Exception:
        _drive_unavailable['reason'] = DRIVE_UNREACHABLE
        current_app.logger.exception('google_drive_client_creation_failed')
        return None


def get_drive_movement_service():
    """Writer for imported files already shared with the configured identity.

    drive.file only writes app-created or picker-authorized files. The separate
    token is used after the inbox verifies an imported original and its parent;
    it does not grant the service account access to unshared folders.
    """
    try:
        return _build_drive_client(existing_files=True)[1]
    except Exception:
        current_app.logger.exception('google_drive_movement_client_creation_failed')
        return None


def get_drive_credentials():
    """The service-account credentials behind the shared Drive client.

    Needed to sign a ``thumbnailLink`` request, which is an ordinary HTTPS GET
    rather than a Drive API method.
    """
    try:
        return _build_drive_client()[0]
    except Exception:
        current_app.logger.exception('google_drive_credentials_unavailable')
        return None

def get_parent_folder_by_ot(ot_code):
    ot_code = str(ot_code).strip()
    parent_2025 = os.environ.get('DRIVE_PARENT_FOLDER_ID_2025')
    parent_2026 = os.environ.get('DRIVE_PARENT_FOLDER_ID_2026')
    parent_default = os.environ.get('DRIVE_PARENT_FOLDER_ID')
    if ot_code.startswith('2025-'):
        return (parent_2025 or parent_default)
    if ot_code.startswith('2026-'):
        return (parent_2026 or parent_default)
    return parent_default

def _escape_drive_query_value(value):
    return str(value).replace('\\', '\\\\').replace("'", "\\'")

def _list_drive_files(service, query, field_names, order_by=None):
    'Lista todos los resultados de Drive incluyendo paginación.'
    files = []
    page_token = None
    while True:
        arguments = {'q': query, 'corpora': 'allDrives', 'supportsAllDrives': True, 'includeItemsFromAllDrives': True, 'fields': f'nextPageToken, files({field_names})', 'pageSize': 1000}
        if order_by:
            arguments['orderBy'] = order_by
        if page_token:
            arguments['pageToken'] = page_token
        response = service.files().list(**arguments).execute(num_retries=DRIVE_NUM_RETRIES)
        files.extend(response.get('files', []))
        page_token = response.get('nextPageToken')
        if (not page_token):
            return files

def get_drive_folder_id(service, folder_name, parent_id):
    'Busca una carpeta únicamente dentro del padre configurado.'
    if (not parent_id):
        current_app.logger.error('drive_parent_folder_not_configured', extra={'folder_name': str(folder_name)})
        return None
    safe_name = _escape_drive_query_value(str(folder_name).strip())
    try:
        exact_query = f"name='{safe_name}' and '{parent_id}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false"
        exact_matches = _list_drive_files(service, exact_query, 'id, name, parents')
        if exact_matches:
            return exact_matches[0]['id']
        if (not ALLOW_PARTIAL_DRIVE_FOLDER_MATCH):
            return None
        partial_query = f"name contains '{safe_name}' and '{parent_id}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false"
        partial_matches = _list_drive_files(service, partial_query, 'id, name, parents', order_by='name')
        if (len(partial_matches) == 1):
            return partial_matches[0]['id']
        if (len(partial_matches) > 1):
            current_app.logger.warning('drive_folder_match_ambiguous', extra={'folder_name': str(folder_name), 'matches': len(partial_matches)})
        return None
    except Exception:
        current_app.logger.exception('drive_folder_lookup_failed', extra={'folder_name': str(folder_name)})
        return None

def canonical_drive_ot_folder_name(ot_code):
    'Mantiene el código de OT usado por las carpetas de la planta.'
    normalized = str((ot_code or '')).strip()
    if normalized.upper().startswith('OT_'):
        return normalized[3:]
    return normalized

def drive_ot_folder_names(ot_code):
    'Busca el código habitual y admite las carpetas con prefijo existentes.'
    raw_name = str((ot_code or '')).strip()
    canonical_name = canonical_drive_ot_folder_name(raw_name)
    return tuple(dict.fromkeys((name for name in (canonical_name, f'OT_{canonical_name}' if canonical_name.startswith('2026-') else raw_name) if name)))

def get_ot_drive_folder(service, ot_code):
    """Localiza una OT dentro de su raíz anual configurada.

    Sólo se memoriza un hallazgo: si la carpeta todavía no existe no se cachea
    el «no está», porque el siguiente paso de varios flujos es precisamente
    crearla y la respuesta caducada les haría creer que sigue ausente.
    """
    cached = _cached_drive_listing('folder', ot_code)
    if cached is not None:
        return cached
    parent_folder_id = get_parent_folder_by_ot(ot_code)
    if (not parent_folder_id):
        return (None, None)
    for folder_name in drive_ot_folder_names(ot_code):
        folder_id = get_drive_folder_id(service, folder_name, parent_folder_id)
        if folder_id:
            found = (folder_id, folder_name)
            _store_drive_listing('folder', ot_code, found)
            return found
    return (None, None)

def ensure_drive_folder(service, folder_name, parent_folder_id):
    'Obtiene o crea una carpeta exacta dentro del padre indicado.'
    folder_id = get_drive_folder_id(service, folder_name, parent_folder_id)
    if folder_id:
        return folder_id
    created = service.files().create(body={'name': str(folder_name).strip(), 'mimeType': DRIVE_FOLDER_MIME_TYPE, 'parents': [parent_folder_id]}, fields='id,name,parents', supportsAllDrives=True).execute()
    return created['id']

def ensure_ot_category_folder(service, ot_code, category_folder_name):
    'Reutiliza la carpeta de OT o crea CODIGO/CATEGORIA bajo su raíz anual.'
    parent_folder_id = get_parent_folder_by_ot(ot_code)
    if (not parent_folder_id):
        raise ValueError('La carpeta raíz anual de Google Drive no está configurada.')
    (ot_folder_id, ot_folder_name) = get_ot_drive_folder(service, ot_code)
    if (not ot_folder_id):
        ot_folder_name = canonical_drive_ot_folder_name(ot_code)
        ot_folder_id = ensure_drive_folder(service, ot_folder_name, parent_folder_id)
    category_name = str((category_folder_name or '')).strip().upper()
    if (not category_name):
        raise ValueError('La categoría de Google Drive no es válida.')
    category_folder_id = ensure_drive_folder(service, category_name, ot_folder_id)
    # Crear una carpeta cambia lo que el selector debe ofrecer, así que la
    # vista memorizada de esta OT deja de ser válida aquí mismo.
    invalidate_drive_listing_cache(ot_code)
    return {'ot_folder_id': ot_folder_id, 'ot_folder_name': ot_folder_name, 'category_folder_id': category_folder_id, 'category_folder_name': category_name}

def upload_drive_file(service, folder_id, filename, mime_type, content):
    'Sube bytes a una carpeta ya autorizada y devuelve sus metadatos.'
    media = googleapiclient.http.MediaIoBaseUpload(io.BytesIO(content), mimetype=str((mime_type or 'application/octet-stream')), resumable=False)
    return service.files().create(body={'name': str(filename).strip(), 'parents': [folder_id]}, media_body=media, fields='id,name,mimeType,size,modifiedTime,parents,thumbnailLink', supportsAllDrives=True).execute()

def get_drive_subfolders(service, parent_folder_id):
    try:
        query = f"'{parent_folder_id}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false"
        return _list_drive_files(service, query, 'id, name, parents', order_by='name')
    except Exception:
        current_app.logger.exception('drive_subfolder_list_failed', extra={'parent_folder_id': parent_folder_id})
        return []

def get_images_in_folder(service, folder_id):
    try:
        query = f"'{folder_id}' in parents and mimeType contains 'image/' and trashed=false"
        # createdTime and the EXIF block travel with the listing so the picker
        # can group photographs by the day they were taken without a second
        # request per file.
        return _list_drive_files(service, query, 'id, name, thumbnailLink, mimeType, size, parents, createdTime, modifiedTime, imageMediaMetadata(time)', order_by='name')
    except Exception:
        current_app.logger.exception('drive_image_list_failed', extra={'folder_id': folder_id})
        return []

def get_unique_images_for_ot(service, ot_code):
    """Obtiene imágenes de FOTOGRAFIAS con respaldo para carpetas antiguas.

    El resultado se memoriza por OT durante `DRIVE_LISTING_CACHE_TTL`. La lista
    se copia al guardarla y al devolverla para que quien la reciba no pueda
    alterar lo que verá el siguiente lector.
    """
    cached = _cached_drive_listing('images', ot_code)
    if cached is not None:
        (found, images) = cached
        return (found, list(images))
    (ot_folder_id, _) = get_ot_drive_folder(service, ot_code)
    if (not ot_folder_id):
        return (False, [])
    subfolders = get_drive_subfolders(service, ot_folder_id)
    photos_folder = next((folder for folder in subfolders if (str((folder.get('name') or '')).strip().upper() == DRIVE_PHOTOS_FOLDER_NAME)), None)
    if photos_folder:
        images = list(get_images_in_folder(service, photos_folder['id']))
    else:
        images = list(get_images_in_folder(service, ot_folder_id))
        for subfolder in subfolders:
            images.extend(get_images_in_folder(service, subfolder['id']))
    unique_images = []
    seen_ids = set()
    for image in images:
        image_id = str((image.get('id') or ''))
        if (image_id and (image_id not in seen_ids)):
            seen_ids.add(image_id)
            unique_images.append(image)
    _store_drive_listing('images', ot_code, (True, list(unique_images)))
    return (True, unique_images)

def tracking_photos_for_ot(ot_id):
    """Return the OT's published tracking photos straight from the database.

    ``fotos_seguimiento`` already stores which Drive files belong to this OT,
    so the report does not need to search Drive by folder name, list every
    subfolder and page through their images on each request. The rows carry
    the Drive ids; the bytes are still fetched from Drive when the report is
    actually built.
    """
    from flask import url_for

    from models.produccion import FotoSeguimiento

    photos = (
        FotoSeguimiento.query
        .filter_by(ot_id=ot_id)
        .order_by(FotoSeguimiento.orden.asc(), FotoSeguimiento.id.asc())
        .all()
    )
    return [
        {
            'id': photo.drive_file_id,
            'name': photo.nombre,
            # A selector shows previews, so this points at the thumbnail route
            # rather than the full-image one: rendering a gallery must not pull
            # the original bytes of every published photograph.
            'thumbnailLink': url_for(
                'gestion_ot_bp.seguimiento_photo_thumbnail', photo_id=photo.id
            ),
            'imageLink': url_for(
                'gestion_ot_bp.seguimiento_photo_image', photo_id=photo.id
            ),
            'source': 'tracking',
        }
        for photo in photos
    ]


def images_for_report(service, ot, scan_drive=True):
    """Fotografías que ofrece el reporte: las de la carpeta de Drive de la OT.

    El reporte fotográfico y el seguimiento de la OT son cosas distintas. El
    seguimiento guarda lo que alguien publicó desde TSM Core; el reporte
    documenta lo que hay en la carpeta de Drive, que es donde planta sube las
    fotografías. Responder con lo publicado hacía que las subidas directas a
    Drive no aparecieran nunca en el selector.

    `scan_drive` se conserva por compatibilidad con quien ya lo pasaba; la
    carpeta se consulta igualmente.
    """
    if service is None:
        return False, []
    return get_unique_images_for_ot(service, str(ot.ot).strip())


def download_drive_image(service, image_id, max_bytes=MAX_REPORT_IMAGE_BYTES):
    'Descarga una imagen de Drive con límites de MIME y tamaño.'
    metadata = service.files().get(fileId=image_id, fields='id,name,mimeType,size,parents', supportsAllDrives=True).execute(num_retries=DRIVE_NUM_RETRIES)
    mime_type = str((metadata.get('mimeType') or ''))
    declared_size = int((metadata.get('size') or 0))
    if (not mime_type.startswith('image/')):
        raise ValueError('El archivo seleccionado no es una imagen.')
    if ((declared_size <= 0) or (declared_size > max_bytes)):
        raise ValueError('La imagen supera el tamaño permitido.')
    media_request = service.files().get_media(fileId=image_id, supportsAllDrives=True)
    buffer = io.BytesIO()
    downloader = googleapiclient.http.MediaIoBaseDownload(buffer, media_request, chunksize=(512 * 1024))
    done = False
    while (not done):
        (_, done) = downloader.next_chunk(num_retries=DRIVE_NUM_RETRIES)
        if (buffer.tell() > max_bytes):
            raise ValueError('La imagen supera el tamaño permitido.')
    return (buffer.getvalue(), mime_type)

def report_source_image(service, image_id):
    'Bytes de la foto que entra al reporte: la versión reducida de Drive o el original.'
    if REPORT_SOURCE_SIZE:
        from services import drive_media
        try:
            (payload, mime_type) = drive_media.fetch_rendition(service, image_id, REPORT_SOURCE_SIZE)
            if (len(payload) <= MAX_REPORT_IMAGE_BYTES):
                return (payload, mime_type)
        except Exception as error:
            current_app.logger.info('report_rendition_unavailable image_id=%s reason=%s', image_id, type(error).__name__)
    return download_drive_image(service, image_id)

def _cached_photo_count(ot_id):
    from utils.runtime_settings import local_operational_cache_allowed
    if not local_operational_cache_allowed():
        return None
    now = time.monotonic()
    with _photo_count_cache_lock:
        cached = _photo_count_cache.get(ot_id)
        if (cached and ((now - cached['stored_at']) < PHOTO_COUNT_CACHE_TTL)):
            return cached['payload']
        if cached:
            _photo_count_cache.pop(ot_id, None)
    return None

def _store_photo_count(ot_id, payload):
    from utils.runtime_settings import local_operational_cache_allowed
    if not local_operational_cache_allowed():
        return
    with _photo_count_cache_lock:
        if (len(_photo_count_cache) >= PHOTO_COUNT_CACHE_MAX_ITEMS):
            oldest_key = min(_photo_count_cache, key=(lambda key: _photo_count_cache[key]['stored_at']))
            _photo_count_cache.pop(oldest_key, None)
        _photo_count_cache[ot_id] = {'payload': payload, 'stored_at': time.monotonic()}

def invalidate_photo_count_cache(ot_id):
    with _photo_count_cache_lock:
        _photo_count_cache.pop(ot_id, None)


def _drive_listing_key(kind, ot_code):
    """Clave por OT, normalizada para que dos OT nunca se mezclen."""
    return (kind, str(ot_code or '').strip().upper())


def _cached_drive_listing(kind, ot_code):
    from utils.runtime_settings import local_operational_cache_allowed
    if DRIVE_LISTING_CACHE_TTL <= 0 or not local_operational_cache_allowed():
        return None
    key = _drive_listing_key(kind, ot_code)
    now = time.monotonic()
    with _drive_listing_cache_lock:
        entry = _drive_listing_cache.get(key)
        if entry is None:
            return None
        if (now - entry['stored_at']) >= DRIVE_LISTING_CACHE_TTL:
            _drive_listing_cache.pop(key, None)
            return None
        return entry['payload']


def _store_drive_listing(kind, ot_code, payload):
    from utils.runtime_settings import local_operational_cache_allowed
    if DRIVE_LISTING_CACHE_TTL <= 0 or not local_operational_cache_allowed():
        return
    key = _drive_listing_key(kind, ot_code)
    with _drive_listing_cache_lock:
        if (key not in _drive_listing_cache
                and len(_drive_listing_cache) >= DRIVE_LISTING_CACHE_MAX_ITEMS):
            oldest = min(
                _drive_listing_cache,
                key=lambda item: _drive_listing_cache[item]['stored_at'],
            )
            _drive_listing_cache.pop(oldest, None)
        _drive_listing_cache[key] = {
            'payload': payload, 'stored_at': time.monotonic(),
        }


def invalidate_drive_listing_cache(ot_code=None):
    """Olvida la vista de Drive de una OT, o de todas si no se indica ninguna.

    Se llama desde cualquier escritura que cambie lo que el selector debe
    mostrar: subir una fotografía, subir un documento o crear una carpeta de
    categoría. Es lo que evita que alguien suba una foto y tenga que esperar
    el TTL para verla.
    """
    with _drive_listing_cache_lock:
        if ot_code is None:
            _drive_listing_cache.clear()
            return
        prefix = str(ot_code or '').strip().upper()
        for key in [item for item in _drive_listing_cache if item[1] == prefix]:
            _drive_listing_cache.pop(key, None)


def reset_drive_listing_cache():
    """Vacía la caché completa; lo usan las pruebas."""
    invalidate_drive_listing_cache()

def get_logo_base64():
    logo_filename = current_app.config.get('ORGANIZATION_LOGO_FILENAME', '')
    if (not logo_filename):
        return ''
    try:
        logo_path = os.path.join(current_app.root_path, 'static', 'images', os.path.basename(logo_filename))
        if (not os.path.exists(logo_path)):
            current_app.logger.warning('report_logo_missing', extra={'logo_path': logo_path})
            return ''
        with open(logo_path, 'rb') as file:
            encoded = base64.b64encode(file.read()).decode('utf-8')
        return f'data:image/png;base64,{encoded}'
    except Exception:
        current_app.logger.exception('report_logo_load_failed')
        return ''

#: Miniatura de la galería del reporte (tarjetas de ~240 px, pantallas densas).
GALLERY_PREVIEW_SIZE = 640
#: Fuente del editor: recortar sobre la miniatura y ampliar el trozo salía
#: pixelado, así que se recorta sobre lo más grande que Drive sirve reducido.
EDITABLE_PREVIEW_SIZE = 1600
REPORT_PREVIEW_MAX_AGE = max(0, int(os.environ.get('REPORT_PREVIEW_MAX_AGE', str(12 * 3600))))


def _thumbnail_url(ot_id, image):
    """Miniatura servida por TSM Core, no el `thumbnailLink` de Google.

    La política de seguridad sólo deja cargar imágenes del mismo origen, y el
    `thumbnailLink` además exige una sesión de Google con acceso a la carpeta:
    pedido directo desde el navegador, el selector quedaba en blanco.
    """
    return url_for('reporte_bp.api_foto_drive', ot_id=ot_id, file_id=image['id'])


def _editable_image_url(ot_id, image):
    """La misma fotografía, pedida en grande para el editor (mismo origen)."""
    return url_for('reporte_bp.api_foto_drive', ot_id=ot_id, file_id=image['id'], uso='editar')

def _parse_selected_images(raw_keys):
    """Una foto sólo puede pertenecer a un proceso, aunque cambie su etiqueta."""
    selected = []
    owner_by_image = {}
    for raw_key in raw_keys:
        parts = raw_key.split('::')
        if (len(parts) != 3):
            raise ValueError('La selección de imágenes no es válida.')
        process_name = parts[0].strip()
        image_id = parts[1].strip()
        image_label = parts[2].strip()
        is_local = bool(LOCAL_IMAGE_ID_PATTERN.fullmatch(image_id))
        if ((not process_name) or (len(process_name) > 100) or (not image_label) or (len(image_label) > 100) or ((not is_local) and (not REPORT_IMAGE_ID_PATTERN.fullmatch(image_id)))):
            raise ValueError('La selección de imágenes no es válida.')
        previous_process = owner_by_image.get(image_id)
        if previous_process is not None:
            if previous_process != process_name:
                raise ValueError(
                    f'Una fotografía está asignada a más de un proceso '
                    f'({previous_process} y {process_name}). Revisa la selección.'
                )
            continue
        owner_by_image[image_id] = process_name
        selected.append({'key': raw_key, 'process_name': process_name, 'image_id': image_id, 'image_label': image_label, 'is_local': is_local})
    return selected

def _decode_client_image(data_uri):
    if ((not isinstance(data_uri, str)) or (not data_uri)):
        raise ValueError('La imagen local no contiene datos válidos.')
    mime_type = None
    encoded = data_uri
    if data_uri.startswith('data:'):
        (header, separator, encoded) = data_uri.partition(',')
        if ((not separator) or (';base64' not in header)):
            raise ValueError('La imagen local no contiene datos válidos.')
        mime_type = header[5:].split(';', 1)[0].lower()
        if (mime_type not in ALLOWED_CLIENT_IMAGE_MIME_TYPES):
            raise ValueError('El formato de la imagen local no está permitido.')
    maximum_encoded_length = (((MAX_REPORT_IMAGE_BYTES * 4) // 3) + 16)
    if (len(encoded) > maximum_encoded_length):
        raise ValueError('La imagen local supera el tamaño permitido.')
    try:
        image_bytes = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as error:
        raise ValueError('La imagen local no contiene Base64 válido.') from error
    if ((not image_bytes) or (len(image_bytes) > MAX_REPORT_IMAGE_BYTES)):
        raise ValueError('La imagen local supera el tamaño permitido.')
    return (image_bytes, mime_type)

def _open_validated_image(image_bytes):
    try:
        with Image.open(io.BytesIO(image_bytes)) as verification_image:
            verification_image.verify()
        with Image.open(io.BytesIO(image_bytes)) as source_image:
            source_image.load()
            if (not image_dimensions_are_allowed(source_image)):
                raise ValueError('La imagen supera la resolución permitida.')
            image = source_image.copy()
    except (UnidentifiedImageError, OSError) as error:
        raise ValueError('El archivo no contiene una imagen válida.') from error
    if ((ImageOps is not None) and hasattr(ImageOps, 'exif_transpose')):
        image = ImageOps.exif_transpose(image)
    return image

def _prepare_report_image(image, already_cropped=False):
    if (not already_cropped):
        (width, height) = image.size
        crop_x = int((width * 0.06))
        crop_y = int((height * 0.06))
        if (((width - (2 * crop_x)) > 10) and ((height - (2 * crop_y)) > 10)):
            image = image.crop((crop_x, crop_y, (width - crop_x), (height - crop_y)))
        (width, height) = image.size
        target_ratio = (4.0 / 3.0)
        current_ratio = ((width / height) if height else target_ratio)
        if (current_ratio < target_ratio):
            new_height = max(1, int((width / target_ratio)))
            offset = max(((height - new_height) // 2), 0)
            image = image.crop((0, offset, width, (offset + new_height)))
        elif (current_ratio > target_ratio):
            new_width = max(1, int((height * target_ratio)))
            offset = max(((width - new_width) // 2), 0)
            image = image.crop((offset, 0, (offset + new_width), height))
    if (image.width > REPORT_OUTPUT_MAX_WIDTH):
        ratio = (REPORT_OUTPUT_MAX_WIDTH / image.width)
        resampling = getattr(Image, 'Resampling', Image)
        lanczos = getattr(resampling, 'LANCZOS', Image.BICUBIC)
        image = image.resize((REPORT_OUTPUT_MAX_WIDTH, max(1, int((image.height * ratio)))), lanczos)
    if (image.mode != 'RGB'):
        image = image.convert('RGB')
    resampling = getattr(Image, 'Resampling', Image)
    lanczos = getattr(resampling, 'LANCZOS', Image.BICUBIC)
    working_image = image
    minimum_width = min(320, working_image.width)
    while True:
        quality_values = [REPORT_OUTPUT_JPEG_QUALITY, max(55, (REPORT_OUTPUT_JPEG_QUALITY - 10)), 45]
        for quality in dict.fromkeys(quality_values):
            output = io.BytesIO()
            working_image.save(output, format='JPEG', quality=quality, optimize=True)
            encoded_bytes = output.getvalue()
            if (len(encoded_bytes) <= MAX_REPORT_RENDERED_IMAGE_BYTES):
                return (base64.b64encode(encoded_bytes).decode('ascii'), len(encoded_bytes))
        if (working_image.width <= minimum_width):
            break
        next_width = max(minimum_width, int((working_image.width * 0.8)))
        next_height = max(1, int((working_image.height * (next_width / working_image.width))))
        working_image = working_image.resize((next_width, next_height), lanczos)
    raise ValueError('La fotografía no pudo optimizarse al tamaño requerido para el reporte.')

@reporte_bp.get('/reporte/api/fotos/<int:ot_id>/conteo')
@login_required
@permission_required('reports.generate')
def api_conteo_fotos_drive(ot_id):
    ot = db.session.get(CatalogoOT, ot_id)
    if (ot is None):
        return (jsonify({'success': False, 'error': 'La OT no existe.'}), 404)
    cached = _cached_photo_count(ot_id)
    if (cached is not None):
        return jsonify({**cached, 'cached': True})
    tracked = tracking_photos_for_ot(ot_id)
    if tracked:
        payload = {'success': True, 'count': len(tracked), 'folder_found': True, 'ot': ot.ot}
        _store_photo_count(ot_id, payload)
        return jsonify({**payload, 'cached': False})
    service = get_drive_service()
    if (service is None):
        return (jsonify({'success': False, 'error': 'No fue posible conectar con Google Drive.'}), 503)
    try:
        (folder_found, images) = get_unique_images_for_ot(service, str(ot.ot).strip())
        payload = {'success': True, 'count': len(images), 'folder_found': folder_found, 'ot': ot.ot}
        _store_photo_count(ot_id, payload)
        return jsonify({**payload, 'cached': False})
    except Exception:
        current_app.logger.exception('photo_count_failed', extra={'ot_id': ot_id, 'ot_code': ot.ot})
        return (jsonify({'success': False, 'error': 'No fue posible consultar las fotografías.'}), 502)

@reporte_bp.get('/reporte/api/fotos/<int:ot_id>')
@login_required
@permission_required('reports.generate')
def api_obtener_fotos_drive(ot_id):
    ot = db.session.get(CatalogoOT, ot_id)
    if (ot is None):
        return (jsonify({'success': False, 'error': 'La OT no existe.'}), 404)
    # El selector muestra la carpeta de Drive de la OT, no el seguimiento.
    service = get_drive_service()
    if service is None:
        return (jsonify({'success': False, 'error': 'No fue posible conectar con Google Drive.'}), 503)
    try:
        (folder_found, images) = images_for_report(service, ot)
        if (not folder_found):
            return jsonify({'success': True, 'fotos': []})
        return jsonify({'success': True, 'fotos': [{'id': image['id'], 'nombre': (image.get('name') or 'Fotografía'), 'thumbnail': _thumbnail_url(ot_id, image), 'imagen': _editable_image_url(ot_id, image)} for image in images]})
    except Exception:
        current_app.logger.exception('photo_gallery_load_failed', extra={'ot_id': ot_id, 'ot_code': ot.ot})
        return (jsonify({'success': False, 'error': 'Ocurrió un error al consultar las fotografías.'}), 502)


@reporte_bp.get('/reporte/api/fotos/<int:ot_id>/drive/<file_id>')
@login_required
@permission_required('reports.generate')
def api_foto_drive(ot_id, file_id):
    """Una fotografía de la carpeta de Drive de la OT, servida por TSM Core.

    Sólo se entrega una foto que esté en la carpeta de esta OT: el backend no
    se vuelve un intermediario para cualquier archivo que la cuenta de servicio
    pueda leer. La lista sale de la misma caché que usa el selector, así que
    abrir la galería no repite la búsqueda en Drive por cada tarjeta.
    """
    from services import drive_media

    if (not REPORT_IMAGE_ID_PATTERN.match(file_id)):
        return ('La fotografía no pertenece a esta OT.', 404)
    ot = db.session.get(CatalogoOT, ot_id)
    if (ot is None):
        return ('La OT no existe.', 404)
    service = get_drive_service()
    if (service is None):
        return (drive_unavailable_message(), 503)
    try:
        (folder_found, images) = images_for_report(service, ot)
    except Exception:
        current_app.logger.exception('report_preview_listing_failed', extra={'ot_id': ot_id})
        return ('No fue posible consultar las fotografías.', 502)
    image = next((item for item in images if str(item.get('id')) == file_id), None) if folder_found else None
    if (image is None):
        return ('La fotografía no pertenece a esta OT.', 404)
    link = image.get('thumbnailLink')

    editable = request.args.get('uso') == 'editar'
    size = EDITABLE_PREVIEW_SIZE if editable else GALLERY_PREVIEW_SIZE
    tag = drive_media.thumbnail_etag(file_id, size).strip('W/"')
    cache_control = f'private, max-age={REPORT_PREVIEW_MAX_AGE}'
    if request.if_none_match.contains_weak(tag):
        # El navegador ya la tiene: ni una llamada a Drive.
        return ('', 304, {'Cache-Control': cache_control, 'ETag': f'W/"{tag}"'})
    try:
        # La galería comparte la caché de miniaturas; el tamaño del editor no
        # la llena (lo pide una persona a la vez, al abrir una foto).
        if editable:
            (payload, mime_type) = drive_media.fetch_rendition(service, file_id, size, thumbnail_link=link)
        else:
            (payload, mime_type) = drive_media.fetch_thumbnail(service, file_id, size, thumbnail_link=link)
    except FileNotFoundError:
        return ('La fotografía ya no está en Google Drive.', 404)
    except drive_media.ThumbnailUnavailable as error:
        current_app.logger.info('report_preview_unavailable file_id=%s reason=%s', file_id, error)
        return ('La miniatura no está disponible.', 415)
    except Exception:
        current_app.logger.exception('report_preview_failed', extra={'ot_id': ot_id, 'file_id': file_id})
        return ('No fue posible cargar la fotografía.', 502)
    response = send_file(io.BytesIO(payload), mimetype=mime_type)
    response.headers['Cache-Control'] = cache_control
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.set_etag(tag, weak=True)
    return response.make_conditional(request)
