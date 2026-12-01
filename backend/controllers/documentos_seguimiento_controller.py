import io
import mimetypes
import os
import re
from pathlib import Path

import googleapiclient.http
from googleapiclient.errors import HttpError
from flask import Blueprint, current_app, jsonify, request, send_file, url_for
from flask_login import current_user, login_required
from sqlalchemy.exc import IntegrityError
from werkzeug.utils import secure_filename

from controllers.reporte_fotografico_controller import (
    drive_unavailable_message,
    ensure_ot_category_folder,
    get_drive_service,
    invalidate_drive_listing_cache,
    upload_drive_file,
)
from db_config import db
from models.catalogo_ot import CatalogoOT
from models.documento_seguimiento import DocumentoSeguimiento
from services.drive_media import DRIVE_NUM_RETRIES
from models.produccion import BitacoraOT
from services.drive_picker import (
    DOCUMENT_CATEGORY_MODES,
    accepts,
    GOOGLE_EXPORTABLE_MIME_TYPES,
    expected_folder_names,
    get_mode,
    is_allowed_document,
    is_previewable,
    is_safe_preview_image,
    list_ot_drive_candidates,
    remember_candidate_thumbnails,
    safe_size,
    serve_thumbnails_from,
)
from utils.auth import permission_required
from utils.schema_capabilities import get_schema_capabilities
from utils.tracking_schema import (
    TrackingSchemaError,
    ensure_tracking_storage_schema,
)


documentos_seguimiento_bp = Blueprint(
    'documentos_seguimiento_bp',
    __name__,
)

DRIVE_ID_PATTERN = re.compile(r'^[A-Za-z0-9_-]{1,150}$')
MAX_DOCUMENT_BYTES = max(
    1024 * 1024,
    int(os.environ.get('MAX_TRACKING_DOCUMENT_BYTES', str(50 * 1024 * 1024))),
    )
MAX_DOCUMENT_UPLOAD_BYTES = max(
    512 * 1024,
    min(
        MAX_DOCUMENT_BYTES,
        int(os.environ.get(
            'MAX_TRACKING_DOCUMENT_UPLOAD_BYTES',
            str(3 * 1024 * 1024),
        )),
    ),
)
#: Extensions this workspace accepts as a *new* upload. Selecting a file that
#: already lives in Drive is governed by the picker instead, so a legacy
#: document type stays selectable even when it can no longer be uploaded.
ALLOWED_DOCUMENT_UPLOAD_EXTENSIONS = {
    '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
    '.dwg', '.dxf', '.txt', '.csv', '.zip', '.rar',
}
#: Documentos takes anything related to the OT: on top of the documents above,
#: images, models and other common work files.
ANY_DOCUMENT_UPLOAD_EXTENSIONS = ALLOWED_DOCUMENT_UPLOAD_EXTENSIONS | {
    '.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif', '.bmp', '.tif', '.tiff',
    '.7z', '.kmz', '.kml', '.skp', '.step', '.stp', '.ifc', '.odt', '.ods', '.rtf', '.xml', '.json',
}


def _error(message, status=400):
    return jsonify({'success': False, 'error': message}), status


def _category_mode(category):
    """The Drive picker mode backing a stored tracking category."""
    mode_key = DOCUMENT_CATEGORY_MODES.get(category)
    if mode_key is None:
        raise ValueError('La categoría de documentos no es válida.')
    return get_mode(mode_key)


def _is_allowed_document(file_data):
    return is_allowed_document(file_data)


def _is_previewable(file_data):
    return is_previewable(file_data)


def _safe_size(value):
    return safe_size(value)


def _read_document_upload(file_storage, any_file=False):
    original_name = Path(str(file_storage.filename or '')).name.strip()
    extension = Path(original_name).suffix.lower()
    allowed = ANY_DOCUMENT_UPLOAD_EXTENSIONS if any_file else ALLOWED_DOCUMENT_UPLOAD_EXTENSIONS
    if not original_name or extension not in allowed:
        raise ValueError(
            'Sube un PDF, documento de Office, imagen, DWG, DXF, TXT, CSV, ZIP o RAR.' if any_file
            else 'Sube un PDF, documento de Office, DWG, DXF, TXT, CSV, ZIP o RAR.'
        )

    safe_name = secure_filename(original_name)
    if not safe_name:
        raise ValueError('El nombre del archivo no es válido.')

    content = file_storage.stream.read(MAX_DOCUMENT_UPLOAD_BYTES + 1)
    if not content:
        raise ValueError('El archivo está vacío.')
    if len(content) > MAX_DOCUMENT_UPLOAD_BYTES:
        raise OverflowError(
            f'El archivo supera el límite de '
            f'{MAX_DOCUMENT_UPLOAD_BYTES // (1024 * 1024)} MB.'
        )

    guessed_mime = mimetypes.guess_type(safe_name)[0]
    mime_type = str(file_storage.mimetype or guessed_mime or '').strip()
    if not mime_type or mime_type == 'application/octet-stream':
        mime_type = guessed_mime or 'application/octet-stream'
    return safe_name, mime_type, content


def _list_candidates_for_ot(service, ot_code, category):
    """Selectable Drive files for one document tab, via the shared picker."""
    return list_ot_drive_candidates(service, ot_code, _category_mode(category).key)


def _document_payload(document):
    if document is None:
        return None
    return {
        'id': document.id,
        'drive_file_id': document.drive_file_id,
        'category': document.categoria,
        'name': document.nombre,
        'mime_type': document.mime_type,
        'size': document.tamano,
        'folder_name': document.carpeta_nombre,
        'previewable': document.es_previsualizable,
        'preview_url': (
            url_for(
                'documentos_seguimiento_bp.previsualizar_documento',
                document_id=document.id,
            )
            if document.es_previsualizable
            else None
        ),
        'download_url': url_for(
            'documentos_seguimiento_bp.descargar_documento',
            document_id=document.id,
        ),
        'updated_at': (
            document.fecha_actualizacion.isoformat()
            if document.fecha_actualizacion
            else None
        ),
    }


def _get_selected_documents(ot_id):
    ensure_tracking_storage_schema()
    documents = DocumentoSeguimiento.query.filter_by(ot_id=ot_id).order_by(
        DocumentoSeguimiento.fecha_actualizacion.desc(),
        DocumentoSeguimiento.id.desc(),
    ).all()
    by_category = {
        category: [
            document for document in documents
            if document.categoria == category
        ]
        for category in DOCUMENT_CATEGORY_MODES
    }
    if _supports_documents_v2():
        return {
            category: [_document_payload(document) for document in matches]
            for category, matches in by_category.items()
        }

    # Pre-0030 compatibility is deliberately deterministic: newest update,
    # then greatest stable reference ID. The old constraint normally permits
    # one row, but a drifted database must never depend on unordered ``first``.
    return {
        category: _document_payload(matches[0] if matches else None)
        for category, matches in by_category.items()
    }


def _supports_documents_v2():
    return bool(getattr(
        get_schema_capabilities(),
        'supports_tracking_documents_v2',
        False,
    ))


def _apply_candidate(document, candidate):
    document.drive_file_id = candidate['id']
    document.drive_folder_id = candidate['folder_id']
    document.nombre = candidate['name']
    document.mime_type = candidate['mime_type']
    document.tamano = candidate['size']
    document.carpeta_nombre = candidate['folder_name']
    document.actualizado_por_id = current_user.id


@documentos_seguimiento_bp.get(
    '/api/seguimiento/<int:ot_id>/documentos'
)
# Tracking consultation follows the OT Workspace rule, and published
# documents keep their own read permission on top of ``ot.view``.
@login_required
@permission_required('ot.view')
@permission_required('documents.view')
def listar_documentos(ot_id):
    try:
        if db.session.get(CatalogoOT, ot_id) is None:
            return _error('La OT no existe.', 404)
        return jsonify({
            'success': True,
            'multi_file': _supports_documents_v2(),
            'documents': _get_selected_documents(ot_id),
        })
    except TrackingSchemaError:
        db.session.rollback()
        return _error(
            'No fue posible preparar el almacenamiento de documentos. '
            'Vuelve a intentarlo en un momento.',
            503,
        )
    except Exception as error:
        db.session.rollback()
        current_app.logger.exception(
            'tracking_documents_list_failed exception_type=%s',
            type(error).__name__,
            extra={'ot_id': ot_id},
        )
        return _error('No fue posible consultar los documentos publicados.', 500)


@documentos_seguimiento_bp.get(
    '/api/seguimiento/<int:ot_id>/documentos/<category>/candidatos'
)
# Tracking mutation is an operational production action, never an
# administrative one: only production.edit may change tracking content.
@login_required
@permission_required('production.edit')
def listar_candidatos(ot_id, category):
    try:
        mode = _category_mode(category)
    except ValueError as error:
        return _error(str(error), 404)

    try:
        ot = db.session.get(CatalogoOT, ot_id)
    except Exception as error:
        db.session.rollback()
        current_app.logger.exception(
            'tracking_document_ot_lookup_failed exception_type=%s',
            type(error).__name__,
            extra={'ot_id': ot_id, 'category': category},
        )
        return _error(
            'No fue posible consultar la OT antes de listar sus archivos.',
            500,
        )
    if ot is None:
        return _error('La OT no existe.', 404)

    service = get_drive_service()
    if service is None:
        return _error('No fue posible conectar con Google Drive.', 503)

    try:
        result = _list_candidates_for_ot(service, str(ot.ot).strip(), category)
        remember_candidate_thumbnails(str(ot.ot).strip(), mode.key, result)
        serve_thumbnails_from(result, lambda file_id: url_for(
            'gestion_ot_bp.miniatura_candidato_drive', id=ot_id, modo=mode.key, file_id=file_id,
        ))
        try:
            ensure_tracking_storage_schema()
            published_ids = {
                drive_file_id for (drive_file_id,) in db.session.query(
                    DocumentoSeguimiento.drive_file_id
                ).filter_by(ot_id=ot_id, categoria=category).all()
            }
        except TrackingSchemaError:
            published_ids = set()
        for file_data in result.get('files', []):
            file_data['published'] = file_data.get('id') in published_ids
        return jsonify({
            'success': True,
            'category': category,
            'label': mode.label,
            'presentation': mode.presentation,
            'expected_folders': list(expected_folder_names(mode.key)),
            **result,
        })
    except Exception:
        current_app.logger.exception(
            'tracking_document_candidates_failed',
            extra={'ot_id': ot_id, 'category': category},
        )
        return _error('No fue posible consultar los archivos de Drive.', 502)


@documentos_seguimiento_bp.post(
    '/api/seguimiento/<int:ot_id>/documentos/<category>/subir'
)
# Tracking mutation is an operational production action, never an
# administrative one: only production.edit may change tracking content.
@login_required
@permission_required('production.edit')
def subir_documento(ot_id, category):
    try:
        mode = _category_mode(category)
    except ValueError as error:
        return _error(str(error), 404)

    ot = db.session.get(CatalogoOT, ot_id)
    if ot is None or ot.archivado:
        return _error('La OT no existe.', 404)

    file_storage = request.files.get('file')
    if file_storage is None:
        return _error('Selecciona un archivo para subir.')

    try:
        filename, mime_type, content = _read_document_upload(file_storage, any_file=mode.accepts_any)
    except OverflowError as error:
        return _error(str(error), 413)
    except ValueError as error:
        return _error(str(error))

    service = get_drive_service()
    if service is None:
        return _error('No fue posible conectar con Google Drive.', 503)

    try:
        folder = ensure_ot_category_folder(
            service,
            str(ot.ot).strip(),
            mode.folder_names[0],
        )
        uploaded = upload_drive_file(
            service,
            folder['category_folder_id'],
            filename,
            mime_type,
            content,
        )
        # Un documento con formato de imagen entra en el listado cuando la OT
        # no tiene carpeta FOTOGRAFIAS y se recorren sus subcarpetas, asi que
        # esta subida tambien invalida la vista memorizada.
        invalidate_drive_listing_cache(str(ot.ot).strip())

        try:
            db.session.add(BitacoraOT(
                ot_id=ot_id,
                usuario_id=current_user.id,
                usuario_nombre=getattr(current_user, 'nombre', 'Administrador'),
                mensaje=(
                    f'Subió {filename} a la carpeta '
                    f'{folder["category_folder_name"]} de Google Drive.'
                ),
                tipo='audit',
            ))
            db.session.commit()
        except Exception:
            db.session.rollback()
            current_app.logger.exception(
                'tracking_document_upload_audit_failed',
                extra={'ot_id': ot_id, 'category': category},
            )

        return jsonify({
            'success': True,
            'file': {
                'id': uploaded['id'],
                'name': uploaded.get('name') or filename,
                'mime_type': uploaded.get('mimeType') or mime_type,
                'size': _safe_size(uploaded.get('size')) or len(content),
                'modified_time': uploaded.get('modifiedTime'),
                'previewable': _is_previewable(uploaded),
                'folder_id': folder['category_folder_id'],
                'folder_name': folder['category_folder_name'],
                'location_label': folder['category_folder_name'],
            },
        }), 201
    except HttpError as error:
        status = int(getattr(getattr(error, 'resp', None), 'status', 0) or 0)
        current_app.logger.warning(
            'tracking_document_drive_upload_rejected',
            extra={'ot_id': ot_id, 'category': category, 'status': status},
        )
        if status in {401, 403}:
            return _error(
                'La cuenta de servicio necesita permiso de Editor en la carpeta de Drive.',
                403,
            )
        return _error('Google Drive rechazó la subida del archivo.', 502)
    except ValueError as error:
        return _error(str(error), 400)
    except Exception:
        current_app.logger.exception(
            'tracking_document_upload_failed',
            extra={'ot_id': ot_id, 'category': category},
        )
        return _error('No fue posible subir el archivo a Google Drive.', 502)


@documentos_seguimiento_bp.put(
    '/api/seguimiento/<int:ot_id>/documentos/<category>'
)
# Tracking mutation is an operational production action, never an
# administrative one: only production.edit may change tracking content.
@login_required
@permission_required('production.edit')
def guardar_documento(ot_id, category):
    try:
        mode = _category_mode(category)
    except ValueError as error:
        return _error(str(error), 404)

    try:
        ot = db.session.get(CatalogoOT, ot_id)
    except Exception as error:
        db.session.rollback()
        current_app.logger.exception(
            'tracking_document_save_ot_lookup_failed exception_type=%s',
            type(error).__name__,
            extra={'ot_id': ot_id, 'category': category},
        )
        return _error(
            'No fue posible consultar la OT antes de guardar el documento.',
            500,
        )
    if ot is None:
        return _error('La OT no existe.', 404)

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return _error('La selección enviada no es válida.')

    try:
        ensure_tracking_storage_schema()
    except TrackingSchemaError:
        db.session.rollback()
        return _error(
            'No fue posible preparar el almacenamiento de documentos. '
            'Vuelve a intentarlo en un momento.',
            503,
        )
    except Exception as error:
        db.session.rollback()
        current_app.logger.exception(
            'tracking_document_lookup_failed exception_type=%s',
            type(error).__name__,
            extra={'ot_id': ot_id, 'category': category},
        )
        return _error('No fue posible consultar el documento publicado.', 500)

    supports_v2 = _supports_documents_v2()
    if supports_v2:
        raw_ids = payload.get('file_ids')
        if raw_ids is None and 'file_id' in payload:
            raw_ids = [payload.get('file_id')]
        if not isinstance(raw_ids, list):
            return _error('La selección enviada no es válida.')
        file_ids = list(dict.fromkeys(
            str(file_id or '').strip() for file_id in raw_ids
        ))
        if not file_ids or any(not file_id for file_id in file_ids):
            return _error(
                'Selecciona al menos un archivo. Para retirar usa su referencia exacta.'
            )
        if len(file_ids) > 100:
            return _error('Puedes vincular hasta 100 archivos por operación.')
    else:
        file_id = str(payload.get('file_id') or '').strip()
        selected = DocumentoSeguimiento.query.filter_by(
            ot_id=ot_id,
            categoria=category,
        ).order_by(
            DocumentoSeguimiento.fecha_actualizacion.desc(),
            DocumentoSeguimiento.id.desc(),
        ).first()
        if not file_id:
            if selected is not None:
                previous_name = selected.nombre
                db.session.delete(selected)
                db.session.add(BitacoraOT(
                    ot_id=ot_id,
                    usuario_id=current_user.id,
                    usuario_nombre=getattr(current_user, 'nombre', 'Administrador'),
                    mensaje=f'Retiró {previous_name} de {mode.label}.',
                    tipo='audit',
                ))
                db.session.commit()
            return jsonify({'success': True, 'document': None})
        file_ids = [file_id]

    if any(not DRIVE_ID_PATTERN.fullmatch(file_id) for file_id in file_ids):
        return _error('El identificador del archivo no es válido.')

    service = get_drive_service()
    if service is None:
        return _error('No fue posible conectar con Google Drive.', 503)

    try:
        result = _list_candidates_for_ot(service, str(ot.ot).strip(), category)
        candidates = {
            file_data['id']: file_data for file_data in result['files']
            if file_data.get('id') in file_ids
        }
        if len(candidates) != len(file_ids):
            return _error(
                'Uno o más archivos no pertenecen a la carpeta permitida o son imágenes.',
                400,
            )

        if supports_v2:
            existing = DocumentoSeguimiento.query.filter(
                DocumentoSeguimiento.ot_id == ot_id,
                DocumentoSeguimiento.categoria == category,
                DocumentoSeguimiento.drive_file_id.in_(file_ids),
            ).all()
            existing_by_drive_id = {
                document.drive_file_id: document for document in existing
            }
            linked = []
            created_count = 0
            created_ids = []
            for file_id in file_ids:
                document = existing_by_drive_id.get(file_id)
                if document is None:
                    document = DocumentoSeguimiento(
                        ot_id=ot_id,
                        categoria=category,
                    )
                    _apply_candidate(document, candidates[file_id])
                    db.session.add(document)
                    db.session.add(BitacoraOT(
                        ot_id=ot_id,
                        usuario_id=current_user.id,
                        usuario_nombre=getattr(current_user, 'nombre', 'Administrador'),
                        mensaje=f'Publicó {candidates[file_id]["name"]} en {mode.label}.',
                        tipo='audit',
                    ))
                    created_count += 1
                    created_ids.append(file_id)
                linked.append(document)
            _notify_documents_published(ot_id, category, created_ids)
            db.session.commit()
            return jsonify({
                'success': True,
                'documents': [_document_payload(document) for document in linked],
                'created': created_count,
                'already_linked': len(linked) - created_count,
            })

        candidate = candidates[file_ids[0]]
        replaced = selected is None or selected.drive_file_id != candidate['id']
        if selected is None:
            selected = DocumentoSeguimiento(ot_id=ot_id, categoria=category)
            db.session.add(selected)
        _apply_candidate(selected, candidate)
        if replaced:
            _notify_documents_published(ot_id, category, [candidate['id']])
        db.session.add(BitacoraOT(
            ot_id=ot_id,
            usuario_id=current_user.id,
            usuario_nombre=getattr(current_user, 'nombre', 'Administrador'),
            mensaje=f'Publicó {candidate["name"]} en {mode.label}.',
            tipo='audit',
        ))
        db.session.commit()
        return jsonify({
            'success': True,
            'document': _document_payload(selected),
        })
    except IntegrityError:
        db.session.rollback()
        return _error(
            'Uno de los archivos ya fue vinculado por otra operación.',
            409,
        )
    except Exception as error:
        db.session.rollback()
        current_app.logger.exception(
            'tracking_document_save_failed exception_type=%s',
            type(error).__name__,
            extra={'ot_id': ot_id, 'category': category},
        )
        return _error('No fue posible guardar el archivo seleccionado.', 500)


def _notify_documents_published(ot_id, category, drive_ids):
    """Aviso de documentos nuevos en la OT: cuántos y de qué categoría, sin nombres."""
    if not drive_ids:
        return
    import hashlib
    from services import notification_service
    from services.notification_catalog import DOCUMENT_CATEGORY_KEYS

    digest = hashlib.sha1('|'.join(sorted(drive_ids)).encode('utf-8')).hexdigest()
    notification_service.emit(
        'DOCUMENTS_PUBLISHED',
        categoria=DOCUMENT_CATEGORY_KEYS[category],
        dedupe_key=f'documents:{ot_id}:{category}:{digest}',
        entidad_tipo='documentos_seguimiento',
        entidad_id=ot_id,
        ot_id=ot_id,
        actor=current_user,
        datos={'count': len(drive_ids), 'document_category': category},
    )


@documentos_seguimiento_bp.delete(
    '/api/seguimiento/<int:ot_id>/documentos/<category>/<int:document_id>'
)
@login_required
@permission_required('production.edit')
def retirar_documento(ot_id, category, document_id):
    try:
        mode = _category_mode(category)
    except ValueError as error:
        return _error(str(error), 404)

    try:
        ensure_tracking_storage_schema()
        document = DocumentoSeguimiento.query.filter_by(
            id=document_id,
            ot_id=ot_id,
            categoria=category,
        ).one_or_none()
        if document is None:
            return _error('El documento vinculado no existe.', 404)

        name = document.nombre
        db.session.delete(document)
        db.session.add(BitacoraOT(
            ot_id=ot_id,
            usuario_id=current_user.id,
            usuario_nombre=getattr(current_user, 'nombre', 'Administrador'),
            mensaje=f'Retiró {name} de {mode.label}.',
            tipo='audit',
        ))
        db.session.commit()
        return jsonify({
            'success': True,
            'document_id': document_id,
        })
    except TrackingSchemaError:
        db.session.rollback()
        return _error(
            'No fue posible preparar el almacenamiento de documentos. '
            'Vuelve a intentarlo en un momento.',
            503,
        )
    except Exception as error:
        db.session.rollback()
        current_app.logger.exception(
            'tracking_document_unlink_failed exception_type=%s',
            type(error).__name__,
            extra={
                'ot_id': ot_id,
                'category': category,
                'document_id': document_id,
            },
        )
        return _error('No fue posible retirar el documento del seguimiento.', 500)


def _download_filename(name, mime_type):
    """Devuelve un nombre de descarga seguro y con extensión reconocible."""
    raw_name = Path(str(name or 'documento')).name.strip() or 'documento'
    suffix = Path(raw_name).suffix.lower()
    normalized_mime = str(mime_type or '').lower()

    if normalized_mime == 'application/pdf' and suffix != '.pdf':
        return f'{raw_name}.pdf'

    return raw_name


def _load_drive_file(document, *, allow_preview_image=False):
    service = get_drive_service()
    if service is None:
        raise RuntimeError('No fue posible conectar con Google Drive.')

    metadata = service.files().get(
        fileId=document.drive_file_id,
        supportsAllDrives=True,
        fields='id, name, mimeType, size, parents, trashed',
    ).execute(num_retries=DRIVE_NUM_RETRIES)

    if metadata.get('trashed'):
        raise FileNotFoundError('El archivo fue eliminado de Drive.')
    if document.drive_folder_id not in (metadata.get('parents') or []):
        raise PermissionError('El archivo ya no está en la carpeta permitida.')
    category_mode = DOCUMENT_CATEGORY_MODES.get(document.categoria)
    allowed = accepts(category_mode, metadata) if category_mode else _is_allowed_document(metadata)
    if not allowed and not (
        allow_preview_image and is_safe_preview_image(metadata)
    ):
        raise PermissionError('El archivo no es un documento permitido.')

    declared_size = _safe_size(metadata.get('size'))
    if declared_size is not None and declared_size > MAX_DOCUMENT_BYTES:
        raise ValueError('El archivo supera el tamaño permitido.')

    mime_type = str(metadata.get('mimeType') or 'application/octet-stream')
    if mime_type in GOOGLE_EXPORTABLE_MIME_TYPES:
        media_request = service.files().export_media(
            fileId=document.drive_file_id,
            mimeType='application/pdf',
        )
        output_mime_type = 'application/pdf'
        output_name = _download_filename(
            Path(metadata.get('name') or document.nombre).stem,
            output_mime_type,
        )
    else:
        media_request = service.files().get_media(
            fileId=document.drive_file_id,
            supportsAllDrives=True,
        )
        output_name = metadata.get('name') or document.nombre
        output_mime_type = (
            'application/pdf'
            if mime_type == 'application/pdf'
               or str(output_name).lower().endswith('.pdf')
            else mime_type
        )
        output_name = _download_filename(output_name, output_mime_type)

    buffer = io.BytesIO()
    downloader = googleapiclient.http.MediaIoBaseDownload(buffer, media_request)
    done = False
    while not done:
        _, done = downloader.next_chunk(num_retries=DRIVE_NUM_RETRIES)
        if buffer.tell() > MAX_DOCUMENT_BYTES:
            raise ValueError('El archivo supera el tamaño permitido.')
    buffer.seek(0)
    return buffer, output_mime_type, output_name


@documentos_seguimiento_bp.get(
    '/api/seguimiento/documentos/<int:document_id>/contenido'
)
# Published documents keep their own read permission on top of ``ot.view``.
@login_required
@permission_required('ot.view')
@permission_required('documents.view')
def previsualizar_documento(document_id):
    document = db.session.get(DocumentoSeguimiento, document_id)
    if document is None:
        return _error('El documento no existe.', 404)
    if not document.es_previsualizable:
        return _error('La vista interna está disponible para PDF e imágenes compatibles.', 415)

    try:
        buffer, mime_type, output_name = _load_drive_file(
            document,
            allow_preview_image=True,
        )
        if mime_type != 'application/pdf' and mime_type not in {
            'image/jpeg', 'image/png', 'image/webp', 'image/gif',
        }:
            return _error('La vista interna está disponible para PDF e imágenes compatibles.', 415)
        response = send_file(
            buffer,
            mimetype=mime_type,
            download_name=output_name,
            as_attachment=False,
            conditional=True,
        )
        response.headers['X-Content-Type-Options'] = 'nosniff'
        return response
    except FileNotFoundError as error:
        return _error(str(error), 404)
    except PermissionError as error:
        return _error(str(error), 403)
    except ValueError as error:
        return _error(str(error), 413)
    except Exception:
        current_app.logger.exception(
            'tracking_document_preview_failed',
            extra={'document_id': document_id},
        )
        return _error('No fue posible abrir el documento.', 502)


@documentos_seguimiento_bp.get(
    '/api/seguimiento/documentos/<int:document_id>/descargar'
)
# Published documents keep their own read permission on top of ``ot.view``.
@login_required
@permission_required('ot.view')
@permission_required('documents.view')
def descargar_documento(document_id):
    document = db.session.get(DocumentoSeguimiento, document_id)
    if document is None:
        return _error('El documento no existe.', 404)

    try:
        buffer, mime_type, output_name = _load_drive_file(
            document,
            allow_preview_image=True,
        )
        return send_file(
            buffer,
            mimetype=mime_type,
            download_name=output_name,
            as_attachment=True,
            conditional=True,
        )
    except FileNotFoundError as error:
        return _error(str(error), 404)
    except PermissionError as error:
        return _error(str(error), 403)
    except ValueError as error:
        return _error(str(error), 413)
    except Exception:
        current_app.logger.exception(
            'tracking_document_download_failed',
            extra={'document_id': document_id},
        )
        return _error('No fue posible descargar el documento.', 502)


def document_thumbnail_response(document):
    """La primera página de un documento publicado, como miniatura que dibuja Drive.

    La usan las tarjetas de Reportes (con sesión y en el enlace del personal):
    una respuesta pequeña en lugar de bajar el PDF completo para cada tarjeta.
    """
    import io
    from services import drive_media

    size = drive_media.normalize_size(request.args.get('s'))
    etag = drive_media.thumbnail_etag(document.drive_file_id, size)
    if etag.strip('W/"') in {tag.strip('W/"') for tag in request.if_none_match}:
        return '', 304, {'Cache-Control': 'private, max-age=3600', 'ETag': etag}
    service = get_drive_service()
    if service is None:
        return _error(drive_unavailable_message(), 503)
    try:
        payload, mime_type = drive_media.fetch_thumbnail(service, document.drive_file_id, size)
    except FileNotFoundError:
        return _error('El documento ya no está en Google Drive.', 404)
    except drive_media.ThumbnailUnavailable:
        return _error('La miniatura no está disponible.', 415)
    except Exception:
        current_app.logger.exception('tracking_document_thumbnail_failed', extra={'document_id': document.id})
        return _error('No fue posible cargar la miniatura.', 502)
    response = send_file(io.BytesIO(payload), mimetype=mime_type, conditional=False)
    response.headers['Cache-Control'] = 'private, max-age=3600'
    response.set_etag(etag.strip('W/"'), weak=True)
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response.make_conditional(request)


def document_download_response(document):
    """El archivo publicado, como descarga (lo comparten la OT y el enlace del personal)."""
    try:
        buffer, mime_type, output_name = _load_drive_file(document, allow_preview_image=True)
        return send_file(buffer, mimetype=mime_type, download_name=output_name, as_attachment=True, conditional=True)
    except FileNotFoundError as error:
        return _error(str(error), 404)
    except PermissionError as error:
        return _error(str(error), 403)
    except ValueError as error:
        return _error(str(error), 413)
    except Exception:
        current_app.logger.exception('tracking_document_download_failed', extra={'document_id': document.id})
        return _error('No fue posible descargar el documento.', 502)


@documentos_seguimiento_bp.get(
    '/api/seguimiento/documentos/<int:document_id>/miniatura'
)
# Published documents keep their own read permission on top of ``ot.view``.
@login_required
@permission_required('ot.view')
@permission_required('documents.view')
def miniatura_documento(document_id):
    document = db.session.get(DocumentoSeguimiento, document_id)
    if document is None:
        return _error('El documento no existe.', 404)
    return document_thumbnail_response(document)


def document_content_response(document):
    """El documento para verlo dentro de TSM Core (PDF o imagen), sin enviar a Drive."""
    if not document.es_previsualizable:
        return _error('La vista interna está disponible para PDF e imágenes compatibles.', 415)
    try:
        buffer, mime_type, output_name = _load_drive_file(document, allow_preview_image=True)
        if mime_type != 'application/pdf' and mime_type not in {'image/jpeg', 'image/png', 'image/webp', 'image/gif'}:
            return _error('La vista interna está disponible para PDF e imágenes compatibles.', 415)
        response = send_file(buffer, mimetype=mime_type, download_name=output_name, as_attachment=False, conditional=True)
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Cache-Control'] = 'private, no-store'
        return response
    except FileNotFoundError as error:
        return _error(str(error), 404)
    except PermissionError as error:
        return _error(str(error), 403)
    except ValueError as error:
        return _error(str(error), 413)
    except Exception:
        current_app.logger.exception('tracking_document_preview_failed', extra={'document_id': document.id})
        return _error('No fue posible abrir el documento.', 502)
