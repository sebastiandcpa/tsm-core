"""Validated administrative covers; callers own the commit/rollback boundary."""

import base64
import binascii
import io
import re
import warnings
from datetime import datetime, timezone

from PIL import Image, UnidentifiedImageError

from db_config import db
from models.ot_header_photo import OTHeaderPhoto
from models.produccion import BitacoraOT
from services.work_order_service import lock_work_order_by_id
from utils.schema_capabilities import get_schema_capabilities

MAX_BYTES = 2 * 1024 * 1024
MAX_PIXELS = 20_000_000
MIME_FORMATS = {'image/jpeg': 'JPEG', 'image/png': 'PNG', 'image/webp': 'WEBP'}


class CoverError(ValueError):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code, self.status = code, status


def available():
    return bool(getattr(get_schema_capabilities(), 'supports_ot_header_photo', False))


def drive_available():
    return bool(getattr(get_schema_capabilities(), 'supports_ot_header_drive', False))


def can_edit(actor):
    return actor.has_role('administrador_sistema') and actor.has_permission('photos.view')


def cover_payload(order_id):
    if not available():
        return None
    cover = db.session.get(OTHeaderPhoto, order_id)
    if not cover:
        return None
    return {
        'kind': 'none' if cover.kind == 'illustration' else cover.kind,
        'name': '' if cover.kind == 'illustration' else cover.name, 'x': cover.x, 'y': cover.y,
        'zoom': cover.zoom, 'version': cover.version,
        'image_url': f'/api/v1/orders/{order_id}/header-photo/image?v={cover.version}' if cover.kind == 'photo' else None,
        'updated_at': cover.updated_at.isoformat(), 'updated_by': cover.updated_by,
        'drive_file_id': cover.drive_file_id if drive_available() else None,
    }


def drive_candidates(order):
    from controllers.reporte_fotografico_controller import get_drive_service
    from services.drive_picker import list_ot_drive_candidates
    service = get_drive_service()
    if service is None:
        raise CoverError('DRIVE_UNAVAILABLE', 'No fue posible conectar con Google Drive. Vuelve a intentarlo.', 503)
    try:
        listing = list_ot_drive_candidates(service, str(order.ot).strip(), 'photos')
    except Exception:
        raise CoverError('DRIVE_UNAVAILABLE', 'No se pudieron consultar las fotografías de esta OT. Vuelve a intentarlo.', 502) from None
    return service, listing


def drive_reference(order, file_id):
    if not isinstance(file_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,200}', file_id):
        raise CoverError('INVALID_DRIVE_REFERENCE', 'Elige una fotografía de la carpeta de esta OT.')
    service, listing = drive_candidates(order)
    candidate = next((item for item in listing.get('files', []) if item['id'] == file_id), None)
    if not candidate:
        raise CoverError('DRIVE_PHOTO_NOT_FOUND', 'La fotografía ya no está en la carpeta de esta OT. Elige otra.', 404)
    if candidate.get('mime_type') not in MIME_FORMATS:
        raise CoverError('INVALID_IMAGE', 'Elige una fotografía JPG, PNG o WebP de esta OT.')
    return service, candidate


def _integer(body, key, low, high):
    value = body.get(key)
    if type(value) is not int or not low <= value <= high:
        raise CoverError('INVALID_COVER', f'El valor de {key} no es válido.')
    return value


def _image(data):
    if not isinstance(data, str) or len(data) > (MAX_BYTES * 4 // 3 + 80):
        raise CoverError('COVER_TOO_LARGE', 'La imagen supera 2 MB. Elige una versión más pequeña.', 413)
    match = re.fullmatch(r'data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)', data)
    if not match:
        raise CoverError('INVALID_IMAGE', 'Elige una imagen JPG, PNG o WebP válida.')
    try:
        content = base64.b64decode(match[2], validate=True)
    except (ValueError, binascii.Error):
        raise CoverError('INVALID_IMAGE', 'No se pudo leer la imagen. Elige otro archivo.') from None
    if not content or len(content) > MAX_BYTES:
        raise CoverError('COVER_TOO_LARGE', 'La imagen debe ocupar entre 1 byte y 2 MB.', 413)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(content)) as image:
                if image.format != MIME_FORMATS[match[1]] or image.width * image.height > MAX_PIXELS:
                    raise CoverError('INVALID_IMAGE', 'La imagen o sus dimensiones no son válidas. Elige otra foto.')
                image.verify()
            with Image.open(io.BytesIO(content)) as image:
                image.load()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombWarning, Image.DecompressionBombError):
        raise CoverError('INVALID_IMAGE', 'El archivo no contiene una imagen válida. Elige otra foto.') from None
    return content, match[1]


def save_cover(order_id, actor, body):
    if not drive_available():
        raise CoverError('SCHEMA_REQUIRED', 'El guardado de referencias requiere la actualización 20261004_0086.', 503)
    if not isinstance(body, dict):
        raise CoverError('INVALID_COVER', 'Envía los datos de la foto y el encuadre.')
    kind = body.get('kind')
    if kind not in ('photo', 'none'):
        raise CoverError('INVALID_COVER', 'Elige una foto de referencia o una cabecera sin foto.')
    x, y = _integer(body, 'x', 0, 100), _integer(body, 'y', 0, 100)
    zoom = _integer(body, 'zoom', 100, 160)
    version = _integer(body, 'expected_version', 0, 2**31 - 1)
    drive_id = body.get('drive_file_id')
    if drive_id is not None and (kind != 'photo' or 'image_data' in body):
        raise CoverError('INVALID_COVER', 'Elige una referencia de Drive o una imagen de tu equipo.')
    image = _image(body['image_data']) if kind == 'photo' and 'image_data' in body else None
    candidate = None
    if drive_id is not None:
        from models.catalogo_ot import CatalogoOT
        source_order = db.session.get(CatalogoOT, order_id)
        if not source_order or source_order.archivado:
            raise CoverError('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
        _, candidate = drive_reference(source_order, drive_id)
    order = lock_work_order_by_id(order_id)
    if order is None:
        raise CoverError('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
    cover = db.session.get(OTHeaderPhoto, order_id)
    if version != (cover.version if cover else 0):
        raise CoverError('COVER_VERSION_CONFLICT', 'Otro administrador cambió esta foto. Cierra el editor y actualiza la página para revisarla antes de guardar.', 409)
    if kind == 'photo' and not image and not candidate and (not cover or cover.kind != 'photo'):
        raise CoverError('INVALID_IMAGE', 'Elige una imagen antes de guardar la foto.')
    if not cover:
        cover = OTHeaderPhoto(ot_id=order_id)
        db.session.add(cover)
    if candidate:
        cover.name = candidate['name'][:240]
        cover.drive_file_id = drive_id
        cover.mime_type, cover.size = candidate['mime_type'], candidate.get('size')
        cover.content = None
    elif image:
        raw_name = body.get('name', '')
        if not isinstance(raw_name, str):
            raise CoverError('INVALID_COVER', 'El nombre del archivo no es válido.')
        cover.name = re.sub(r'[\x00-\x1f\x7f]', '', raw_name.replace('\\', '/').split('/')[-1])[:240] or 'Foto de cabecera'
        cover.content, cover.mime_type = image
        cover.size = len(cover.content)
        cover.drive_file_id = None
    elif kind != 'photo':
        cover.name = ''
        cover.content = cover.mime_type = cover.size = None
        cover.drive_file_id = None
    cover.kind, cover.x, cover.y, cover.zoom = kind, x, y, zoom
    cover.version = version + 1
    cover.updated_by_id, cover.updated_by = actor.id, actor.nombre
    cover.updated_at = datetime.now(timezone.utc)
    action = 'Publicó una foto de referencia de Drive y su encuadre.' if candidate else {'photo': 'Actualizó la foto y el encuadre de referencia.', 'none': 'Quitó la foto de referencia.'}[kind]
    db.session.add(BitacoraOT(ot_id=order_id, usuario_id=actor.id, usuario_nombre=actor.nombre, mensaje=action, tipo='audit'))
    db.session.flush()
    return cover_payload(order_id)
