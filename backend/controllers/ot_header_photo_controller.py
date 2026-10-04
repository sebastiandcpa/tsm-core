"""Authenticated cover metadata and bytes; administrator-only mutations."""

import io

from flask import current_app, jsonify, request, send_file
from flask_login import current_user

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.ot_header_photo import OTHeaderPhoto
from services import ot_header_photo_service as covers


def register_header_photo_routes(bp, api_error, permission_required):
    @bp.post('/orders/<int:order_id>/header-photo')
    @permission_required('ot.view')
    def save_order_header_photo(order_id):
        if not covers.can_edit(current_user):
            return api_error('PERMISSION_DENIED', 'Solo el administrador puede cambiar la foto de cabecera.', 403)
        try:
            result = covers.save_cover(order_id, current_user, request.get_json(silent=True))
            db.session.commit()
            return jsonify({'data': result})
        except covers.CoverError as exc:
            db.session.rollback()
            return api_error(exc.code, str(exc), exc.status)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('ot_header_photo_save_failed', extra={'ot_id': order_id})
            return api_error('COVER_SAVE_FAILED', 'No se pudo guardar la foto. Conserva el editor abierto y vuelve a intentar.', 500)

    @bp.get('/orders/<int:order_id>/header-photo/image')
    @permission_required('ot.view')
    def order_header_photo_image(order_id):
        if not current_user.has_permission('photos.view'):
            return api_error('PERMISSION_DENIED', 'No tienes permiso para ver las fotografías de esta OT.', 403)
        if not covers.available():
            return api_error('SCHEMA_REQUIRED', 'La foto de cabecera aún no está disponible.', 503)
        order = db.session.get(CatalogoOT, order_id)
        cover = db.session.get(OTHeaderPhoto, order_id) if order and not order.archivado else None
        if not cover or cover.kind != 'photo':
            return api_error('PHOTO_NOT_FOUND', 'Esta OT no tiene una foto de cabecera.', 404)
        response = send_file(io.BytesIO(cover.content), mimetype=cover.mime_type, etag=f'ot-cover-{order_id}-{cover.version}', max_age=0)
        response.headers['Cache-Control'] = 'private, no-cache'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.vary.add('Cookie')
        return response
