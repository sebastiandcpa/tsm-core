"""Production command adapter; retains existing RBAC and transaction ownership."""
from flask import current_app, jsonify, request, Response
from flask_login import current_user
from sqlalchemy.exc import IntegrityError

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import (
    AvanceElementoProcesoV5, BitacoraOT, ComponenteOT, EventoProduccion,
    IncidenciaProduccion, PackingList, PersonalProduccion,
)
from read_models.execution_read_model import execution_detail
from services.production_execution_service import (
    ProductionExecutionError, ProductionExecutionService as Execution,
    ProductionIncidentService as Incidents,
)
from services import notification_service
from services.production_lifecycle import is_closed_state, lifecycle_state
from utils.schema_capabilities import get_schema_capabilities


def _integer(data, field, minimum=1):
    value = data.get(field)
    if type(value) is not int or value < minimum:
        raise ProductionExecutionError(f'{field} debe ser un entero mayor o igual a {minimum}.')
    return value


def _text(data, field, limit=2000, required=False):
    value = data.get(field, '')
    if not isinstance(value, str) or len(value) > limit or (required and not value.strip()):
        raise ProductionExecutionError(f'{field} inválido (máximo {limit} caracteres).')
    return value.strip()


def _context(progress_id, lock=False):
    progress = db.session.get(AvanceElementoProcesoV5, progress_id)
    if progress is None:
        return None
    component = db.session.get(ComponenteOT, progress.componente_id)
    if lock:
        from services.production_lifecycle import lock_order
        parent = db.session.get(PackingList, component.pl_id)
        lock_order(parent.ot_id)
    packing = db.session.get(PackingList, component.pl_id, with_for_update=lock, populate_existing=True)
    order = db.session.get(CatalogoOT, packing.ot_id)
    if order is None or order.archivado or packing.archivado:
        return None
    return progress, packing


def register_execution_routes(bp, api_error, permission_required):
    @bp.get('/production/progress/<int:progress_id>/personnel-evidence')
    @permission_required('production.personnel.assign')
    def suggested_execution_personnel(progress_id):
        if not get_schema_capabilities().supports_v6_production_labor:
            return api_error('SCHEMA_REQUIRED', 'Las sugerencias requieren el esquema de tareo.', 409)
        if not get_schema_capabilities().supports_v5_production_execution:
            return api_error('SCHEMA_REQUIRED', 'Ejecución requiere Database V5.5 o posterior.', 409)
        context = _context(progress_id)
        if context is None:
            return api_error('NOT_FOUND', 'El avance no está disponible.', 404)
        from services.production_work_evidence import personnel_evidence
        try:
            progress, packing = context
            Execution._assert_operable(progress)
            return jsonify({'data': personnel_evidence(progress, packing,
                request.args.get('since'), request.args.get('until'),
                include_hours=current_user.has_permission('production.labor.view'),
                include_photos=current_user.has_permission('photos.view'))})
        except ProductionExecutionError as exc:
            return api_error('INVALID_EVIDENCE', str(exc), 409)

    @bp.get('/production/progress/<int:progress_id>/personnel-evidence/photos/<int:photo_id>')
    @permission_required('production.personnel.assign')
    def execution_evidence_photo(progress_id, photo_id):
        if not current_user.has_permission('photos.view'):
            return api_error('PERMISSION_DENIED', 'No tienes permiso para consultar fotografías.', 403)
        if not get_schema_capabilities().supports_photo_batches:
            return api_error('SCHEMA_REQUIRED', 'La bandeja de fotografías requiere actualización.', 409)
        context = _context(progress_id)
        if context is None:
            return api_error('NOT_FOUND', 'El avance no está disponible.', 404)
        progress, packing = context
        from models.photo_inbox import PhotoInbox
        photo = db.session.get(PhotoInbox, photo_id)
        if (not photo or not photo.almacenada or photo.revisar_pendiente
                or photo.estado not in {'LISTA', 'PUBLICADA'}
                or (photo.ot_id, photo.proceso_id) != (packing.ot_id, progress.proceso_id)):
            return api_error('NOT_FOUND', 'La fotografía no pertenece a esta OT y proceso.', 404)
        try:
            from services.photo_inbox_storage import get_storage
            content, mime = get_storage().thumbnail(photo)
            return Response(content, mimetype=mime, headers={'Cache-Control': 'private, no-store'})
        except Exception:
            current_app.logger.warning('execution_evidence_photo_unavailable id=%s', photo_id)
            return api_error('PHOTO_UNAVAILABLE', 'No se pudo cargar la fotografía.', 503)

    @bp.get('/production/personnel')
    @permission_required('production.personnel.assign')
    def execution_personnel():
        query = PersonalProduccion.query.filter_by(activo=True)
        search = request.args.get('search', '').strip()[:120]
        if search:
            query = query.filter(PersonalProduccion.nombre.ilike(f'%{search}%'))
        people = query.order_by(PersonalProduccion.nombre, PersonalProduccion.id).limit(200).all()
        return jsonify({'data': [{'id': p.id, 'name': p.nombre} for p in people], 'limit': 200})

    @bp.get('/production/progress/<int:progress_id>/execution')
    @permission_required('production.view')
    def execution_resource(progress_id):
        if not get_schema_capabilities().supports_v5_production_execution:
            return api_error('SCHEMA_REQUIRED', 'Ejecución requiere Database V5.5 o posterior.', 409)
        context = _context(progress_id)
        if context is None:
            return api_error('NOT_FOUND', 'El avance no está disponible.', 404)
        progress, _packing = context
        component = db.session.get(ComponenteOT, progress.componente_id)
        if (
            not progress.aplica
            or str(component.categoria or 'FABRICACION').upper() != 'FABRICACION'
        ):
            return api_error(
                'INVALID_EXECUTION',
                'El avance no pertenece al alcance de fabricación aplicable.',
                409,
            )
        cursor = request.args.get('before_event_id', type=int)
        payload = execution_detail(progress_id, cursor)
        packing = db.session.get(PackingList, db.session.get(ComponenteOT, payload['component_id']).pl_id)
        writable = not is_closed_state(lifecycle_state(packing.ot_id))
        payload['capabilities'] = {
            'edit': writable and current_user.has_permission('production.edit'),
            'assign': writable and current_user.has_permission('production.personnel.assign'),
            'incident': writable and current_user.has_permission('production.incident.create'),
            'evidence': writable and current_user.has_permission('production.personnel.assign'),
        }
        return jsonify({'data': payload})

    @bp.post('/production/progress/<int:progress_id>/commands/<command>')
    @permission_required('production.view')
    def execution_command_resource(progress_id, command):
        permissions = {
            'assign': 'production.personnel.assign', 'end-assignment': 'production.personnel.assign',
            'start': 'production.edit', 'pause': 'production.edit', 'resume': 'production.edit',
            'close-session': 'production.edit', 'annul-session': 'production.edit',
            'record': 'production.edit', 'complete': 'production.edit', 'adjust': 'production.edit',
            'dates': 'production.edit',
            'report-incident': 'production.incident.create',
            'review-incident': 'production.edit', 'resolve-incident': 'production.edit',
        }
        if command not in permissions:
            return api_error('UNKNOWN_COMMAND', 'Comando de producción desconocido.', 404)
        if not current_user.has_permission(permissions[command]):
            return api_error('PERMISSION_DENIED', 'No tienes permiso para esta operación.', 403)
        if not get_schema_capabilities().supports_v5_production_execution:
            return api_error('SCHEMA_REQUIRED', 'Ejecución requiere Database V5.5 o posterior.', 409)
        try:
            data = request.get_json(silent=True)
            if not isinstance(data, dict):
                raise ProductionExecutionError('Se requiere un objeto JSON.')
            context = _context(progress_id, lock=True)
            if context is None:
                return api_error('NOT_FOUND', 'El avance no está disponible.', 404)
            progress, packing = context
            expected = _integer(data, 'expected_version')
            event_command = command in {'start', 'pause', 'resume', 'record', 'complete', 'adjust', 'dates'}
            key = _text(data, 'idempotency_key', 160, required=True) if event_command else None
            replay = EventoProduccion.query.filter_by(idempotency_key=key).first() if key else None
            if not replay and expected != int(packing.version or 1):
                db.session.rollback()
                return api_error('VERSION_CONFLICT', 'Otra persona modificó el lote. Recarga antes de registrar.', 409)
            Execution._assert_operable(progress)
            actor = {'actor_name': current_user.nombre or f'Usuario {current_user.id}', 'user_id': current_user.id}
            if command == 'dates':
                from services.production_work_evidence import declare_dates
                declare_dates(progress_id, data.get('real_start'), data.get('real_end'), key,
                    **actor, reason=_text(data, 'reason'))
            elif command == 'assign':
                Execution.assign(progress_id, _integer(data, 'personnel_id'), _text(data, 'role', 20, True), user_id=current_user.id)
            elif command in {'start', 'end-assignment'}:
                assignment_id = _integer(data, 'assignment_id')
                assignment = Execution._assignment(assignment_id)
                if assignment.avance_id != progress_id:
                    raise ProductionExecutionError('La asignación no pertenece al avance.')
                if command == 'start':
                    Execution.open_session(assignment_id, key, **actor)
                else:
                    Execution.finish_assignment(assignment_id, user_id=current_user.id)
            elif command in {'pause', 'resume', 'close-session', 'annul-session'}:
                session_id = _integer(data, 'session_id')
                # Allow terminal sessions here only to let exact event retries through.
                from models.produccion import SesionPersonalProceso
                session = db.session.get(SesionPersonalProceso, session_id)
                if session is None or Execution._assignment(session.asignacion_id).avance_id != progress_id:
                    raise ProductionExecutionError('La sesión no pertenece al avance.')
                if command == 'pause':
                    Execution.pause_session(session_id, key, reason=_text(data, 'reason'), **actor)
                elif command == 'resume':
                    Execution.resume_session(session_id, key, **actor)
                elif command == 'close-session':
                    Execution.close_session(session_id, observation=_text(data, 'reason'), user_id=current_user.id)
                else:
                    Execution.annul_session(session_id, _text(data, 'reason', required=True), user_id=current_user.id)
            elif command == 'record':
                Execution.record_progress(progress_id, _integer(data, 'quantity_delta'), key,
                    session_id=_integer(data, 'session_id'), **actor)
            elif command == 'complete':
                session_id = _integer(data, 'session_id') if data.get('session_id') is not None else None
                Execution.complete_process(progress_id, key, session_id=session_id, **actor)
            elif command == 'adjust':
                Execution.adjust_progress(progress_id, _integer(data, 'quantity', 0), _text(data, 'reason', required=True), key, **actor)
            else:
                if command == 'report-incident':
                    incident = Incidents.create(packing.ot_id, _text(data, 'type', 60, True),
                        _text(data, 'severity', 12, True), _text(data, 'description', required=True),
                        actor['actor_name'], reporter_id=current_user.id, progress_id=progress_id)
                    notification_service.emit(
                        'PRODUCTION_INCIDENT_REPORTED',
                        categoria='production.incident',
                        dedupe_key=f'incident:{incident.id}:reported',
                        entidad_tipo='incidencias_produccion',
                        entidad_id=incident.id,
                        ot_id=incident.ot_id,
                        actor=current_user,
                        datos={'incident_id': incident.id, 'incident_type': incident.tipo,
                               'incident_severity': incident.severidad},
                    )
                else:
                    incident = db.session.get(IncidenciaProduccion, _integer(data, 'incident_id'))
                    if incident is None or incident.avance_id != progress_id:
                        raise ProductionExecutionError('La incidencia no pertenece al avance.')
                    if command == 'review-incident':
                        Incidents.review(incident.id)
                    else:
                        Incidents.resolve(incident.id, _text(data, 'resolution', required=True),
                            actor['actor_name'], resolver_id=current_user.id)
                db.session.add(BitacoraOT(ot_id=packing.ot_id, usuario_id=current_user.id,
                    usuario_nombre=actor['actor_name'], tipo='production_incident',
                    mensaje=f'Incidencia {incident.id}: {incident.estado}. {incident.resolucion or incident.descripcion}'))
            if not replay:
                packing.incrementar_version()
            db.session.commit()
            from controllers.mes_controller import invalidate_dashboard_cache
            invalidate_dashboard_cache()
            return jsonify({'data': execution_detail(progress_id), 'replayed': bool(replay)})
        except ProductionExecutionError as exc:
            db.session.rollback()
            return api_error('INVALID_EXECUTION', str(exc), 409)
        except IntegrityError:
            db.session.rollback()
            return api_error('EXECUTION_CONFLICT', 'Conflicto concurrente; recarga o reintenta la misma solicitud.', 409)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('production_execution_failed', extra={'progress_id': progress_id})
            return api_error('EXECUTION_FAILED', 'No se pudo guardar la ejecución.', 500)
