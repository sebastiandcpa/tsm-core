"""Plant evidence: upload actual bytes, identify workers, review exceptions."""
import io
import json
from flask import current_app, jsonify, request, send_file
from flask_login import current_user
from sqlalchemy.exc import IntegrityError

from db_config import db
from models.photo_inbox import PhotoInbox
from services.photo_inbox import (
    MAX_BYTES, edit_photo, prepare_upload, reconcile_photo, require_schema, store_upload,
)
from services.photo_inbox_storage import get_storage
from services.production_labor_service import ProductionLaborError, work_date_input
from utils.plant_time import PLANT_UTC_OFFSET
from datetime import datetime, time, timedelta, date
from sqlalchemy import func
from services.photo_batches import batch_action, require_batches

PHOTO_PAGE_SIZE = 8


def folder_day_expression():
    # Existing entries retain their captured plant day; unknown capture uses
    # creation solely for browsing, never as matching evidence.
    if db.engine.dialect.name == 'sqlite':
        fallback = func.date(func.coalesce(PhotoInbox.captura, PhotoInbox.fecha_creacion), '-5 hours')
    else:
        from sqlalchemy import cast, Date
        fallback = cast(func.coalesce(PhotoInbox.captura, PhotoInbox.fecha_creacion) + PLANT_UTC_OFFSET, Date)
    return func.coalesce(PhotoInbox.dia_carpeta, fallback)


def register_photo_inbox_routes(bp, api_error, permission_required):
    @bp.get('/production/photo-inbox/<int:photo_id>/capture-details')
    @permission_required('production.labor.manage')
    @permission_required('photos.view')
    def inbox_capture_details(photo_id):
        """Read the unchanged original; only a later versioned edit saves it."""
        import hashlib
        from services.photo_inbox import inspect_image
        from services.photo_inbox_storage import InboxStorageError
        from services.photo_dates import to_utc_iso
        try:
            require_schema()
            photo = db.session.get(PhotoInbox, photo_id)
            if photo is None:
                return api_error('PHOTO_NOT_FOUND', 'La fotografía no existe.', 404)
            if not photo.almacenada or not photo.drive_file_id:
                raise ProductionLaborError('El original todavía no está disponible.')
            content = get_storage().read_original(photo.drive_file_id)
            if hashlib.sha256(content).hexdigest() != photo.sha256:
                raise ProductionLaborError('El original cambió. Revisa el archivo antes de corregir la hora.')
            # A blank name prevents falling back to the same bulk-rename clock.
            _mime, capture, origin = inspect_image('', content)
            return jsonify({'data': {'foto_id': photo.id, 'version': photo.version,
                'captura': to_utc_iso(capture), 'origen_captura': origin}})
        except ProductionLaborError as error:
            return api_error(error.code, str(error), 409)
        except InboxStorageError:
            return api_error('PHOTO_ORIGINAL_UNAVAILABLE', 'No se pudo leer el original. Reintenta.', 503)
        except Exception as error:
            current_app.logger.warning('photo_capture_read_failed id=%s error_type=%s', photo_id, type(error).__name__)
            return api_error('PHOTO_ORIGINAL_UNAVAILABLE', 'No se pudo leer el original. Reintenta.', 503)

    @bp.get('/production/photo-inbox/drive')
    @permission_required('production.labor.view')
    @permission_required('photos.view')
    def inbox_drive():
        from services.photo_drive_sync import drive_status
        try:
            month = request.args.get('mes', '')
            date.fromisoformat(month + '-01')
            return jsonify({'data': drive_status(month)})
        except ValueError:
            return api_error('INVALID_MONTH', 'Selecciona un mes válido.', 409)

    @bp.post('/production/photo-inbox/drive/sync')
    @permission_required('production.labor.manage')
    @permission_required('photos.view')
    def inbox_drive_sync():
        from services.photo_drive_sync import sync_day
        try:
            values = request.get_json(silent=True)
            if not isinstance(values, dict):
                raise ProductionLaborError('Selecciona la fecha de la carpeta.')
            day = work_date_input(values.get('fecha'), 'fecha')
            return jsonify({'data': sync_day(day, current_user.id)})
        except ProductionLaborError as error:
            db.session.rollback()
            return api_error(error.code, str(error), 409)
        except Exception as error:
            db.session.rollback()
            current_app.logger.warning('photo_drive_sync_failed error_type=%s', type(error).__name__)
            return api_error('DRIVE_UNAVAILABLE', 'No se pudo sincronizar la carpeta del día. Reintenta.', 503)

    @bp.post('/production/photo-inbox/drive/day')
    @permission_required('production.labor.manage')
    @permission_required('photos.view')
    def inbox_drive_day():
        from services.photo_drive_sync import require_drive_sources
        try:
            require_drive_sources()
            values = request.get_json(silent=True)
            if not isinstance(values, dict):
                raise ProductionLaborError('Selecciona la fecha de la carpeta.')
            day = work_date_input(values.get('fecha'), 'fecha')
            folder = get_storage().ensure_day(day)
            db.session.commit()
            return jsonify({'data': dict(folder, url=f"https://drive.google.com/drive/folders/{folder['id']}")})
        except ProductionLaborError as error:
            db.session.rollback()
            return api_error(error.code, str(error), 409)
        except Exception as error:
            db.session.rollback()
            current_app.logger.warning('photo_drive_day_failed error_type=%s', type(error).__name__)
            return api_error('DRIVE_UNAVAILABLE', 'No se pudo crear la carpeta. Actualiza la bandeja antes de reintentar.', 503)

    @bp.get('/production/photo-inbox')
    @permission_required('production.labor.view')
    @permission_required('photos.view')
    def inbox_list():
        try:
            require_schema()
            day = work_date_input(request.args.get('fecha'), 'fecha')
            try:
                offset = int(request.args.get('offset', 0))
            except ValueError:
                raise ProductionLaborError('La página de fotografías no es válida.')
            if not 0 <= offset <= 100000:
                raise ProductionLaborError('La página de fotografías no es válida.')
            query = PhotoInbox.query.filter(folder_day_expression() == day.isoformat())
            photos = query.order_by(PhotoInbox.fecha_creacion.desc(), PhotoInbox.id.desc()).offset(offset).limit(PHOTO_PAGE_SIZE + 1).all()
            return jsonify({'data': {'fotos': [photo.to_dict() for photo in photos[:PHOTO_PAGE_SIZE]], 'hay_mas': len(photos) > PHOTO_PAGE_SIZE,
                'total': query.count(), 'next_offset': offset + PHOTO_PAGE_SIZE if len(photos) > PHOTO_PAGE_SIZE else None}})
        except ProductionLaborError as error:
            db.session.rollback()
            return api_error(error.code, str(error), 409)

    @bp.post('/production/photo-inbox')
    @permission_required('production.labor.manage')
    @permission_required('photos.view')
    def inbox_upload():
        try:
            require_schema()
            file = request.files.get('file')
            if file is None:
                raise ProductionLaborError('Selecciona una fotografía para subir.')
            try:
                people = json.loads(request.form.get('personal_ids', 'null'))
            except (ValueError, TypeError) as error:
                raise ProductionLaborError('La identificación de trabajadores no es válida.') from error
            values = {'personal_ids': people, 'captura': request.form.get('captura') or None,
                      'idempotency_key': request.form.get('idempotency_key')}
            if request.form.get('dia_carpeta'):
                require_batches()
                values['dia_carpeta'] = request.form['dia_carpeta']
            content = file.stream.read(MAX_BYTES + 1)
            photo = prepare_upload(file.filename, content, values, actor_id=current_user.id)
            photo_id = photo.id
            db.session.commit()
            store_upload(photo_id, content)
            photo = reconcile_photo(photo_id, actor_id=current_user.id)
            return jsonify({'data': photo.to_dict()}), 201 if photo.almacenada else 202
        except ProductionLaborError as error:
            db.session.rollback()
            return api_error(error.code, str(error), 409)
        except IntegrityError:
            db.session.rollback()
            return api_error('PHOTO_CONFLICT', 'Otra carga coincidió con esta foto. Reintenta con el mismo archivo.', 409)

    @bp.patch('/production/photo-inbox/<int:photo_id>')
    @permission_required('production.labor.manage')
    @permission_required('photos.view')
    def inbox_edit(photo_id):
        try:
            values = request.get_json(silent=True)
            if not isinstance(values, dict):
                raise ProductionLaborError('Completa los datos de la fotografía.')
            photo = edit_photo(photo_id, values, actor_id=current_user.id)
            db.session.commit()
            photo = reconcile_photo(photo_id, actor_id=current_user.id)
            return jsonify({'data': photo.to_dict()})
        except ProductionLaborError as error:
            db.session.rollback()
            return api_error(error.code, str(error), 409)
        except IntegrityError:
            db.session.rollback()
            return api_error('PHOTO_CONFLICT', 'La fotografía cambió mientras guardabas. Recarga la bandeja.', 409)

    @bp.get('/production/photo-inbox/calendar')
    @permission_required('production.labor.view')
    @permission_required('photos.view')
    def inbox_calendar():
        try:
            require_batches()
            raw = request.args.get('mes', '')
            start = date.fromisoformat(raw + '-01')
            end = date(start.year + (start.month == 12), start.month % 12 + 1, 1)
            day = folder_day_expression()
            rows = db.session.query(day.label('day'), PhotoInbox.estado, func.count(PhotoInbox.id)).filter(
                day >= start.isoformat(), day < end.isoformat()).group_by(day, PhotoInbox.estado).all()
            days = {}
            for value, state, count in rows:
                key = str(value)
                entry = days.setdefault(key, {'fecha': key, 'total': 0, 'listas': 0, 'publicadas': 0})
                entry['total'] += count
                entry['listas'] += count if state == 'LISTA' else 0
                entry['publicadas'] += count if state == 'PUBLICADA' else 0
            return jsonify({'data': {'dias': [days[key] for key in sorted(days)]}})
        except (ValueError, TypeError):
            return api_error('INVALID_MONTH', 'Selecciona un mes válido.', 409)
        except ProductionLaborError as error:
            return api_error(error.code, str(error), 409)

    def run_batch(action):
        try:
            values = request.get_json(silent=True)
            if not isinstance(values, dict):
                raise ProductionLaborError('Completa la selección de fotografías.')
            photos = batch_action(values, action, current_user.id)
            return jsonify({'data': {'fotos': [photo.to_dict() for photo in photos]}})
        except ProductionLaborError as error:
            db.session.rollback()
            return api_error(error.code, str(error), 409)
        except IntegrityError:
            db.session.rollback()
            return api_error('PHOTO_CONFLICT', 'La selección cambió. Actualiza antes de reintentar.', 409)

    @bp.post('/production/photo-inbox/identify')
    @permission_required('production.labor.manage')
    @permission_required('photos.view')
    def inbox_identify():
        return run_batch('identify')

    @bp.post('/production/photo-inbox/send')
    @permission_required('production.labor.manage')
    @permission_required('photos.view')
    def inbox_send():
        return run_batch('send')

    @bp.post('/production/photo-inbox/<int:photo_id>/retry')
    @permission_required('production.labor.manage')
    @permission_required('photos.view')
    def inbox_retry(photo_id):
        try:
            require_schema()
            photo = db.session.get(PhotoInbox, photo_id)
            if photo is None:
                return api_error('NOT_FOUND', 'La fotografía no existe.', 404)
            photo = reconcile_photo(photo_id, actor_id=current_user.id)
            return jsonify({'data': photo.to_dict()})
        except ProductionLaborError as error:
            db.session.rollback()
            return api_error(error.code, str(error), 409)

    @bp.get('/production/photo-inbox/<int:photo_id>/thumbnail')
    @permission_required('production.labor.view')
    @permission_required('photos.view')
    def inbox_thumbnail(photo_id):
        try:
            require_schema()
            photo = db.session.get(PhotoInbox, photo_id)
            if photo is None or not photo.almacenada:
                return api_error('NOT_FOUND', 'La imagen todavía no está disponible.', 404)
            from services.drive_media import normalize_size
            content, mime = get_storage().thumbnail(photo, normalize_size(request.args.get('size')))
            response = send_file(io.BytesIO(content), mimetype=mime)
            response.headers['Cache-Control'] = 'private, max-age=3600'
            return response
        except ProductionLaborError as error:
            return api_error(error.code, str(error), 409)
        except Exception as error:
            current_app.logger.warning('photo_inbox_thumbnail_failed id=%s error_type=%s', photo_id, type(error).__name__)
            return api_error('PHOTO_UNAVAILABLE', 'No se pudo cargar la miniatura.', 503)

    @bp.get('/production/photo-inbox/queue')
    @permission_required('production.labor.view')
    @permission_required('photos.view')
    def inbox_queue_status():
        """Si hay consumidor, cuánto espera en la cola y qué fotos fallan."""
        from services.photo_queue import queue_status

        return jsonify({'data': queue_status()})
