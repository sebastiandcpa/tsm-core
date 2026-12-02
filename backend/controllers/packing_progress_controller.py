"""Avance uses the same production permissions and printable document boundary."""
import io
from flask import jsonify, request, send_file, render_template, current_app
from flask_login import current_user
from sqlalchemy.exc import IntegrityError, OperationalError
from db_config import db
from extensions import limiter
from models.packing_progress import PackingSourceFile
from models.produccion import utc_now
from services import order_progress_access as order_access
from services import packing_progress_service as progress
from services import packing_progress_sharing as sharing
from services import production_day
from services import progress_participation as participation
from utils.production_lifecycle_guard import production_write_guard

ORDER_GUEST_COOKIE_PATH = '/api/v1/shared/order-progress'
ORDER_INVITATION_HEADER = 'X-OT-Invitation'


def register_packing_progress_routes(bp, api_error, permission_required):
    def failure(error):
        db.session.rollback()
        return api_error('PACKING_PROGRESS_INVALID', str(error), error.status)

    def bearer_token():
        authorization = request.authorization
        return authorization.token or '' if authorization and authorization.type == 'bearer' else ''

    def order_guest():
        invitation = request.headers.get(ORDER_INVITATION_HEADER, '')
        return order_access.authorize(invitation, request.cookies.get(order_access.cookie_name(invitation)))

    @bp.get('/production/orders/<int:order_id>/jornada')
    @permission_required('production.order.view')
    def read_production_day(order_id):
        try:
            response = jsonify(data=production_day.read(order_id, request.args.get('date')))
            response.headers['Cache-Control'] = 'no-store'
            return response
        except progress.ProgressError as error:
            return failure(error)

    @bp.post('/production/orders/<int:order_id>/jornada')
    @permission_required('production.progress.record')
    @production_write_guard('order', 'order_id')
    def change_production_day(order_id):
        try:
            result = production_day.change(order_id, request.get_json(silent=True), current_user)
            db.session.commit()
            return jsonify(data=result)
        except progress.ProgressError as error:
            return failure(error)
        except (IntegrityError, OperationalError):
            return failure(progress.ProgressError('Guardado simultáneo. Recarga la jornada y vuelve a intentar.', 409))

    @bp.get('/production/orders/<int:order_id>/packing-lists/<int:pl_id>/participaciones')
    @permission_required('production.order.view')
    def read_participation(order_id, pl_id):
        try:
            response = jsonify(data=participation.read(order_id, pl_id, request.args.get('date')))
            response.headers['Cache-Control'] = 'no-store'
            return response
        except progress.ProgressError as error:
            return failure(error)

    @bp.put('/production/orders/<int:order_id>/packing-lists/<int:pl_id>/participaciones')
    @permission_required('production.personnel.assign')
    @production_write_guard('order', 'order_id')
    def save_participation(order_id, pl_id):
        try:
            result = participation.replace(order_id, pl_id, request.get_json(silent=True), current_user)
            db.session.commit()
            return jsonify(data=result)
        except progress.ProgressError as error:
            return failure(error)
        except (IntegrityError, OperationalError):
            return failure(progress.ProgressError('Otra persona guardó el personal de este código. Recarga y vuelve a intentar.', 409))

    @bp.get('/production/orders/<int:order_id>/packing-lists/<int:pl_id>/avance')
    @permission_required('production.order.view')
    def get_packing_progress(order_id, pl_id):
        try:
            return jsonify(data=progress.read(order_id, pl_id, request.args.get('as_of')))
        except progress.ProgressError as error:
            return failure(error)

    @bp.post('/production/orders/<int:order_id>/packing-lists/<int:pl_id>/avance')
    @permission_required('production.edit')
    @production_write_guard('order', 'order_id')
    def save_packing_progress(order_id, pl_id):
        payload = request.get_json(silent=True)
        # Revisar el alcance de un lote (eliminar códigos, aceptar una revisión) es del administrador.
        if isinstance(payload, dict) and payload.get('action') == 'reconcile' and not current_user.has_permission('production.lot.correct'):
            return api_error('PERMISSION_DENIED', 'Sólo el administrador corrige los códigos de un lote.', 403)
        try:
            progress.execute(order_id, pl_id, payload, current_user)
            db.session.commit()
            return jsonify(data=progress.read(order_id, pl_id))
        except progress.ProgressError as error:
            return failure(error)
        except (IntegrityError, OperationalError):
            db.session.rollback()
            return api_error('PACKING_PROGRESS_CONFLICT', 'Guardado simultáneo detectado. Recarga y revisa antes de reintentar.', 409)

    @bp.post('/production/orders/<int:order_id>/packing-lists/<int:pl_id>/codes/<int:component_id>/quantity')
    @permission_required('production.lot.correct')
    @production_write_guard('order', 'order_id')
    def change_lot_code_quantity(order_id, pl_id, component_id):
        from services.lot_correction_service import change_code_quantity
        try:
            result = change_code_quantity(order_id, pl_id, component_id, request.get_json(silent=True), current_user)
            db.session.commit()
            return jsonify(data={**result, 'progress': progress.read(order_id, pl_id)})
        except progress.ProgressError as error:
            return failure(error)
        except (IntegrityError, OperationalError):
            db.session.rollback()
            return api_error('PACKING_PROGRESS_CONFLICT', 'Guardado simultáneo detectado. Recarga y revisa antes de reintentar.', 409)

    @bp.route('/production/orders/<int:order_id>/packing-lists/<int:pl_id>/avance/sharing', methods=['GET', 'POST'])
    @permission_required('production.edit')
    def packing_progress_sharing(order_id, pl_id):
        try:
            if request.method == 'GET':
                return jsonify(data=sharing.settings(order_id, pl_id))
            token = sharing.manage(order_id, pl_id, request.get_json(silent=True), current_user)
            db.session.commit()
            return jsonify(data=sharing.settings(order_id, pl_id), token=token)
        except progress.ProgressError as error:
            return failure(error)
        except (IntegrityError, OperationalError):
            return failure(progress.ProgressError('Hubo otro cambio. Actualiza la página y vuelve a intentarlo.', 409))

    @bp.route('/shared/packing-progress', methods=['GET', 'POST'])
    @limiter.limit('180 per minute')
    def shared_packing_progress():
        token = bearer_token()
        try:
            if request.method == 'POST':
                sharing.record(token, request.get_json(silent=True))
                db.session.commit()
            link, order, packing = sharing.authorize(token)
            return jsonify(data=sharing.shared_control('plant', order, packing, label=link.label))
        except progress.ProgressError as error:
            return failure(error)
        except (IntegrityError, OperationalError):
            return failure(progress.ProgressError('Hubo otro cambio. Actualiza la página y vuelve a intentarlo.', 409))

    @bp.route('/production/orders/<int:order_id>/avance/acceso', methods=['GET', 'POST'])
    @permission_required('ot.view')
    def manage_order_progress_access(order_id):
        if not current_user.has_role('administrador_sistema'):
            return api_error('PERMISSION_DENIED', 'Solo un administrador puede compartir el enlace de la OT.', 403)
        try:
            if request.method == 'POST':
                order_access.manage(order_id, request.get_json(silent=True), current_user)
                db.session.commit()
            return jsonify(data=order_access.settings(order_id))
        except progress.ProgressError as error:
            return failure(error)
        except IntegrityError:
            return failure(progress.ProgressError('Hubo otro cambio. Actualiza y vuelve a intentarlo.', 409))

    @bp.get('/production/orders/<int:order_id>/avance/acceso/ingresos')
    @permission_required('audit.view')
    def order_progress_audit(order_id):
        try:
            return jsonify(data=order_access.audit(order_id))
        except progress.ProgressError as error:
            return failure(error)

    @bp.post('/shared/order-progress/session')
    @limiter.limit('10 per minute')
    def open_order_progress_session():
        try:
            invitation = request.headers.get(ORDER_INVITATION_HEADER, '')
            token, lifetime = order_access.start(invitation, request.get_json(silent=True), request.remote_addr, request.user_agent.string)
            db.session.commit()
            response = jsonify(data={})
            response.set_cookie(order_access.cookie_name(invitation), token, max_age=lifetime, httponly=True,
                                secure=current_app.config['SESSION_COOKIE_SECURE'], samesite='Strict',
                                path=ORDER_GUEST_COOKIE_PATH)
            return response, 201
        except progress.ProgressError as error:
            return failure(error)

    @bp.get('/shared/order-progress')
    @limiter.limit('180 per minute')
    def shared_order_progress():
        try:
            visitor, order = order_guest()
            return jsonify(data=order_access.consult(visitor, order, request.args.get('packing_id'), request.args.get('as_of')))
        except progress.ProgressError as error:
            return failure(error)

    @bp.get('/shared/order-progress/detail')
    @limiter.limit('60 per minute')
    def shared_order_detail():
        try:
            _, order = order_guest()
            return jsonify(data=order_access.detail(order))
        except progress.ProgressError as error:
            return failure(error)

    def shared_photo(photo_id, view_name):
        """A published photograph of the invited OT, served by the same view the staff gallery uses."""
        import inspect
        from controllers import gestion_ot_controller as tracking_views
        from models.produccion import FotoSeguimiento

        try:
            _, order = order_guest()
        except progress.ProgressError as error:
            return failure(error)
        photo = db.session.get(FotoSeguimiento, photo_id)
        if photo is None or photo.ot_id != order.item:
            return api_error('PHOTO_NOT_FOUND', 'Fotografía no encontrada.', 404)
        return inspect.unwrap(getattr(tracking_views, view_name))(photo_id)

    @bp.get('/shared/order-progress/photos/<int:photo_id>/thumbnail')
    @limiter.limit('600 per minute')
    def shared_order_photo_thumbnail(photo_id):
        return shared_photo(photo_id, 'seguimiento_photo_thumbnail')

    @bp.get('/shared/order-progress/photos/<int:photo_id>/image')
    @limiter.limit('120 per minute')
    def shared_order_photo_image(photo_id):
        return shared_photo(photo_id, 'seguimiento_photo_image')

    def shared_document(document_id):
        from models.documento_seguimiento import DocumentoSeguimiento

        _, order = order_guest()
        document = db.session.get(DocumentoSeguimiento, document_id)
        # Sólo lo publicado en Reportes, Documentos y el documento de origen de esta OT.
        if document is None or document.ot_id != order.item or document.categoria not in ('reportes', 'otros', 'origen'):
            return None
        return document

    @bp.get('/shared/order-progress/documents/<int:document_id>/thumbnail')
    @limiter.limit('600 per minute')
    def shared_order_document_thumbnail(document_id):
        from controllers.documentos_seguimiento_controller import document_thumbnail_response
        try:
            document = shared_document(document_id)
        except progress.ProgressError as error:
            return failure(error)
        if document is None:
            return api_error('DOCUMENT_NOT_FOUND', 'Documento no encontrado.', 404)
        return document_thumbnail_response(document)

    @bp.get('/shared/order-progress/documents/<int:document_id>/content')
    @limiter.limit('120 per minute')
    def shared_order_document_content(document_id):
        from controllers.documentos_seguimiento_controller import document_content_response
        try:
            document = shared_document(document_id)
        except progress.ProgressError as error:
            return failure(error)
        if document is None:
            return api_error('DOCUMENT_NOT_FOUND', 'Documento no encontrado.', 404)
        return document_content_response(document)

    @bp.get('/shared/order-progress/documents/<int:document_id>/download')
    @limiter.limit('60 per minute')
    def shared_order_document_download(document_id):
        from controllers.documentos_seguimiento_controller import document_download_response
        try:
            document = shared_document(document_id)
        except progress.ProgressError as error:
            return failure(error)
        if document is None:
            return api_error('DOCUMENT_NOT_FOUND', 'Documento no encontrado.', 404)
        return document_download_response(document)

    @bp.get('/shared/order-progress/cover')
    @limiter.limit('60 per minute')
    def shared_order_cover():
        from models.ot_header_photo import OTHeaderPhoto
        from services import drive_media
        from services import ot_header_photo_service as covers

        try:
            _, order = order_guest()
            cover = db.session.get(OTHeaderPhoto, order.item) if covers.available() else None
            if not cover or cover.kind != 'photo':
                return api_error('PHOTO_NOT_FOUND', 'Esta OT no tiene foto de referencia.', 404)
            payload, mime_type = cover.content, cover.mime_type
            if covers.drive_available() and cover.drive_file_id:
                service, candidate = covers.drive_reference(order, cover.drive_file_id)
                payload, mime_type = drive_media.fetch_thumbnail(service, cover.drive_file_id, 512,
                    thumbnail_link=candidate.get('thumbnail_url'))
            if not payload or mime_type not in covers.MIME_FORMATS:
                return api_error('PHOTO_NOT_FOUND', 'La foto de referencia no está disponible.', 404)
            response = send_file(io.BytesIO(payload), mimetype=mime_type, conditional=False)
            response.headers['Cache-Control'] = 'no-store'
            response.headers['X-Content-Type-Options'] = 'nosniff'
            return response
        except progress.ProgressError as error:
            return failure(error)
        except covers.CoverError as error:
            return api_error(error.code, str(error), error.status)
        except (FileNotFoundError, drive_media.ThumbnailUnavailable):
            return api_error('PHOTO_NOT_FOUND', 'La foto de referencia no está disponible.', 404)

    @bp.post('/shared/order-progress/logout')
    def close_order_progress_session():
        try:
            visitor, _ = order_guest()
            visitor.ended_at = utc_now()
            db.session.commit()
            response = jsonify(data={})
            response.delete_cookie(order_access.cookie_name(request.headers.get(ORDER_INVITATION_HEADER, '')),
                                   path=ORDER_GUEST_COOKIE_PATH, httponly=True,
                                   secure=current_app.config['SESSION_COOKIE_SECURE'], samesite='Strict')
            return response
        except progress.ProgressError as error:
            return failure(error)

    @bp.get('/production/orders/<int:order_id>/packing-lists/<int:pl_id>/sources')
    @permission_required('production.order.view')
    def packing_sources(order_id, pl_id):
        try:
            progress.context(order_id, pl_id)
            files = PackingSourceFile.query.filter_by(pl_id=pl_id).order_by(PackingSourceFile.id.desc()).all()
            return jsonify(data=[dict(id=f.id, filename=f.filename, packing_version=f.packing_version,
                sha256=f.sha256, imported_rows=f.imported_rows, corrections=f.corrections, scope=f.scope,
                registered_at=f.registered_at.isoformat()) for f in files])
        except progress.ProgressError as error:
            return failure(error)

    @bp.get('/production/orders/<int:order_id>/packing-lists/<int:pl_id>/sources/<int:source_id>')
    @permission_required('production.order.view')
    def download_packing_source(order_id, pl_id, source_id):
        try:
            progress.context(order_id, pl_id)
            source = PackingSourceFile.query.filter_by(id=source_id, pl_id=pl_id).first()
            if not source:
                raise progress.ProgressError('El archivo no pertenece a este packing list.', 404)
            return send_file(io.BytesIO(source.content), as_attachment=True, download_name=source.filename,
                mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        except progress.ProgressError as error:
            return failure(error)

    @bp.get('/production/orders/<int:order_id>/packing-lists/<int:pl_id>/avance/informe.pdf')
    @permission_required('reports.generate')
    def packing_progress_report_pdf(order_id, pl_id):
        """Informe general de avance (TSM-PR-FOR-01) del lote, listo para descargar: no se edita nada."""
        from controllers.reporte_fotografico_controller import get_logo_base64
        from services.progress_report_pdf import build_progress_report_pdf, report_filename
        from utils.plant_time import plant_day
        try:
            as_of = request.args.get('as_of') or None
            data = progress.read(order_id, pl_id, as_of)
            if not data['initialized'] or not data['exists_at_date']:
                raise progress.ProgressError('Confirma la distribución del lote antes de generar el informe.', 409)
            order, _packing = progress.context(order_id, pl_id)
            report_date = as_of or plant_day().isoformat()
            pdf = build_progress_report_pdf(data, order_number=order.ot, client=data.get('client') or order.cliente,
                logo_base64=get_logo_base64(), report_date='/'.join(reversed(report_date.split('-'))))
            response = send_file(io.BytesIO(pdf), mimetype='application/pdf', as_attachment=True,
                                 download_name=report_filename(order.ot))
            response.headers['Cache-Control'] = 'no-store'
            return response
        except progress.ProgressError as error:
            return failure(error)

    @bp.post('/production/orders/<int:order_id>/packing-lists/<int:pl_id>/avance/document')
    @permission_required('reports.generate')
    def packing_progress_document(order_id, pl_id):
        from controllers.reporte_fotografico_controller import get_logo_base64
        from utils.plant_time import plant_day
        try:
            body = request.get_json(silent=True) or {}
            if not isinstance(body, dict) or type(body.get('manual', False)) is not bool:
                raise progress.ProgressError('Formato del informe inválido.')
            data = progress.read(order_id, pl_id, body.get('as_of'))
            if not data['initialized'] or not data['exists_at_date']:
                raise progress.ProgressError('Confirma la distribución antes de exportar el informe.', 409)
            logo = get_logo_base64()
            if logo and not logo.startswith('data:'):
                logo = f'data:image/png;base64,{logo}'
            # Formato TSM-PR-FOR-01: el mismo encabezado, colores y pie que los informes de control.
            from services.control_report_builder import _css as control_css
            order, _packing = progress.context(order_id, pl_id)
            report_date = body.get('as_of') or plant_day().isoformat()
            manual = body.get('manual', False)
            html = render_template('reports/packing_progress_control.html', data=data, manual=manual,
                title='Control para completar a mano' if manual else 'Informe de avance de producción',
                description=order.descripcion or '', logo=logo, css=control_css(),
                report_date_label='/'.join(reversed(report_date.split('-'))))
            return jsonify(data=dict(html_report=html, summary=data['summary']))
        except progress.ProgressError as error:
            return failure(error)
