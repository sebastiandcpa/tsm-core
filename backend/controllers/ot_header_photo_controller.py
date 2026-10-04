"""Authenticated cover metadata and bytes; administrator-only mutations."""

import io

from flask import current_app, jsonify, request, send_file, url_for
from flask_login import current_user

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.ot_header_photo import OTHeaderPhoto
from services import ot_header_photo_service as covers


def register_header_photo_routes(bp, api_error, permission_required):
    def admin_order(order_id):
        if not covers.can_edit(current_user):
            raise covers.CoverError('PERMISSION_DENIED', 'Solo el administrador del sistema puede elegir esta referencia.', 403)
        order = db.session.get(CatalogoOT, order_id)
        if not order or order.archivado:
            raise covers.CoverError('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
        return order

    @bp.get('/orders/<int:order_id>/header-photo/drive-candidates')
    @permission_required('ot.view')
    def header_photo_drive_candidates(order_id):
        try:
            order = admin_order(order_id)
            _, listing = covers.drive_candidates(order)
            return jsonify({**listing, 'category': 'fotos', 'label': 'Foto de referencia',
                'presentation': 'gallery', 'expected_folders': ['FOTOGRAFIAS'],
                'files': [{**item, 'thumbnail_url': url_for(
                    'api_v1_bp.header_photo_drive_thumbnail', order_id=order_id, file_id=item['id'],
                ) if item.get('thumbnail_url') else None} for item in listing.get('files', [])
                    if item.get('mime_type') in covers.MIME_FORMATS]})
        except covers.CoverError as exc:
            return api_error(exc.code, str(exc), exc.status)

    def drive_image_response(order, file_id, etag, size):
        from services import drive_media
        try:
            service, candidate = covers.drive_reference(order, file_id)
            if request.if_none_match.contains(etag):
                response = current_app.response_class(status=304)
                response.set_etag(etag)
            else:
                payload, mime_type = drive_media.fetch_thumbnail(service, file_id, size, thumbnail_link=candidate.get('thumbnail_url'))
                response = send_file(io.BytesIO(payload), mimetype=mime_type, etag=etag, max_age=0)
            response.headers['Cache-Control'] = 'private, no-cache'
            response.headers['X-Content-Type-Options'] = 'nosniff'
            response.vary.add('Cookie')
            return response
        except covers.CoverError as exc:
            return api_error(exc.code, str(exc), exc.status)
        except FileNotFoundError:
            return api_error('PHOTO_NOT_FOUND', 'La fotografía ya no está disponible en Drive. El administrador puede elegir otra.', 404)
        except drive_media.ThumbnailUnavailable:
            return api_error('PHOTO_PREVIEW_UNAVAILABLE', 'Drive no pudo mostrar esta fotografía. Elige otra o vuelve a intentar.', 415)
        except Exception:
            current_app.logger.exception('ot_header_drive_preview_failed', extra={'ot_id': order.item})
            return api_error('DRIVE_UNAVAILABLE', 'No se pudo cargar la referencia de Drive. Vuelve a intentarlo.', 502)

    @bp.get('/orders/<int:order_id>/header-photo/drive/<file_id>/thumbnail')
    @permission_required('ot.view')
    def header_photo_drive_thumbnail(order_id, file_id):
        try:
            order = admin_order(order_id)
            return drive_image_response(order, file_id, f'ot-cover-candidate-{order_id}-{file_id}', 640)
        except covers.CoverError as exc:
            return api_error(exc.code, str(exc), exc.status)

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
        if covers.drive_available() and cover.drive_file_id:
            return drive_image_response(order, cover.drive_file_id, f'ot-cover-{order_id}-{cover.version}', 1024)
        response = send_file(io.BytesIO(cover.content), mimetype=cover.mime_type, etag=f'ot-cover-{order_id}-{cover.version}', max_age=0)
        response.headers['Cache-Control'] = 'private, no-cache'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.vary.add('Cookie')
        return response
