"""Photograph bytes for the browser: small thumbnails first, full media on demand.

A gallery card does not need the original photograph. Asking Drive for the
original meant one metadata call plus a chunked download of several megabytes
*per card*, which is what made an OT workspace take tens of seconds to paint.

This module adds the cheap half of that pipeline: Drive already renders a
thumbnail for every image it stores, and ``thumbnailLink`` serves it at a
requested pixel size. Fetching that costs one metadata call and one small
response, and the result is cacheable because a Drive file id never points at
different content.

Drive stays the byte truth. Nothing here is persisted: the cache is a bounded,
in-process, best-effort accelerator that a restart simply empties.
"""

import os
import threading
import time


#: Pixel sizes the thumbnail endpoint will ask Drive for. A closed set keeps a
#: caller from turning the endpoint into an arbitrary image-resizing service.
THUMBNAIL_SIZES = (160, 320, 640, 1024)
DEFAULT_THUMBNAIL_SIZE = 320

#: Drive hands back thumbnails around 220px; the size token is rewritten.
_SIZE_TOKEN_PREFIX = '=s'

#: Una miniatura de Drive no cambia mientras el archivo sea el mismo. Con 15
#: minutos casi toda tarjeta volvía a Drive (~500 ms): la galería se abre a lo
#: largo del día, no dentro de un cuarto de hora. Doce horas cubren la jornada.
THUMBNAIL_CACHE_TTL = max(0, int(os.environ.get('DRIVE_THUMBNAIL_CACHE_TTL', str(12 * 60 * 60))))
THUMBNAIL_CACHE_MAX_ITEMS = max(1, int(os.environ.get('DRIVE_THUMBNAIL_CACHE_MAX_ITEMS', '600')))
#: A thumbnail Drive returns larger than this is not worth caching in memory.
#: 600 × 256 KB acota el peor caso a ~150 MB; una tarjeta real pesa 20–60 KB.
THUMBNAIL_CACHE_MAX_ENTRY_BYTES = max(
    32 * 1024, int(os.environ.get('DRIVE_THUMBNAIL_CACHE_MAX_ENTRY_BYTES', str(256 * 1024))),
)
THUMBNAIL_HTTP_TIMEOUT_SECONDS = max(
    3, int(os.environ.get('DRIVE_THUMBNAIL_HTTP_TIMEOUT_SECONDS', '15')),
)

#: Reintentos de una llamada de LECTURA a Drive.
#:
#: ``google-api-python-client`` los aplica sólo a lo que de verdad es
#: transitorio —429 y 5xx— con espera exponencial y jitter; un 404 o un permiso
#: denegado no se reintentan nunca. Cero deja el comportamiento anterior.
#:
#: Deliberadamente NO se usa en `files().create()`: un alta que el servidor
#: llegó a confirmar pero cuya respuesta se perdió se repetiría, y el resultado
#: sería una carpeta o una fotografía duplicada en Drive. Ahí es preferible un
#: error que el operador repite a mano.
DRIVE_NUM_RETRIES = max(0, min(5, int(os.environ.get('DRIVE_NUM_RETRIES', '3'))))

_cache = {}
_cache_lock = threading.Lock()


class ThumbnailUnavailable(RuntimeError):
    """Drive has no thumbnail for this file, or would not serve it."""


def normalize_size(raw_size):
    """Snap a requested size to the closest allowed one."""
    try:
        requested = int(raw_size)
    except (TypeError, ValueError):
        return DEFAULT_THUMBNAIL_SIZE
    return min(THUMBNAIL_SIZES, key=lambda size: (abs(size - requested), size))


def thumbnail_etag(file_id, size):
    """A validator for one file at one size.

    A Drive file id identifies immutable content for our purposes — replacing a
    photograph creates a new file with a new id — so the pair is a sound
    validator and lets the browser skip the body on every later view.
    """
    return f'W/"thumb-{file_id}-s{size}"'


def image_etag(file_id):
    return f'W/"image-{file_id}"'


def resize_thumbnail_link(link, size):
    """Rewrite Drive's size token so it renders the width we actually show."""
    text = str(link or '')
    if not text:
        return ''
    marker = text.rfind(_SIZE_TOKEN_PREFIX)
    if marker == -1:
        separator = '&' if '?' in text else '?'
        return f'{text}{separator}sz=s{size}'
    return f'{text[:marker]}{_SIZE_TOKEN_PREFIX}{size}'


def _prune_locked(now):
    expired = [key for key, entry in _cache.items() if entry['expires_at'] <= now]
    for key in expired:
        _cache.pop(key, None)
    while len(_cache) > THUMBNAIL_CACHE_MAX_ITEMS:
        oldest = min(_cache, key=lambda key: _cache[key]['stored_at'])
        _cache.pop(oldest, None)


def cached_thumbnail(file_id, size):
    if THUMBNAIL_CACHE_TTL <= 0:
        return None
    now = time.monotonic()
    with _cache_lock:
        entry = _cache.get((file_id, size))
        if entry is None:
            return None
        if entry['expires_at'] <= now:
            _cache.pop((file_id, size), None)
            return None
        return entry['payload'], entry['mime_type']


def store_thumbnail(file_id, size, payload, mime_type):
    if THUMBNAIL_CACHE_TTL <= 0 or len(payload) > THUMBNAIL_CACHE_MAX_ENTRY_BYTES:
        return
    now = time.monotonic()
    with _cache_lock:
        _cache[(file_id, size)] = {
            'payload': payload,
            'mime_type': mime_type,
            'stored_at': now,
            'expires_at': now + THUMBNAIL_CACHE_TTL,
        }
        _prune_locked(now)


def reset_thumbnail_cache():
    """Clear the accelerator; used by tests and by credential changes."""
    with _cache_lock:
        _cache.clear()


def describe_files(service, file_ids):
    """Drive metadata for exactly these files, and nothing else.

    Published photographs are stored as references, so the database knows their
    id and name but not their MIME type or size. When a caller genuinely needs
    those — the report does, to refuse a file that is not an image or is too
    large — this asks Drive about the selected files only, never about the
    folder they live in.
    """
    described = {}
    for file_id in dict.fromkeys(file_ids):
        if not file_id:
            continue
        try:
            described[file_id] = service.files().get(
                fileId=file_id,
                fields='id, name, mimeType, size, parents, trashed, thumbnailLink',
                supportsAllDrives=True,
            ).execute(num_retries=DRIVE_NUM_RETRIES)
        except Exception:
            # An unreadable file is simply not described; the caller decides
            # whether that is fatal for what it is doing.
            continue
    return described


def fetch_thumbnail(service, file_id, size, *, session_factory=None, thumbnail_link=None):
    """Return ``(bytes, mime_type)`` for one Drive image at ``size`` pixels.

    One metadata call for ``thumbnailLink`` and one small authorized GET — or
    only the GET when the caller already holds the link from a folder listing.
    The original photograph is never downloaded.
    """
    cached = cached_thumbnail(file_id, size)
    if cached is not None:
        return cached
    payload, mime_type = fetch_rendition(
        service, file_id, size, session_factory=session_factory, thumbnail_link=thumbnail_link,
    )
    store_thumbnail(file_id, size, payload, mime_type)
    return payload, mime_type


def fetch_rendition(service, file_id, size, *, session_factory=None, thumbnail_link=None):
    """La foto que Drive ya reduce a ``size`` píxeles, sin pasar por la caché.

    La usa también el reporte fotográfico, que pide tamaños mayores que los de
    una tarjeta y no debe llenar la memoria compartida con ellos.

    ``thumbnail_link`` es el enlace que ya trae el listado de la carpeta: con
    él se ahorra la consulta de metadatos, que en una galería de 40 fotos eran
    40 llamadas más a Drive. Si ese enlace venció, se pide uno nuevo.
    """
    if thumbnail_link:
        try:
            return _download_rendition(
                resize_thumbnail_link(thumbnail_link, size), None, session_factory,
            )
        except ThumbnailUnavailable:
            pass
    metadata = service.files().get(
        fileId=file_id,
        fields='id, name, mimeType, size, trashed, thumbnailLink',
        supportsAllDrives=True,
    ).execute(num_retries=DRIVE_NUM_RETRIES)
    if metadata.get('trashed'):
        raise FileNotFoundError('El archivo fue eliminado de Drive.')
    if not str(metadata.get('mimeType') or '').startswith('image/'):
        raise ThumbnailUnavailable('El archivo no es una imagen.')

    link = resize_thumbnail_link(metadata.get('thumbnailLink'), size)
    if not link:
        raise ThumbnailUnavailable('Google Drive todavía no generó una miniatura.')
    return _download_rendition(link, metadata.get('mimeType'), session_factory)


def _download_rendition(link, declared_mime_type, session_factory):
    session = (session_factory or _authorized_session)()
    if session is None:
        raise ThumbnailUnavailable('No fue posible autorizar la miniatura.')

    response = session.get(link, timeout=THUMBNAIL_HTTP_TIMEOUT_SECONDS)
    status = int(getattr(response, 'status_code', 0) or 0)
    if status != 200:
        raise ThumbnailUnavailable(f'Google Drive respondió {status} a la miniatura.')

    payload = response.content
    if not payload:
        raise ThumbnailUnavailable('La miniatura llegó vacía.')
    mime_type = str(
        getattr(response, 'headers', {}).get('Content-Type')
        or declared_mime_type
        or 'image/jpeg'
    ).split(';')[0].strip()
    return payload, mime_type


def _authorized_session():
    """A requests session that signs Drive thumbnail URLs with the service account.

    Owned by the calling thread: its connection pool must not be shared between
    concurrent media requests, for the same reason the Drive client is not.
    """
    from controllers.reporte_fotografico_controller import get_drive_authorized_session

    return get_drive_authorized_session()
