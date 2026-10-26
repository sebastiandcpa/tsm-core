"""General production documents, independent from single-OT reports."""
from datetime import datetime, timezone

from flask import current_app, jsonify, request
from flask_login import current_user

from db_config import db
from extensions import limiter
from services.general_production_report import (
    general_report_source, validate_general_report, build_general_report_html,
)


def register_general_report_routes(bp, api_error, permission_required):
    @bp.get('/production/general-reports/source')
    @permission_required('reports.generate')
    def general_production_source():
        try:
            raw_ids = request.args.getlist('order_id')
            if len(raw_ids) > 1000 or any(not x.isdigit() or int(x) <= 0 for x in raw_ids):
                raise ValueError('La selección de OTs no es válida.')
            ids = list(dict.fromkeys(int(x) for x in raw_ids)) if raw_ids else None
            return jsonify({'data': general_report_source(request.args.get('start'), request.args.get('end'), ids)})
        except ValueError as error:
            return api_error('INVALID_GENERAL_REPORT_FILTER', str(error), 400)

    @bp.post('/production/general-reports/preview')
    @permission_required('reports.generate')
    def preview_general_production_report():
        from controllers import reporte_fotografico_controller as photos
        data = request.get_json(silent=True)
        try:
            report = validate_general_report(data.get('report') if isinstance(data, dict) else None, preview=True)
            html = build_general_report_html(report, photos.get_logo_base64(), preview=True)
            return jsonify({'data': {'html_report': html}})
        except ValueError as error:
            return api_error('INVALID_GENERAL_REPORT', str(error), 400)

    @bp.post('/production/general-reports/generate')
    @permission_required('reports.generate')
    @limiter.limit('10 per minute', key_func=lambda: str(current_user.get_id()))
    def generate_general_production_report():
        from controllers import reporte_fotografico_controller as photos
        from controllers.api_v1_controller import _report_slots, REPORT_SLOT_WAIT_SECONDS
        from models.produccion import FotoSeguimiento
        data = request.get_json(silent=True)
        try:
            report = validate_general_report(data.get('report') if isinstance(data, dict) else None)
            selected = [p for p in report['photos'] if not p['hidden']]
            client_images = data.get('images', {})
            if not isinstance(client_images, dict) or set(client_images) - {p['id'] for p in selected}:
                raise ValueError('Las imágenes enviadas no corresponden al informe.')
            if len([p for p in selected if p['id'].startswith('local_')]) > photos.MAX_REPORT_LOCAL_IMAGES:
                raise ValueError(f'Se admiten hasta {photos.MAX_REPORT_LOCAL_IMAGES} fotos del equipo por informe.')
            for photo in selected:
                if photo['id'].startswith('local_'):
                    if photo['imageId'] or not client_images.get(photo['id']):
                        raise ValueError('Faltan los datos de una fotografía del equipo.')
                elif not photo['imageId'] or db.session.query(FotoSeguimiento.id).filter_by(
                        ot_id=photo['orderId'], drive_file_id=photo['imageId']).first() is None:
                    return api_error('IMAGE_NOT_OWNED', 'Una fotografía no pertenece a la OT indicada.', 409)
        except ValueError as error:
            return api_error('INVALID_GENERAL_REPORT', str(error), 400)
        if not _report_slots.acquire(timeout=REPORT_SLOT_WAIT_SECONDS):
            return api_error('REPORTS_BUSY', 'Hay otro informe en preparación. Inténtalo en un minuto.', 429)
        try:
            prepared, total, rendered, local_total = {}, 0, 0, 0
            service = None
            for photo in selected:
                value = client_images.get(photo['id'])
                if value:
                    payload, _ = photos._decode_client_image(value)
                    if photo['id'].startswith('local_'):
                        local_total += len(payload)
                else:
                    service = service or photos.get_drive_service()
                    if service is None:
                        return api_error('DRIVE_UNAVAILABLE', 'No se pudo recuperar una fotografía. Reintenta o desmárcala.', 502)
                    payload, _ = photos.report_source_image(service, photo['imageId'])
                total += len(payload)
                if total > photos.MAX_REPORT_SOURCE_TOTAL_BYTES or local_total > photos.MAX_REPORT_LOCAL_TOTAL_BYTES:
                    return api_error('TOTAL_SIZE_EXCEEDED', 'Las fotos superan el tamaño permitido. Reduce la selección.', 413)
                image = photos._open_validated_image(payload)
                try:
                    encoded, size = photos._prepare_report_image(image, already_cropped=True)
                finally:
                    image.close()
                rendered += size
                if rendered > photos.MAX_REPORT_RENDERED_TOTAL_BYTES:
                    return api_error('TOTAL_SIZE_EXCEEDED', 'Las fotos preparadas superan el tamaño permitido.', 413)
                prepared[photo['id']] = 'data:image/jpeg;base64,' + encoded
            html = build_general_report_html(report, photos.get_logo_base64(), images=prepared)
            current_app.logger.info('general_production_report_generated', extra={
                'user_id': current_user.get_id(), 'kind': report['kind'], 'activity_count': len(report['activities']),
                'image_count': len(selected), 'example': report['example'],
            })
            return jsonify({'data': {'html_report': html, 'image_count': len(selected),
                'generated_at': datetime.now(timezone.utc).isoformat(timespec='seconds')}})
        except ValueError as error:
            return api_error('INVALID_REPORT_IMAGE', str(error), 400)
        except Exception:
            current_app.logger.exception('general_report_image_failure')
            return api_error('REPORT_IMAGE_UNAVAILABLE', 'No se pudo preparar una fotografía. Reintenta o desmárcala.', 502)
        finally:
            _report_slots.release()
