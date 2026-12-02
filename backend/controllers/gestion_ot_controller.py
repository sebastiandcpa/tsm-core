
import io
import os
import re
import traceback
from datetime import date, timedelta, timezone
from functools import wraps
from pathlib import Path
from flask import Blueprint, current_app, jsonify, redirect, request, send_file, url_for
from flask_login import current_user, login_required
from googleapiclient.errors import HttpError
from sqlalchemy import func, or_, select
from sqlalchemy.orm import joinedload, selectinload
from sqlalchemy.orm.attributes import flag_modified
from sqlalchemy.exc import IntegrityError
from werkzeug.utils import secure_filename
from utils.auth import permission_required
from utils.production_lifecycle_guard import production_write_guard
from db_config import db
from models.catalogo_ot import CatalogoOT
from models.usuario import Usuario
from models.produccion import AsignacionPersonalProceso, AsignacionPersonalProcesoV5, AvanceElementoProceso, BitacoraOT, ComponenteOT, EventoProduccion, FotoSeguimiento, FotoSeguimientoCaptura, FotoSeguimientoOrigen, ImportacionPackingList, PackingList, PersonalProduccion, RutaProceso, RutaProduccion, SesionPersonalProceso
from services.production_metrics import PROCESS_DEFINITIONS, process_settings
from services.production_progress import (
    component_process_progress, component_production_progress,
    component_weight_kg, production_progress_summary_from_components,
)
from utils.production_schema import ensure_production_storage_schema
from utils.schema_capabilities import get_schema_capabilities
from utils.tracking_schema import TrackingSchemaError, ensure_tracking_storage_schema
from services import photo_dates
from services.warehouse_progress import warehouse_progress_summary, warehouse_work_order_state
from services import audit_trail
from services.work_order_service import (
    ALLOWED_OT_STATES, OT_CODE_PATTERN, WorkOrderConflict, WorkOrderNotFound,
    WorkOrderValidationError, apply_work_order_update, clean_text,
    create_work_order, lock_work_order_by_code,
    validate_work_order_payload,
)
from utils.clock import utc_now_naive
gestion_ot_bp = Blueprint('gestion_ot_bp', __name__, template_folder='../templates')
LIMA_TIMEZONE = timezone(timedelta(hours=(- 5)), name='America/Lima')
#: Fotografías publicables en el seguimiento de una OT. Sin límite: una OT
#: documenta lo que hizo falta documentar, y la galería ya agrupa por día,
#: que es lo que hace manejable un conjunto grande. `MAX_TRACKING_PHOTOS`
#: sigue existiendo como freno de operación: un valor mayor que cero vuelve
#: a imponer un tope.
MAX_TRACKING_PHOTOS = max(0, int(os.environ.get('MAX_TRACKING_PHOTOS', '0')))
MAX_TRACKING_PHOTO_UPLOAD_BYTES = max((512 * 1024), int(os.environ.get('MAX_TRACKING_PHOTO_UPLOAD_BYTES', str(((3 * 1024) * 1024)))))
DRIVE_IMAGE_ID_PATTERN = re.compile('^[A-Za-z0-9_-]{1,150}$')
ALLOWED_TRACKING_PHOTO_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp'}
TRACKING_PHOTO_MIME_TYPES = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp'}

def _validation_error(message, status=400):
    return (jsonify({'success': False, 'error': message}), status)

def _clean_text(value, field_name, *, required=False, max_length=255):
    return clean_text(value, field_name, required=required, max_length=max_length)

def _validate_ot_payload(data):
    """Legacy shape: the mode travels inside the body as ``modo``."""
    if not isinstance(data, dict):
        raise ValueError('El cuerpo JSON es obligatorio y debe ser un objeto.')
    return validate_work_order_payload(data, mode=data.get('modo'))

def _ot_write_permission_required(view):
    """Rechaza a quien no crea ni edita OT antes de leer el cuerpo o la OT.

    El permiso exacto depende de ``modo`` y se comprueba después de validar;
    este filtro evita que un usuario sin ninguno de los dos obtenga errores
    de validación o el estado de una OT existente.
    """
    @wraps(view)
    def guarded(*args, **kwargs):
        if not (
            current_user.has_permission('ot.create')
            or current_user.has_permission('ot.edit')
        ):
            return _validation_error('No tienes permiso para guardar esta OT.', 403)
        return view(*args, **kwargs)
    return guarded

@gestion_ot_bp.route('/catalogo-ot/guardar', methods=['POST'])
@login_required
@_ot_write_permission_required
@production_write_guard('order_code', 'ot')
def guardar_ot():
    """Legacy mutation endpoint; the domain rules live in work_order_service."""
    try:
        data = _validate_ot_payload(request.get_json(silent=True))
        modo = data['modo']
        required_permission = 'ot.create' if modo == 'create' else 'ot.edit'
        if not current_user.has_permission(required_permission):
            return _validation_error('No tienes permiso para guardar esta OT.', 403)
        if modo == 'create':
            saved_ot = create_work_order(data, actor=current_user)
            msg = 'OT creada exitosamente.'
        else:
            saved_ot = apply_work_order_update(
                lock_work_order_by_code(data['ot']), data, actor=current_user
            )
            msg = 'OT actualizada exitosamente.'
        db.session.commit()
        return jsonify({'success': True, 'message': msg, 'version': saved_ot.version})
    except WorkOrderNotFound:
        db.session.rollback()
        return (jsonify({'success': False, 'error': 'La OT especificada no existe.'}), 404)
    except WorkOrderConflict as exc:
        db.session.rollback()
        body = {'success': False, 'error': exc.message}
        if exc.current_version is not None:
            body['current_version'] = exc.current_version
        return (jsonify(body), 409)
    except ValueError as exc:
        db.session.rollback()
        return _validation_error(str(exc))
    except IntegrityError:
        db.session.rollback()
        return _validation_error('Ya existe una OT con ese código.', 409)
    except Exception:
        db.session.rollback()
        current_app.logger.exception('catalog_save_failed')
        return (jsonify({'success': False, 'error': 'Ocurrió un error interno al guardar la OT.'}), 500)

@gestion_ot_bp.route('/catalogo-ot/eliminar/<int:id>', methods=['POST'])
@login_required
@permission_required('ot.archive')
@production_write_guard('order', 'id')
def eliminar_ot(id):
    try:
        payload = (request.get_json(silent=True) or {})
        try:
            expected_version = int(payload.get('expected_version'))
        except (TypeError, ValueError):
            return _validation_error('Actualiza el catálogo antes de archivar esta OT.', 428)
        ot_eliminar = db.session.get(CatalogoOT, id, with_for_update=True)
        if (ot_eliminar and (not ot_eliminar.archivado)):
            if (int((ot_eliminar.version or 1)) != expected_version):
                db.session.rollback()
                return (jsonify({'success': False, 'error': 'Otra persona modificó esta OT. Actualiza la página antes de archivarla.', 'current_version': ot_eliminar.version}), 409)
            ot_eliminar.archivado = True
            ot_eliminar.fecha_archivado = utc_now_naive()
            ot_eliminar.archivado_por_id = current_user.id
            ot_eliminar.incrementar_version()
            db.session.commit()
            return jsonify({'success': True, 'archived': True})
        else:
            return (jsonify({'success': False, 'error': 'La OT que intentas eliminar no existe.'}), 404)
    except Exception:
        db.session.rollback()
        current_app.logger.exception('work_order_archive_failed', extra={'ot_id': id})
        return (jsonify({'success': False, 'error': 'Ocurrió un error interno al archivar la OT.'}), 500)



@gestion_ot_bp.put('/api/produccion/ot/<int:id>/fecha-termino')
@login_required
@permission_required('ot.edit')
@production_write_guard('order', 'id')
def actualizar_fecha_termino(id):
    try:
        data = (request.get_json(silent=True) or {})
        raw_value = str((data.get('fecha_termino') or '')).strip()
        ot = db.session.get(CatalogoOT, id, with_for_update=True)
        if ((ot is None) or ot.archivado):
            return (jsonify({'success': False, 'error': 'La OT no existe.'}), 404)
        try:
            expected_version = int(data.get('expected_version'))
        except (TypeError, ValueError):
            return _validation_error('Actualiza la pantalla antes de cambiar la fecha.', 428)
        if (int((ot.version or 1)) != expected_version):
            db.session.rollback()
            return (jsonify({'success': False, 'error': 'Otra persona modificó esta OT. Actualiza la pantalla.', 'current_version': ot.version}), 409)
        if (not raw_value):
            return (jsonify({'success': False, 'error': 'La fecha de término es obligatoria.'}), 400)
        try:
            new_date = date.fromisoformat(raw_value)
        except ValueError:
            return (jsonify({'success': False, 'error': 'La fecha debe tener formato AAAA-MM-DD.'}), 400)
        if (ot.fecha_iniciado and (new_date < ot.fecha_iniciado)):
            return (jsonify({'success': False, 'error': 'La fecha de término no puede ser anterior al inicio.'}), 400)
        motivo = str(data.get('motivo') or '').strip()
        previous_date = ot.fecha_termino
        if previous_date == new_date:
            # Guardar la misma fecha no es una reprogramación; registrarla
            # diluiría el conteo de las que sí lo son.
            return jsonify({'success': True, 'fecha_termino': new_date.isoformat(), 'fecha_termino_display': new_date.strftime('%d/%m/%Y'), 'version': ot.version})
        payload = {
            'ot': ot.ot, 'cliente': ot.cliente, 'descripcion': ot.descripcion,
            'estado': ot.estado,
            'fecha_iniciado': ot.fecha_iniciado,
            'fecha_termino': new_date, 'expected_version': expected_version,
            'motivo': clean_text(motivo, 'El motivo', max_length=2000),
        }
        apply_work_order_update(ot, payload, actor=current_user,
            date_reference=clean_text(data.get('documento'), 'El documento', max_length=255) or None)
        db.session.commit()
        return jsonify({'success': True, 'fecha_termino': (new_date.isoformat() if new_date else ''), 'fecha_termino_display': (new_date.strftime('%d/%m/%Y') if new_date else 'Sin fecha'), 'version': ot.version})
    except WorkOrderConflict as exc:
        db.session.rollback()
        return _validation_error(exc.message, 409)
    except ValueError as exc:
        db.session.rollback()
        return _validation_error(str(exc), 400)
    except Exception:
        db.session.rollback()
        current_app.logger.exception('work_order_end_date_update_failed', extra={'ot_id': id})
        return (jsonify({'success': False, 'error': 'No se pudo actualizar la fecha de término.'}), 500)



@gestion_ot_bp.route('/api/seguimiento/<int:id>')
@login_required
# Tracking consultation follows the OT Workspace rule: anyone who may
# consult an OT may read its tracking summary. Messages and photographs keep
# their own read permissions (see ``tracking_content_for_user``).
@permission_required('ot.view')
def seguimiento_data(id):
    work_order = db.session.get(CatalogoOT, id)
    if ((work_order is None) or work_order.archivado):
        return (jsonify({'success': False, 'error': 'La OT no existe.'}), 404)
    try:
        return jsonify(tracking_content_for_user(_build_tracking_summary(id), current_user))
    except Exception:
        traceback.print_exc()
        return (jsonify({'success': False, 'error': 'No se pudo actualizar el seguimiento.'}), 500)

def content_access(user):
    """Qué contenido publicado de la OT puede leer este usuario.

    ``ot.view`` abre la OT; los mensajes, las fotografías y los documentos
    tienen su propio permiso de lectura y no se heredan de él.
    """
    return {
        'messages': bool(user.has_permission('messages.view')),
        'photos': bool(user.has_permission('photos.view')),
        'documents': bool(user.has_permission('documents.view')),
    }


def tracking_content_for_user(tracking, user):
    """El resumen de seguimiento sin el contenido que el usuario no puede leer.

    Lo que falta llega como ``None`` —«sin permiso»—, nunca como una lista
    vacía, que diría «no hay». Los mensajes visibles llevan su marca de aviso
    importante y la lectura del propio usuario.
    """
    from services import notification_service

    access = content_access(user)
    tracking = dict(tracking)
    if access['messages']:
        tracking['manual_messages'] = notification_service.decorate_messages(
            list(tracking.get('manual_messages') or []), user,
        )
    else:
        tracking['manual_messages'] = None
    if not access['photos']:
        tracking['photos'] = None
    tracking['content_access'] = access
    return tracking


def _tracking_photo_model():
    """The mapper that may read fecha_captura, or the pre-0029 one.

    Both map fotos_seguimiento. Selecting the capture-aware view against a
    database that has not run 20260908_0029 would ask for a column that does
    not exist yet, so the capability decides which one is safe.
    """
    if getattr(get_schema_capabilities(), 'supports_labor_intervals', False):
        return FotoSeguimientoOrigen
    if getattr(get_schema_capabilities(), 'supports_tracking_photo_capture_date', False):
        return FotoSeguimientoCaptura
    return FotoSeguimiento


def _tracking_photo_dict(photo):
    """Real fotos_seguimiento metadata; nothing here is synthesized."""
    data = photo.to_dict()
    data['image_url'] = url_for('gestion_ot_bp.seguimiento_photo_image', photo_id=photo.id)
    # A gallery card shows a preview, so it must not pull the original bytes.
    # The full image is fetched only when the operator opens the photograph.
    data['thumbnail_url'] = url_for('gestion_ot_bp.seguimiento_photo_thumbnail', photo_id=photo.id)
    # Every instant leaves here with its offset. The column is naive UTC, and a
    # bare isoformat let the browser read 20:26 UTC as 20:26 local — the five
    # hours an operator saw between publishing at 3:26 p.m. and the card.
    data['updated_at'] = photo_dates.to_utc_iso(photo.fecha_actualizacion)
    captured = getattr(photo, 'fecha_captura', None)
    data['capture_date'] = photo_dates.to_utc_iso(captured)
    # The day the gallery files this photograph under, and what that day means.
    # A Timestamp-app name carries the exact moment of capture, so publishing an
    # August photograph in September must not move it to September; any other
    # name reports nothing, and the publication date is the honest answer.
    effective, source = photo_dates.effective_photo_date(
        photo.nombre, photo.fecha_actualizacion,
        captured if getattr(photo, 'origen_captura', None) in {'timestamp', 'exif_plant', 'exif_offset'} else None,
    )
    if getattr(photo, 'origen_captura', None) == 'manual' and captured is not None:
        effective, source = photo_dates.to_utc_iso(captured), photo_dates.SOURCE_CAPTURE
    data['effective_date'] = effective
    data['date_source'] = source
    uploader = (
        db.session.get(Usuario, photo.actualizado_por_id)
        if photo.actualizado_por_id else None
    )
    data['uploaded_by'] = uploader.nombre if uploader else None
    return data

def _read_tracking_photo_upload(file_storage):
    original_name = Path(str((file_storage.filename or ''))).name.strip()
    extension = Path(original_name).suffix.lower()
    if ((not original_name) or (extension not in ALLOWED_TRACKING_PHOTO_EXTENSIONS)):
        raise ValueError('Sube una fotografía JPG, PNG o WEBP.')
    safe_name = secure_filename(original_name)
    if (not safe_name):
        raise ValueError('El nombre de la fotografía no es válido.')
    content = file_storage.stream.read((MAX_TRACKING_PHOTO_UPLOAD_BYTES + 1))
    if (not content):
        raise ValueError('La fotografía está vacía.')
    if (len(content) > MAX_TRACKING_PHOTO_UPLOAD_BYTES):
        raise OverflowError(f'La fotografía supera el límite de {(MAX_TRACKING_PHOTO_UPLOAD_BYTES // (1024 * 1024))} MB.')
    return (safe_name, TRACKING_PHOTO_MIME_TYPES[extension], content)

@gestion_ot_bp.post('/api/seguimiento/<int:id>/fotos/subir')
@login_required
# Tracking mutation is an operational production action, never an
# administrative one: only production.edit may change tracking content.
@permission_required('production.edit')
def subir_foto_seguimiento(id):
    ot = db.session.get(CatalogoOT, id)
    if ((ot is None) or ot.archivado):
        return _validation_error('La OT no existe.', 404)
    file_storage = request.files.get('file')
    if (file_storage is None):
        return _validation_error('Selecciona una fotografía para subir.')
    try:
        (filename, mime_type, content) = _read_tracking_photo_upload(file_storage)
    except OverflowError as error:
        return _validation_error(str(error), 413)
    except ValueError as error:
        return _validation_error(str(error))
    from controllers.reporte_fotografico_controller import DRIVE_PHOTOS_FOLDER_NAME, ensure_ot_category_folder, get_drive_service, invalidate_drive_listing_cache, invalidate_photo_count_cache, upload_drive_file
    service = get_drive_service()
    if (service is None):
        return _validation_error('No fue posible conectar con Google Drive.', 503)
    try:
        folder = ensure_ot_category_folder(service, str(ot.ot).strip(), DRIVE_PHOTOS_FOLDER_NAME)
        uploaded = upload_drive_file(service, folder['category_folder_id'], filename, mime_type, content)
        invalidate_photo_count_cache(id)
        # La fotografia recien subida debe verse en el selector de inmediato,
        # no cuando expire el TTL de la vista memorizada de la OT.
        invalidate_drive_listing_cache(str(ot.ot).strip())
        try:
            db.session.add(BitacoraOT(ot_id=id, usuario_id=current_user.id, usuario_nombre=getattr(current_user, 'nombre', 'Administrador'), mensaje=f'Subió {filename} a FOTOGRAFIAS en Google Drive.', tipo='audit'))
            db.session.commit()
        except Exception:
            db.session.rollback()
            current_app.logger.exception('tracking_photo_upload_audit_failed', extra={'ot_id': id})
        return (jsonify({'success': True, 'photo': {'id': uploaded['id'], 'nombre': (uploaded.get('name') or filename)}}), 201)
    except HttpError as error:
        status = int((getattr(getattr(error, 'resp', None), 'status', 0) or 0))
        current_app.logger.warning('tracking_photo_drive_upload_rejected', extra={'ot_id': id, 'status': status})
        if (status in {401, 403}):
            return _validation_error('La cuenta de servicio necesita permiso de Editor en la carpeta de Drive.', 403)
        return _validation_error('Google Drive rechazó la fotografía.', 502)
    except ValueError as error:
        return _validation_error(str(error), 400)
    except Exception:
        current_app.logger.exception('tracking_photo_upload_failed', extra={'ot_id': id})
        return _validation_error('No fue posible subir la fotografía a Google Drive.', 502)

@gestion_ot_bp.get('/api/seguimiento/<int:id>/fotos/candidatos')
@login_required
# Tracking mutation is an operational production action, never an
# administrative one: only production.edit may change tracking content.
@permission_required('production.edit')
def listar_candidatos_fotos(id):
    """Photographs already stored in this OT's Drive folder.

    Selecting an existing file is the historical workflow: Drive keeps the
    bytes and the workspace only publishes a reference, so nothing is
    downloaded or duplicated here. The list is the same one the publish
    endpoint validates against, and it is scoped to this OT's folder alone.
    """
    from services.drive_picker import (
        MODE_PHOTOS,
        expected_folder_names,
        get_mode,
        list_ot_drive_candidates,
    )

    try:
        ensure_tracking_storage_schema()
        ot = db.session.get(CatalogoOT, id)
    except TrackingSchemaError:
        db.session.rollback()
        return _validation_error('No fue posible preparar el almacenamiento de fotografías. Vuelve a intentarlo en un momento.', 503)
    if ((ot is None) or ot.archivado):
        return _validation_error('La OT no existe.', 404)

    from controllers.reporte_fotografico_controller import get_drive_service
    service = get_drive_service()
    if (service is None):
        return _validation_error('No fue posible conectar con Google Drive.', 503)

    try:
        result = list_ot_drive_candidates(service, str(ot.ot).strip(), MODE_PHOTOS)
    except Exception:
        current_app.logger.exception('tracking_photo_candidates_failed', extra={'ot_id': id})
        return _validation_error('No fue posible consultar las fotografías de Drive.', 502)
    from services.drive_picker import remember_candidate_thumbnails, serve_thumbnails_from
    remember_candidate_thumbnails(str(ot.ot).strip(), MODE_PHOTOS, result)
    serve_thumbnails_from(result, lambda file_id: url_for(
        'gestion_ot_bp.miniatura_candidato_drive', id=id, modo=MODE_PHOTOS, file_id=file_id,
    ))

    published_ids = {photo.drive_file_id for photo in FotoSeguimiento.query.filter_by(ot_id=id).all()}
    mode = get_mode(MODE_PHOTOS)
    return jsonify({
        'success': True,
        'category': 'fotos',
        'label': mode.label,
        'presentation': mode.presentation,
        'expected_folders': list(expected_folder_names(MODE_PHOTOS)),
        # Sin tope no se envía el campo: el selector lo interpreta como
        # «sin límite» y no dibuja un contador contra un máximo que no existe.
        **({'max_photos': MAX_TRACKING_PHOTOS} if MAX_TRACKING_PHOTOS else {}),
        **result,
        'files': [
            {**candidate, 'published': (candidate['id'] in published_ids)}
            for candidate in result.get('files', [])
        ],
    })

@gestion_ot_bp.get('/api/seguimiento/<int:id>/drive/<modo>/<file_id>/miniatura')
@login_required
@permission_required('production.edit')
def miniatura_candidato_drive(id, modo, file_id):
    """Miniatura de un archivo de Drive que el selector ofrece para esta OT.

    La sirve TSM Core porque el navegador no puede pedirla a Google (política
    de seguridad de mismo origen, y el enlace exige sesión de Google). Sólo se
    entrega un archivo que el listado del selector ofreció para esta OT.
    """
    from controllers.reporte_fotografico_controller import REPORT_IMAGE_ID_PATTERN, drive_unavailable_message, get_drive_service
    from services import drive_media
    from services.drive_picker import MODES, candidate_thumbnail_link

    if ((modo not in MODES) or (not REPORT_IMAGE_ID_PATTERN.match(file_id))):
        return ('El archivo no pertenece a esta OT.', 404)
    ot = db.session.get(CatalogoOT, id)
    if ((ot is None) or ot.archivado):
        return ('La OT no existe.', 404)
    # El mismo tamaño que la galería del reporte: comparten la caché de miniaturas.
    size = 640
    etag = drive_media.thumbnail_etag(file_id, size)
    if request.if_none_match.contains_weak(etag.strip('W/"')):
        return ('', 304, {'Cache-Control': f'private, max-age={PHOTO_MEDIA_MAX_AGE}', 'ETag': etag})
    service = get_drive_service()
    if (service is None):
        return (drive_unavailable_message(), 503)
    try:
        link = candidate_thumbnail_link(service, str(ot.ot).strip(), modo, file_id)
    except Exception:
        current_app.logger.exception('drive_candidate_listing_failed', extra={'ot_id': id, 'mode': modo})
        return ('No fue posible consultar los archivos de Drive.', 502)
    if (not link):
        return ('El archivo no pertenece a esta OT.', 404)
    try:
        (payload, mime_type) = drive_media.fetch_thumbnail(service, file_id, size, thumbnail_link=link)
    except FileNotFoundError:
        return ('El archivo ya no está en Google Drive.', 404)
    except drive_media.ThumbnailUnavailable as error:
        current_app.logger.info('drive_candidate_thumbnail_unavailable file_id=%s reason=%s', file_id, error)
        return ('La miniatura no está disponible.', 415)
    except Exception:
        current_app.logger.exception('drive_candidate_thumbnail_failed', extra={'ot_id': id, 'file_id': file_id})
        return ('No fue posible cargar la miniatura.', 502)
    response = send_file(io.BytesIO(payload), mimetype=mime_type)
    return _photo_media_response(response, etag)

@gestion_ot_bp.put('/api/seguimiento/<int:id>/fotos')
@login_required
# Tracking mutation is an operational production action, never an
# administrative one: only production.edit may change tracking content.
@permission_required('production.edit')
def guardar_fotos_seguimiento(id):
    try:
        ensure_tracking_storage_schema()
        ot = db.session.get(CatalogoOT, id, with_for_update=True, populate_existing=True)
    except TrackingSchemaError:
        db.session.rollback()
        return _validation_error('No fue posible preparar el almacenamiento de fotografías. Vuelve a intentarlo en un momento.', 503)
    except Exception as error:
        db.session.rollback()
        current_app.logger.exception('tracking_photo_lookup_failed exception_type=%s', type(error).__name__, extra={'ot_id': id})
        return _validation_error('No fue posible consultar la OT antes de guardar las fotografías.', 500)
    if ((ot is None) or ot.archivado):
        return _validation_error('La OT no existe.', 404)
    payload = request.get_json(silent=True)
    if ((not isinstance(payload, dict)) or (not isinstance(payload.get('photos'), list))):
        return _validation_error('La selección de fotografías no es válida.')
    raw_photos = payload['photos']
    mode = payload.get('mode', 'replace')
    if not isinstance(mode, str) or mode not in {'append', 'remove', 'replace'}:
        return _validation_error('La operación de fotografías no es válida.')
    if (MAX_TRACKING_PHOTOS and (len(raw_photos) > MAX_TRACKING_PHOTOS)):
        return _validation_error(f'Solo puedes publicar hasta {MAX_TRACKING_PHOTOS} fotografías.', 413)
    selected_ids = []
    for item in raw_photos:
        if (not isinstance(item, dict)):
            return _validation_error('La selección de fotografías no es válida.')
        image_id = str((item.get('id') or '')).strip()
        if (not DRIVE_IMAGE_ID_PATTERN.fullmatch(image_id)):
            return _validation_error('Una fotografía tiene un identificador no válido.')
        if (image_id not in selected_ids):
            selected_ids.append(image_id)
    try:
        published = {
            photo.drive_file_id: photo
            for photo in _tracking_photo_model().query.filter_by(ot_id=id).order_by(FotoSeguimiento.orden, FotoSeguimiento.id).all()
        }
        if mode == 'replace' and 'expected_photo_ids' in payload:
            expected = payload['expected_photo_ids']
            if not isinstance(expected, list) or any(not isinstance(key, str) for key in expected):
                return _validation_error('La selección original de fotografías no es válida.')
            if set(expected) != set(published):
                return _validation_error('Otra persona cambió las fotografías de esta OT. Recarga antes de reemplazar la selección.', 409)
        if mode == 'append':
            selected_ids = list(dict.fromkeys([*published, *selected_ids]))
        elif mode == 'remove':
            selected_ids = [key for key in published if key not in selected_ids]
        if MAX_TRACKING_PHOTOS and len(selected_ids) > MAX_TRACKING_PHOTOS:
            return _validation_error(f'Solo puedes publicar hasta {MAX_TRACKING_PHOTOS} fotografías.', 413)
        if (not selected_ids):
            from services.photo_inbox import suspend_publications
            suspend_publications(list(published.values()), current_user.id)
            removed = FotoSeguimiento.query.filter_by(ot_id=id).delete(synchronize_session=False)
            db.session.add(BitacoraOT(
                ot_id=id, usuario_id=current_user.id,
                usuario_nombre=getattr(current_user, 'nombre', f'Usuario {current_user.id}'),
                mensaje=f'Retiró {removed} fotografía(s) de Seguimiento.',
                tipo='audit',
            ))
            db.session.commit()
            # The report's photo count now derives from fotos_seguimiento, so
            # withdrawing every photo must drop the cached count too.
            from controllers.reporte_fotografico_controller import invalidate_photo_count_cache
            invalidate_photo_count_cache(id)
            return jsonify({'success': True, 'photos': []})
        # Withdrawing or reordering sends back a subset of what this OT already
        # publishes. Those references were validated against Drive when they
        # were published, so re-scanning the folder would only make removing a
        # photograph as slow as adding one.
        incoming_ids = [image_id for image_id in selected_ids if image_id not in published]
        available_by_id = {}
        if incoming_ids:
            from controllers.reporte_fotografico_controller import get_drive_service, get_unique_images_for_ot
            drive_service = get_drive_service()
            if (drive_service is None):
                return _validation_error('No fue posible conectar con Google Drive.', 503)
            (folder_found, available_images) = get_unique_images_for_ot(drive_service, str(ot.ot).strip())
            available_by_id = {str(image.get('id')): image for image in available_images if image.get('id')}
            if (not folder_found):
                return _validation_error('No se encontró la carpeta de fotografías de esta OT.', 404)
            if any(((image_id not in available_by_id) for image_id in incoming_ids)):
                return _validation_error('Una de las fotografías ya no pertenece a la carpeta de esta OT.', 409)
        for image_id, existing in published.items():
            if image_id not in selected_ids:
                from services.photo_inbox import suspend_publications
                suspend_publications([existing], current_user.id)
                db.session.delete(existing)
        from services.drive_picker import capture_details
        photo_model = _tracking_photo_model()
        for (order, image_id) in enumerate(selected_ids):
            previous = published.get(image_id)
            if previous is not None:
                # Keep a durable ID for future interval/evidence links. Explicit
                # timestamp preservation avoids the column's onupdate default.
                previous.orden = order
                flag_modified(previous, 'fecha_actualizacion')
                continue
            image = available_by_id.get(image_id) or {}
            image_name = str(image.get('name') or f'Fotografía {(order + 1)}').strip()
            photo = photo_model(
                ot_id=id, drive_file_id=image_id, nombre=image_name[:255], orden=order,
                actualizado_por_id=current_user.id,
            )
            if photo_model in (FotoSeguimientoCaptura, FotoSeguimientoOrigen):
                # Read from the same Drive listing the selection was validated
                # against, so publishing never costs an extra request. An
                # already published photograph keeps the date it was captured
                # with; re-publishing must not silently erase it.
                photo.fecha_captura, source = capture_details(image)
                if photo_model is FotoSeguimientoOrigen:
                    photo.origen_captura = source
            db.session.add(photo)
        # The trace says what this request did (added / withdrawn) and how many
        # remain. It used to record only the resulting total as «Publicó N»,
        # which made a withdrawal read like a publication.
        db.session.add(BitacoraOT(
            ot_id=id, usuario_id=current_user.id,
            usuario_nombre=getattr(current_user, 'nombre', f'Usuario {current_user.id}'),
            mensaje=_photo_change_message(len(incoming_ids), len(set(published) - set(selected_ids)), len(selected_ids)),
            tipo='audit',
        ))
        if incoming_ids:
            # Reordenar o retirar no es publicar: sólo avisa lo que entró ahora.
            from services import notification_service
            notification_service.emit(
                'PHOTOS_PUBLISHED',
                categoria='order.photos',
                dedupe_key=f'photos:{id}:{_ids_digest(incoming_ids)}',
                entidad_tipo='fotos_seguimiento',
                entidad_id=id,
                ot_id=id,
                actor=current_user,
                datos={'count': len(incoming_ids)},
            )
        db.session.commit()
        from controllers.reporte_fotografico_controller import invalidate_photo_count_cache
        invalidate_photo_count_cache(id)
        saved_photos = photo_model.query.filter_by(ot_id=id).order_by(FotoSeguimiento.orden.asc(), FotoSeguimiento.id.asc()).all()
        return jsonify({'success': True, 'photos': [_tracking_photo_dict(photo) for photo in saved_photos]})
    except Exception as error:
        db.session.rollback()
        current_app.logger.exception('tracking_photos_save_failed exception_type=%s', type(error).__name__, extra={'ot_id': id})
        return (jsonify({'success': False, 'error': 'No fue posible guardar las fotografías de seguimiento.'}), 500)

def _ids_digest(ids):
    """Huella estable de un conjunto de ids de Drive para deduplicar avisos."""
    import hashlib
    return hashlib.sha1('|'.join(sorted(ids)).encode('utf-8')).hexdigest()


PHOTO_MEDIA_MAX_AGE = max(0, int(os.environ.get('TRACKING_PHOTO_MEDIA_MAX_AGE', str(24 * 3600))))


def _photo_media_response(response, etag):
    """Let the browser keep a photograph instead of asking Drive again.

    A Drive file id names immutable content here — replacing a photograph
    creates a new file with a new id — so the validator is stable and a second
    view costs a 304 with no body, or nothing at all while the entry is fresh.
    """
    response.headers['Cache-Control'] = f'private, max-age={PHOTO_MEDIA_MAX_AGE}'
    response.set_etag(etag.strip('W/"'), weak=True)
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response.make_conditional(request)


@gestion_ot_bp.get('/seguimiento/fotos/<int:photo_id>/miniatura')
@login_required
# Published photographs keep their own read permission on top of ``ot.view``.
@permission_required('ot.view')
@permission_required('photos.view')
def seguimiento_photo_thumbnail(photo_id):
    """A gallery-sized preview, rendered by Drive rather than downloaded whole.

    This is the endpoint every card uses. It costs one metadata call and one
    small response instead of a chunked download of the original photograph.
    """
    from services import drive_media

    photo = db.session.get(FotoSeguimiento, photo_id)
    if (photo is None):
        return ('Fotografía no encontrada.', 404)

    size = drive_media.normalize_size(request.args.get('s'))
    etag = drive_media.thumbnail_etag(photo.drive_file_id, size)
    if etag.strip('W/"') in {tag.strip('W/"') for tag in request.if_none_match}:
        return ('', 304, {'Cache-Control': f'private, max-age={PHOTO_MEDIA_MAX_AGE}', 'ETag': etag})

    from controllers.reporte_fotografico_controller import drive_unavailable_message, get_drive_service
    drive_service = get_drive_service()
    if (drive_service is None):
        # 503 is right either way, but the sentence says which of the two it is.
        return (drive_unavailable_message(), 503)
    try:
        (payload, mime_type) = drive_media.fetch_thumbnail(drive_service, photo.drive_file_id, size)
    except FileNotFoundError:
        return ('La fotografía ya no está en Google Drive.', 404)
    except drive_media.ThumbnailUnavailable as error:
        # Honest, and cheap: the caller shows its neutral placeholder rather
        # than falling back to downloading the original for a card.
        current_app.logger.info('tracking_photo_thumbnail_unavailable photo_id=%s reason=%s', photo_id, error)
        return ('La miniatura no está disponible.', 415)
    except Exception:
        current_app.logger.exception('tracking_photo_thumbnail_failed', extra={'photo_id': photo_id, 'ot_id': photo.ot_id})
        return ('No fue posible cargar la miniatura.', 502)

    response = send_file(io.BytesIO(payload), mimetype=mime_type, download_name=photo.nombre)
    return _photo_media_response(response, etag)


@gestion_ot_bp.get('/seguimiento/fotos/<int:photo_id>/imagen')
@login_required
# Published photographs keep their own read permission on top of ``ot.view``.
@permission_required('ot.view')
@permission_required('photos.view')
def seguimiento_photo_image(photo_id):
    """The original photograph, fetched only when somebody opens it."""
    from services import drive_media

    photo = db.session.get(FotoSeguimiento, photo_id)
    if (photo is None):
        return ('Fotografía no encontrada.', 404)

    etag = drive_media.image_etag(photo.drive_file_id)
    if etag.strip('W/"') in {tag.strip('W/"') for tag in request.if_none_match}:
        return ('', 304, {'Cache-Control': f'private, max-age={PHOTO_MEDIA_MAX_AGE}', 'ETag': etag})

    try:
        from controllers.reporte_fotografico_controller import (
            download_drive_image, drive_unavailable_message, get_drive_service,
        )
        drive_service = get_drive_service()
        if (drive_service is None):
            return (drive_unavailable_message(), 503)
        (image_bytes, mime_type) = download_drive_image(drive_service, photo.drive_file_id)
        response = send_file(io.BytesIO(image_bytes), mimetype=mime_type, download_name=photo.nombre)
        return _photo_media_response(response, etag)
    except ValueError:
        return ('La fotografía no está disponible.', 422)
    except Exception:
        current_app.logger.exception('tracking_photo_download_failed', extra={'photo_id': photo_id, 'ot_id': photo.ot_id})
        return ('No fue posible cargar la fotografía.', 502)
TRACKING_PROCESSES = PROCESS_DEFINITIONS

def _component_progress(component, weights=None, active_processes=None):
    work_order = component.packing_list.ot_rel
    return component_production_progress(component, work_order)

def _operator_assignments(raw_value):
    if (not raw_value):
        return []
    assignments = []
    for value in raw_value.split('|'):
        value = value.strip()
        if (not value):
            continue
        if (':' in value):
            (process_key, operator_name) = value.split(':', 1)
            process_key = process_key.strip()
            operator_name = operator_name.strip()
        else:
            (process_key, operator_name) = ('general', value)
        if operator_name:
            names = [name.strip() for name in re.split('[,;\\n]+', operator_name) if name.strip()]
            for name in names:
                assignments.append((process_key, name))
    return assignments

def _photo_change_message(added, removed, total):
    if added and removed:
        return f'Publicó {added} y retiró {removed} fotografía(s) de Seguimiento. Total publicado: {total}.'
    if added:
        return f'Publicó {added} fotografía(s) en Seguimiento. Total publicado: {total}.'
    if removed:
        return f'Retiró {removed} fotografía(s) de Seguimiento. Quedan {total}.'
    return f'Reordenó las fotografías de Seguimiento. Total publicado: {total}.'

def _tracking_audit_dict(event):
    data = event.to_dict()

    def replace_term(match):
        source = match.group(0)
        replacement = ('elementos' if source.casefold().endswith('s') else 'elemento')
        return (replacement.capitalize() if source[:1].isupper() else replacement)
    data['mensaje'] = re.sub('\\bcomponentes?\\b', replace_term, (data.get('mensaje') or ''), flags=re.IGNORECASE)
    return data

def _tracking_process_breakdown(components, active_processes, weights):
    """Build process state with the same kg contract used by the OT."""
    breakdown = []
    for (key, name, _field, _, accent_class) in TRACKING_PROCESSES:
        configured_active = bool(active_processes.get(key, False))
        weighted_progress = 0.0
        total_weight_kg = 0.0
        advanced_weight_kg = 0.0
        unweighted_components = 0
        advanced_units = 0.0
        total_units = 0
        completed_count = 0
        in_progress_count = 0
        pending_count = 0
        not_applicable_count = 0
        for component in components:
            quantity = max(int((component.cantidad or 0)), 0)
            process_progress = component_process_progress(component, key)
            if process_progress is None:
                not_applicable_count += 1
                continue
            ratio = process_progress / 100.0
            total_units += quantity
            advanced_units += (ratio * quantity)
            component_weight = component_weight_kg(component)
            if component_weight is None:
                unweighted_components += 1
            else:
                total_weight_kg += component_weight
                advanced_weight_kg += component_weight * ratio
                weighted_progress += component_weight * process_progress
            if (ratio >= 0.9995):
                completed_count += 1
            elif (ratio > 0):
                in_progress_count += 1
            else:
                pending_count += 1
        applicable_count = completed_count + in_progress_count + pending_count
        # A frozen/manual route is more authoritative than the legacy OT
        # switch. If at least one normalized row applies, the process is active
        # for this scope even when the compatibility flag says otherwise.
        is_active = configured_active or applicable_count > 0
        progress = (
            round(weighted_progress / total_weight_kg, 1)
            if total_weight_kg > 0 and is_active else 0.0
        )
        if (not is_active):
            status = 'No aplica'
        elif not applicable_count and not_applicable_count:
            status = 'No aplica'
        elif not applicable_count:
            status = 'Sin datos'
        elif total_weight_kg <= 0:
            status = 'Sin peso'
        elif (progress >= 99.95):
            status = 'Completado'
        elif (progress > 0):
            status = 'En proceso'
        else:
            status = 'Pendiente'
        rounded_advanced_units = round(advanced_units, 1)
        if rounded_advanced_units.is_integer():
            rounded_advanced_units = int(rounded_advanced_units)
        breakdown.append({'key': key, 'name': name, 'progress': progress, 'status': status, 'accent_class': accent_class, 'active': is_active, 'weight': weights.get(key, 0), 'advanced_units': rounded_advanced_units, 'total_units': total_units, 'total_weight_kg': round(total_weight_kg, 2), 'advanced_weight_kg': round(advanced_weight_kg, 2), 'unweighted_components': unweighted_components, 'completed_count': completed_count, 'in_progress_count': in_progress_count, 'pending_count': pending_count, 'applicable_count': applicable_count})
    return breakdown

def _personnel_positions_available():
    """True when revision 20260905_0027 (position catalog) is applied.

    The domain model legitimately declares the 0027 relationship and columns;
    this only reports whether the live database can serve them yet.
    """
    return bool(get_schema_capabilities().supports_v6_production_labor)


def _tracking_assignments(component_ids):
    """Load OT assignments with loader options the live schema can satisfy.

    ``PersonalProduccion.puesto_principal`` is a ``lazy='joined'`` relationship
    introduced by 20260905_0027, so the default eager load emits a LEFT JOIN on
    ``puestos_produccion`` and selects three columns that do not exist before
    that revision.  One eager join would otherwise fail the whole Workspace -
    lots, photos, plans and documents included - for a subsection that is only
    optional.  Below 0027 those attributes are simply not loaded; above it they
    are, so consultation gains the principal position without any model change.
    """
    query = (
        AsignacionPersonalProceso.query
        .join(
            AvanceElementoProceso,
            AsignacionPersonalProceso.avance_id == AvanceElementoProceso.id,
        )
        .filter(AvanceElementoProceso.componente_id.in_(component_ids))
    )
    personnel_load = joinedload(AsignacionPersonalProceso.personal)
    if _personnel_positions_available():
        return query.options(
            personnel_load.joinedload(PersonalProduccion.puesto_principal)
        ).all()
    # Each option is anchored on the personnel path: suppress the eager join
    # and leave the 0027 columns out of the SELECT entirely.
    return query.options(
        personnel_load.noload(PersonalProduccion.puesto_principal),
        personnel_load.defer(PersonalProduccion.puesto_principal_id),
        personnel_load.defer(PersonalProduccion.jornal_actual),
        personnel_load.defer(PersonalProduccion.horas_base_jornal),
    ).all()


def _personnel_execution_activity(assignments):
    """Actividad de ejecución de cada persona en la OT, tal como está registrada.

    No calcula nada nuevo ni reparte producción: lee las mismas tablas que ya
    alimentan el modal de fabricación —asignaciones V5, sesiones de trabajo y
    eventos de producción— y las resume por persona.

    Sobre la atribución de unidades: sólo se suman los eventos
    ``PRODUCTION_PROGRESS_RECORDED`` que llevan ``sesion_id``, es decir los que
    el propio registro vincula a una sesión y por tanto a una persona. Lo que
    se registró sin sesión NO se reparte entre los asignados: quedaría
    inventado. Por eso el resumen distingue las unidades atribuibles de las que
    no lo son.

    Devuelve ``{}`` mientras el esquema no tenga la ejecución V5: la
    subsección de personal es opcional y no puede tumbar el resto del espacio
    de trabajo, igual que ocurre con el catálogo de puestos.
    """
    if not assignments:
        return {}
    if not get_schema_capabilities().supports_v5_production_execution:
        return {}

    assignment_ids = [assignment.id for assignment in assignments]
    # Rol y estado viven en columnas añadidas a la tabla por la V5; el mapeo
    # que las expone es AsignacionPersonalProcesoV5.
    detail = {
        row.id: row
        for row in db.session.execute(
            select(
                AsignacionPersonalProcesoV5.id,
                AsignacionPersonalProcesoV5.rol_trabajo,
                AsignacionPersonalProcesoV5.estado,
            ).where(AsignacionPersonalProcesoV5.id.in_(assignment_ids))
        ).all()
    }
    sessions = db.session.execute(
        select(
            SesionPersonalProceso.id,
            SesionPersonalProceso.asignacion_id,
            SesionPersonalProceso.estado,
            SesionPersonalProceso.inicio,
            SesionPersonalProceso.fin,
        ).where(SesionPersonalProceso.asignacion_id.in_(assignment_ids))
        .order_by(SesionPersonalProceso.inicio.desc())
    ).all()
    session_ids = [row.id for row in sessions]
    units_by_session = {}
    if session_ids:
        units_by_session = {
            row.sesion_id: float(row.total or 0)
            for row in db.session.execute(
                select(
                    EventoProduccion.sesion_id,
                    func.sum(EventoProduccion.cantidad_delta).label('total'),
                ).where(
                    EventoProduccion.sesion_id.in_(session_ids),
                    EventoProduccion.tipo_evento == 'PRODUCTION_PROGRESS_RECORDED',
                ).group_by(EventoProduccion.sesion_id)
            ).all()
        }

    context = {}
    for assignment in assignments:
        progress = assignment.avance
        if progress is None or assignment.personal is None:
            continue
        context[assignment.id] = {
            'personnel_id': assignment.personal.id,
            'component_id': progress.componente_id,
            'process_key': progress.proceso.codigo if progress.proceso else None,
        }

    activity = {}

    def _entry(personnel_id):
        return activity.setdefault(personnel_id, {
            'roles': set(), 'active_assignments': 0, 'session_count': 0,
            'current_session': None, 'last_session_end': None,
            'recorded_units': 0.0, 'attributed_sessions': 0,
        })

    for assignment_id, meta in context.items():
        row = detail.get(assignment_id)
        if row is None:
            continue
        entry = _entry(meta['personnel_id'])
        state = (row.estado or '').upper()
        if state in ('ACTIVA', 'PENDIENTE'):
            entry['active_assignments'] += 1
            if row.rol_trabajo:
                entry['roles'].add(row.rol_trabajo.upper())

    for row in sessions:
        meta = context.get(row.asignacion_id)
        if meta is None:
            continue
        entry = _entry(meta['personnel_id'])
        entry['session_count'] += 1
        state = (row.estado or '').upper()
        # La sesión vigente es la que producción considera no terminal; el
        # índice único garantiza que sólo hay una por asignación.
        if state in ('ABIERTA', 'PAUSADA') and entry['current_session'] is None:
            entry['current_session'] = {
                'state': state,
                'started_at': _isoformat_utc(row.inicio),
                'component_id': meta['component_id'],
                'process_key': meta['process_key'],
            }
        if row.fin is not None:
            previous = entry['last_session_end']
            current = _isoformat_utc(row.fin)
            if previous is None or (current or '') > previous:
                entry['last_session_end'] = current
        units = units_by_session.get(row.id)
        if units:
            entry['recorded_units'] += units
            entry['attributed_sessions'] += 1

    return activity


def _isoformat_utc(value):
    """Timestamp en UTC; SQLite pierde la zona y estas columnas se guardan UTC."""
    if value is None:
        return None
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).isoformat()


def _operational_state(entry):
    """Estado operativo de la persona, derivado sólo de lo registrado."""
    if entry is None:
        return 'SIN_REGISTRO'
    session = entry.get('current_session')
    if session is not None:
        return 'EN_EJECUCION' if session['state'] == 'ABIERTA' else 'PAUSADO'
    if entry.get('active_assignments'):
        return 'ASIGNADO'
    if entry.get('session_count'):
        return 'SIN_SESION_ACTIVA'
    return 'SIN_REGISTRO'


def _build_tracking_summary(ot_id):
    ensure_tracking_storage_schema()
    ensure_production_storage_schema()
    work_order = db.session.get(CatalogoOT, ot_id)
    if ((work_order is None) or work_order.archivado):
        raise ValueError('La OT no existe.')
    (weights, active_processes) = process_settings(work_order)
    packing_lists = PackingList.query.filter_by(ot_id=ot_id, archivado=False).order_by(PackingList.orden.asc(), PackingList.id.asc()).all()
    packing_list_ids = [packing_list.id for packing_list in packing_lists]
    components_by_pl = {packing_list_id: [] for packing_list_id in packing_list_ids}
    normalized_personnel = {}
    personnel_activity = {}
    execution_available = bool(
        get_schema_capabilities().supports_v5_production_execution
    )
    # Position data only exists from revision 20260905_0027 onwards; the rest of
    # the personnel subsection is available at every supported revision.
    positions_available = _personnel_positions_available()
    personnel_positions = {}
    personnel_ids = {}
    all_components = []
    if packing_list_ids:
        # The physical-progress summary below reads every component's
        # normalized progress rows and its route.  Without these eager
        # loads each component lazy-loaded them one at a time, so a large
        # OT cost hundreds of round trips to render one Workspace.
        all_components = ComponenteOT.query.filter(ComponenteOT.pl_id.in_(packing_list_ids)).options(
            selectinload(ComponenteOT.avances_proceso).joinedload(AvanceElementoProceso.proceso),
            joinedload(ComponenteOT.ruta).selectinload(RutaProduccion.procesos).joinedload(RutaProceso.proceso),
        ).order_by(ComponenteOT.pl_id.asc(), ComponenteOT.id.asc()).all()
        for component in all_components:
            components_by_pl[component.pl_id].append(component)
        component_ids = [component.id for component in all_components]
        if component_ids:
            assignments = _tracking_assignments(component_ids)
            # Resumen operativo por persona a partir de la ejecución ya
            # registrada; reutiliza estas mismas asignaciones.
            personnel_activity = _personnel_execution_activity(assignments)
            for assignment in assignments:
                progress = assignment.avance
                if ((progress is None) or (progress.proceso is None) or (assignment.personal is None)):
                    continue
                normalized_personnel.setdefault(progress.componente_id, []).append((progress.proceso.codigo, assignment.personal.nombre, progress.fecha_inicio, progress.fecha_fin))
                if positions_available:
                    position = assignment.personal.puesto_principal
                    if position is not None:
                        personnel_positions[assignment.personal.nombre.casefold()] = {
                            'id': position.id, 'nombre': position.nombre,
                        }
                personnel_ids[assignment.personal.nombre.casefold()] = assignment.personal.id
    personnel = {}
    lots = []
    all_component_progress = []
    for packing_list in packing_lists:
        components = components_by_pl.get(packing_list.id, [])
        fabrication = [
            component for component in components
            if str(component.categoria or 'FABRICACION').strip().upper()
            == 'FABRICACION'
        ]
        component_progress = [_component_progress(component, weights, active_processes) for component in fabrication]
        all_component_progress.extend(
            (progress, component.cantidad)
            for progress, component in zip(component_progress, fabrication)
        )
        for component in fabrication:
            personnel_rows = normalized_personnel.get(component.id)
            if (not personnel_rows):
                personnel_rows = [(process_key, operator_name, component.fecha_inicio_real, (component.fecha_termino_real or component.fecha_realizacion)) for (process_key, operator_name) in _operator_assignments(component.operario)]
            for (process_key, operator_name, process_start, process_end) in personnel_rows:
                operator_key = operator_name.casefold()
                entry = personnel.setdefault(operator_key, {'name': operator_name, 'processes': set(), 'elements': {}, 'lots': set()})
                entry['processes'].add(process_key)
                entry['lots'].add(packing_list.nombre)
                element_detail = entry['elements'].setdefault(component.id, {'id': component.id, 'code': (component.marca or f'Elemento {component.id}'), 'brand': (component.marca or ''), 'description': (component.descripcion or 'Sin descripción registrada'), 'lot': packing_list.nombre, 'start_date': (process_start.isoformat() if process_start else None), 'end_date': (process_end.isoformat() if process_end else None), 'process_keys': set()})
                element_detail['process_keys'].add(process_key)
        lot_summary = production_progress_summary_from_components(
            work_order, fabrication,
        )
        lot_progress = round(lot_summary['progress'], 1)
        completed_count = sum(((progress >= 99.95) for progress in component_progress))
        in_progress_count = sum(((0 < progress < 99.95) for progress in component_progress))
        pending_count = sum(((progress <= 0) for progress in component_progress))
        if (not component_progress):
            lot_status = 'Sin datos'
        elif lot_summary['total_weight_kg'] <= 0:
            lot_status = 'Sin peso'
        elif (completed_count == len(component_progress)):
            lot_status = 'Completado'
        elif (lot_progress > 0):
            lot_status = 'En proceso'
        else:
            lot_status = 'Pendiente'
        lots.append({
            'id': packing_list.id,
            'name': packing_list.nombre,
            'site': packing_list.site,
            'progress': lot_progress,
            'status': lot_status,
            'component_count': len(fabrication),
            'unit_count': sum(
                max((component.cantidad or 0), 0)
                for component in fabrication
            ),
            'total_weight_kg': round(lot_summary['total_weight_kg'], 2),
            'advanced_weight_kg': round(lot_summary['advanced_weight_kg'], 2),
            'unweighted_components': lot_summary['unweighted_components'],
            'completed_count': completed_count,
            'in_progress_count': in_progress_count,
            'pending_count': pending_count,
            'processes': _tracking_process_breakdown(
                fabrication, active_processes, weights,
            ),
        })
    process_names = {key: name for (key, name, _, _, _) in TRACKING_PROCESSES}
    personnel_list = []
    component_codes = {
        component.id: (component.marca or f'Elemento {component.id}')
        for component in all_components
    }
    for entry in personnel.values():
        process_labels = [process_names.get(key, 'General') for key in sorted(entry['processes'])]
        element_details = []
        for element in entry['elements'].values():
            element_processes = [process_names.get(key, 'General') for key in sorted(element['process_keys'])]
            element_details.append({'id': element['id'], 'code': element['code'], 'brand': element['brand'], 'description': element['description'], 'lot': element['lot'], 'processes': ', '.join(element_processes), 'start_date': element['start_date'], 'end_date': element['end_date']})
        key = entry['name'].casefold()
        personnel_id = personnel_ids.get(key)
        activity = personnel_activity.get(personnel_id) if personnel_id else None
        current_session = dict(activity['current_session']) if activity and activity['current_session'] else None
        if current_session is not None:
            # El elemento y el proceso se nombran con los mismos catálogos que
            # usa el resto del seguimiento; no se inventa ninguna etiqueta.
            current_session['component_code'] = component_codes.get(current_session.pop('component_id'))
            current_session['process_name'] = process_names.get(current_session['process_key'], 'General')
        recorded_units = round(activity['recorded_units'], 2) if activity else 0.0
        personnel_list.append({'id': personnel_id, 'name': entry['name'], 'initials': (''.join((part[0] for part in entry['name'].split()[:2] if part)).upper() or 'OP'), 'processes': ', '.join(process_labels), 'component_count': len(element_details), 'lot_count': len(entry['lots']), 'assignment_count': len(element_details), 'principal_position': personnel_positions.get(key), 'elements': element_details,
            # Resumen operativo: rol, estado y sesión tal como están
            # registrados. `recorded_units` sólo suma lo que los eventos
            # atribuyen explícitamente a una sesión de esta persona.
            'roles': sorted(activity['roles']) if activity else [],
            'operational_state': _operational_state(activity),
            'active_assignments': activity['active_assignments'] if activity else 0,
            'session_count': activity['session_count'] if activity else 0,
            'current_session': current_session,
            'last_session_end': activity['last_session_end'] if activity else None,
            'recorded_units': recorded_units,
            'recorded_units_attributable': bool(activity and activity['attributed_sessions']),
            'execution_data_available': execution_available})
    personnel_list.sort(key=(lambda entry: entry['name'].casefold()))
    all_fabrication = [
        component for component in all_components
        if str(component.categoria or 'FABRICACION').strip().upper()
        == 'FABRICACION'
    ]
    processes = _tracking_process_breakdown(
        all_fabrication, active_processes, weights,
    )
    production_summary = production_progress_summary_from_components(work_order, all_components)
    overall_progress = round(production_summary['progress'], 1)
    component_progress_values = [progress for (progress, _) in all_component_progress]
    manual_messages = BitacoraOT.query.filter((BitacoraOT.ot_id == ot_id), or_((BitacoraOT.tipo == 'manual'), BitacoraOT.tipo.is_(None))).order_by(BitacoraOT.fecha_creacion.desc()).limit(50).all()
    audit_events = BitacoraOT.query.filter_by(ot_id=ot_id, tipo='audit').order_by(BitacoraOT.fecha_creacion.desc()).limit(50).all()
    tracking_photos = _tracking_photo_model().query.filter_by(ot_id=ot_id).order_by(FotoSeguimiento.orden.asc(), FotoSeguimiento.id.asc()).all()
    return {'overall_progress': overall_progress, 'total_weight_kg': production_summary['total_weight_kg'], 'advanced_weight_kg': production_summary['advanced_weight_kg'], 'unweighted_components': production_summary['unweighted_components'], 'component_count': len(component_progress_values), 'unit_count': sum((max(int((quantity or 0)), 0) for (_, quantity) in all_component_progress)), 'completed_count': sum(((progress >= 99.95) for progress in component_progress_values)), 'in_progress_count': sum(((0 < progress < 99.95) for progress in component_progress_values)), 'pending_count': sum(((progress <= 0) for progress in component_progress_values)), 'lot_count': len(packing_lists), 'lots': lots, 'processes': processes, 'personnel': personnel_list, 'personnel_positions_available': positions_available, 'personnel_positions_state': ('available' if positions_available else 'schema_required'), 'personnel_positions_required_revision': None if positions_available else '20260905_0027',  'photos': [_tracking_photo_dict(photo) for photo in tracking_photos], 'manual_messages': [message.to_dict() for message in manual_messages], 'audit_events': [_tracking_audit_dict(event) for event in audit_events]}
