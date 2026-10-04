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


def can_edit(actor):
    return actor.has_role('administrador_sistema') and actor.has_permission('photos.view')


def cover_payload(order_id):
    if not available():
        return None
    cover = db.session.get(OTHeaderPhoto, order_id)
    if not cover:
        return None
    return {
        'kind': cover.kind, 'name': cover.name, 'x': cover.x, 'y': cover.y,
        'zoom': cover.zoom, 'version': cover.version,
        'image_url': f'/api/v1/orders/{order_id}/header-photo/image?v={cover.version}' if cover.kind == 'photo' else None,
        'updated_at': cover.updated_at.isoformat(), 'updated_by': cover.updated_by,
    }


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
    if not available():
        raise CoverError('SCHEMA_REQUIRED', 'El guardado de fotos de cabecera requiere la actualización 20261003_0085.', 503)
    if not isinstance(body, dict):
        raise CoverError('INVALID_COVER', 'Envía los datos de la foto y el encuadre.')
    kind = body.get('kind')
    if kind not in ('photo', 'illustration', 'none'):
        raise CoverError('INVALID_COVER', 'Elige una foto, la visual conceptual o una cabecera sin foto.')
    x, y = _integer(body, 'x', 0, 100), _integer(body, 'y', 0, 100)
    zoom = _integer(body, 'zoom', 100, 160)
    version = _integer(body, 'expected_version', 0, 2**31 - 1)
    image = _image(body['image_data']) if kind == 'photo' and 'image_data' in body else None
    order = lock_work_order_by_id(order_id)
    if order is None:
        raise CoverError('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
    cover = db.session.get(OTHeaderPhoto, order_id)
    if version != (cover.version if cover else 0):
        raise CoverError('COVER_VERSION_CONFLICT', 'Otro administrador cambió esta foto. Cierra el editor y actualiza la página para revisarla antes de guardar.', 409)
    if kind == 'photo' and not image and (not cover or cover.kind != 'photo'):
        raise CoverError('INVALID_IMAGE', 'Elige una imagen antes de guardar la foto.')
    if not cover:
        cover = OTHeaderPhoto(ot_id=order_id)
        db.session.add(cover)
    if image:
        raw_name = body.get('name', '')
        if not isinstance(raw_name, str):
            raise CoverError('INVALID_COVER', 'El nombre del archivo no es válido.')
        cover.name = re.sub(r'[\x00-\x1f\x7f]', '', raw_name.replace('\\', '/').split('/')[-1])[:240] or 'Foto de cabecera'
        cover.content, cover.mime_type = image
        cover.size = len(cover.content)
    elif kind != 'photo':
        cover.name = 'Visual conceptual de fabricación' if kind == 'illustration' else ''
        cover.content = cover.mime_type = cover.size = None
    cover.kind, cover.x, cover.y, cover.zoom = kind, x, y, zoom
    cover.version = version + 1
    cover.updated_by_id, cover.updated_by = actor.id, actor.nombre
    cover.updated_at = datetime.now(timezone.utc)
    action = {'photo': 'Actualizó la foto y el encuadre de cabecera.', 'illustration': 'Seleccionó la visual conceptual de cabecera.', 'none': 'Quitó la foto de cabecera.'}[kind]
    db.session.add(BitacoraOT(ot_id=order_id, usuario_id=actor.id, usuario_nombre=actor.nombre, mensaje=action, tipo='audit'))
    db.session.flush()
    return cover_payload(order_id)
