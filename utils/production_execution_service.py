"""Atomic V5 production execution operations.

The normalized progress row remains the aggregate.  Every business operation
that changes it also appends its explanatory event in the same SQLAlchemy
transaction; callers own the final commit/rollback boundary.
"""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation

from db_config import db
from models.produccion import (
    AsignacionPersonalProcesoV5,
    AvanceElementoProcesoV5,
    ComponenteOT,
    EventoProduccion,
    IncidenciaProduccion,
    PackingList,
    PersonalProduccion,
    SesionPersonalProceso,
)


class ProductionExecutionError(ValueError):
    """An execution command violates the V5 state contract."""


def _utc_now():
    return datetime.now(timezone.utc)


def _amount(value):
    try:
        return Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ProductionExecutionError('La cantidad debe ser numérica.') from exc


def _integer_amount(value):
    number = _amount(value)
    if number != number.to_integral_value():
        raise ProductionExecutionError(
            'La ejecución actual requiere cantidades enteras.'
        )
    return int(number)


def _actor_name(name):
    normalized = str(name or '').strip()
    if not normalized:
        raise ProductionExecutionError('El nombre snapshot del actor es obligatorio.')
    return normalized


class ProductionExecutionService:
    ACTIVE_ASSIGNMENT_STATES = {'PENDIENTE', 'ACTIVA'}
    NON_TERMINAL_SESSION_STATES = {'ABIERTA', 'PAUSADA'}

    @staticmethod
    def _progress(progress_id):
        progress = db.session.get(AvanceElementoProcesoV5, progress_id)
        if progress is None:
            raise ProductionExecutionError('El avance no existe.')
        return progress

    @staticmethod
    def _assignment(assignment_id):
        assignment = db.session.get(AsignacionPersonalProcesoV5, assignment_id)
        if assignment is None:
            raise ProductionExecutionError('La asignación no existe.')
        return assignment

    @staticmethod
    def _ot_id(progress):
        component = db.session.get(ComponenteOT, progress.componente_id)
        packing = db.session.get(PackingList, component.pl_id) if component else None
        if packing is None:
            raise ProductionExecutionError('No se pudo resolver la OT del avance.')
        return packing.ot_id

    @staticmethod
    def _existing_event(idempotency_key):
        return EventoProduccion.query.filter_by(
            idempotency_key=idempotency_key
        ).one_or_none()

    @staticmethod
    def _create_event(
        progress,
        event_type,
        idempotency_key,
        actor_name,
        *,
        user_id=None,
        assignment_id=None,
        session_id=None,
        quantity_delta=None,
        reason=None,
        payload=None,
    ):
        event = EventoProduccion(
            ot_id=ProductionExecutionService._ot_id(progress),
            avance_id=progress.id,
            asignacion_id=assignment_id,
            sesion_id=session_id,
            tipo_evento=event_type,
            cantidad_delta=quantity_delta,
            motivo=reason,
            payload_json=payload or {},
            usuario_id=user_id,
            actor_nombre=_actor_name(actor_name),
            idempotency_key=str(idempotency_key),
            fecha_hora=_utc_now(),
        )
        db.session.add(event)
        db.session.flush()
        return event

    @staticmethod
    def assign(progress_id, personnel_id, role, user_id=None, activate=True):
        progress = ProductionExecutionService._progress(progress_id)
        if db.session.get(PersonalProduccion, personnel_id) is None:
            raise ProductionExecutionError('La persona no existe.')
        role = str(role).upper()
        if role not in {'RESPONSABLE', 'APOYO'}:
            raise ProductionExecutionError('Rol de trabajo inválido.')
        existing = AsignacionPersonalProcesoV5.query.filter(
            AsignacionPersonalProcesoV5.avance_id == progress.id,
            AsignacionPersonalProcesoV5.personal_id == personnel_id,
            AsignacionPersonalProcesoV5.estado.in_(
                ProductionExecutionService.ACTIVE_ASSIGNMENT_STATES
            ),
        ).one_or_none()
        if existing:
            raise ProductionExecutionError('La persona ya tiene una asignación activa.')
        assignment = AsignacionPersonalProcesoV5(
            avance_id=progress.id,
            personal_id=personnel_id,
            asignado_por_id=user_id,
            rol_trabajo=role,
            estado='ACTIVA' if activate else 'PENDIENTE',
            vigente_desde=_utc_now() if activate else None,
        )
        db.session.add(assignment)
        db.session.flush()
        return assignment

    @staticmethod
    def finish_assignment(assignment_id, cancel=False):
        assignment = ProductionExecutionService._assignment(assignment_id)
        if assignment.estado not in ProductionExecutionService.ACTIVE_ASSIGNMENT_STATES:
            raise ProductionExecutionError('La asignación ya es terminal.')
        assignment.estado = 'CANCELADA' if cancel else 'COMPLETADA'
        assignment.vigente_hasta = _utc_now()
        db.session.flush()
        return assignment

    @staticmethod
    def open_session(
        assignment_id,
        idempotency_key,
        actor_name,
        *,
        user_id=None,
        shift=None,
        observation=None,
    ):
        assignment = ProductionExecutionService._assignment(assignment_id)
        if assignment.estado != 'ACTIVA':
            raise ProductionExecutionError('La asignación debe estar activa.')
        existing_event = ProductionExecutionService._existing_event(idempotency_key)
        if existing_event:
            return db.session.get(SesionPersonalProceso, existing_event.sesion_id)
        active = SesionPersonalProceso.query.filter(
            SesionPersonalProceso.asignacion_id == assignment.id,
            SesionPersonalProceso.estado.in_(
                ProductionExecutionService.NON_TERMINAL_SESSION_STATES
            ),
        ).one_or_none()
        if active:
            raise ProductionExecutionError('La asignación ya tiene una sesión activa.')
        progress = ProductionExecutionService._progress(assignment.avance_id)
        if progress.estado in {'COMPLETADO', 'OMITIDO', 'BLOQUEADO'}:
            raise ProductionExecutionError('El paso no admite una nueva sesión.')
        session = SesionPersonalProceso(
            asignacion_id=assignment.id,
            estado='ABIERTA',
            inicio=_utc_now(),
            turno=shift,
            observacion=observation,
            registrado_por_id=user_id,
        )
        db.session.add(session)
        db.session.flush()
        progress.estado = 'EN_EJECUCION'
        ProductionExecutionService._create_event(
            progress,
            'PROCESS_STARTED',
            idempotency_key,
            actor_name,
            user_id=user_id,
            assignment_id=assignment.id,
            session_id=session.id,
        )
        return session

    @staticmethod
    def pause_session(session_id, idempotency_key, actor_name, user_id=None, reason=None):
        session = db.session.get(SesionPersonalProceso, session_id)
        if session is None or session.estado != 'ABIERTA':
            raise ProductionExecutionError('Solo una sesión abierta puede pausarse.')
        existing = ProductionExecutionService._existing_event(idempotency_key)
        if existing:
            return session
        assignment = ProductionExecutionService._assignment(session.asignacion_id)
        progress = ProductionExecutionService._progress(assignment.avance_id)
        if progress.estado == 'COMPLETADO':
            raise ProductionExecutionError('Un paso completado no puede pausarse.')
        session.estado = 'PAUSADA'
        progress.estado = 'PAUSADO'
        ProductionExecutionService._create_event(
            progress,
            'PROCESS_PAUSED',
            idempotency_key,
            actor_name,
            user_id=user_id,
            assignment_id=assignment.id,
            session_id=session.id,
            reason=reason,
        )
        return session

    @staticmethod
    def resume_session(session_id, idempotency_key, actor_name, user_id=None):
        session = db.session.get(SesionPersonalProceso, session_id)
        if session is None or session.estado != 'PAUSADA':
            raise ProductionExecutionError('Solo una sesión pausada puede reanudarse.')
        existing = ProductionExecutionService._existing_event(idempotency_key)
        if existing:
            return session
        assignment = ProductionExecutionService._assignment(session.asignacion_id)
        progress = ProductionExecutionService._progress(assignment.avance_id)
        if progress.estado == 'COMPLETADO':
            raise ProductionExecutionError('Un paso completado no puede reanudarse.')
        session.estado = 'ABIERTA'
        progress.estado = 'EN_EJECUCION'
        ProductionExecutionService._create_event(
            progress,
            'PROCESS_RESUMED',
            idempotency_key,
            actor_name,
            user_id=user_id,
            assignment_id=assignment.id,
            session_id=session.id,
        )
        return session

    @staticmethod
    def close_session(session_id, observation=None):
        session = db.session.get(SesionPersonalProceso, session_id)
        if session is None or session.estado not in {'ABIERTA', 'PAUSADA'}:
            raise ProductionExecutionError('La sesión ya es terminal.')
        assignment = ProductionExecutionService._assignment(session.asignacion_id)
        progress = ProductionExecutionService._progress(assignment.avance_id)
        session.estado = 'CERRADA'
        session.fin = _utc_now()
        if observation:
            session.observacion = observation
        if progress.estado != 'COMPLETADO':
            progress.estado = 'PAUSADO'
        db.session.flush()
        return session

    @staticmethod
    def annul_session(session_id, reason):
        session = db.session.get(SesionPersonalProceso, session_id)
        if session is None or session.estado in {'CERRADA', 'ANULADA'}:
            raise ProductionExecutionError('La sesión ya es terminal.')
        if not str(reason or '').strip():
            raise ProductionExecutionError('La anulación exige motivo.')
        assignment = ProductionExecutionService._assignment(session.asignacion_id)
        progress = ProductionExecutionService._progress(assignment.avance_id)
        session.estado = 'ANULADA'
        session.fin = _utc_now()
        session.observacion = str(reason).strip()
        if progress.estado != 'COMPLETADO':
            progress.estado = 'LISTO'
        db.session.flush()
        return session

    @staticmethod
    def record_progress(
        progress_id,
        quantity_delta,
        idempotency_key,
        actor_name,
        *,
        user_id=None,
        assignment_id=None,
        session_id=None,
    ):
        existing = ProductionExecutionService._existing_event(idempotency_key)
        if existing:
            return existing
        delta = _integer_amount(quantity_delta)
        if delta <= 0:
            raise ProductionExecutionError('El avance normal exige un delta positivo.')
        progress = ProductionExecutionService._progress(progress_id)
        if progress.estado in {'COMPLETADO', 'OMITIDO', 'BLOQUEADO'}:
            raise ProductionExecutionError('El paso no admite avance.')
        if session_id is not None:
            session = db.session.get(SesionPersonalProceso, session_id)
            if session is None or session.estado != 'ABIERTA':
                raise ProductionExecutionError('La sesión debe estar abierta.')
        component = db.session.get(ComponenteOT, progress.componente_id)
        before = _integer_amount(progress.cantidad_completada or 0)
        after = before + delta
        if component is None or after > _integer_amount(component.cantidad):
            raise ProductionExecutionError('El avance supera la cantidad requerida.')
        progress.cantidad_completada = after
        progress.estado = 'EN_EJECUCION'
        return ProductionExecutionService._create_event(
            progress,
            'PRODUCTION_PROGRESS_RECORDED',
            idempotency_key,
            actor_name,
            user_id=user_id,
            assignment_id=assignment_id,
            session_id=session_id,
            quantity_delta=Decimal(delta),
            payload={'before': float(before), 'after': float(after)},
        )

    @staticmethod
    def adjust_progress(
        progress_id,
        new_quantity,
        reason,
        idempotency_key,
        actor_name,
        user_id=None,
    ):
        existing = ProductionExecutionService._existing_event(idempotency_key)
        if existing:
            return existing
        if not str(reason or '').strip():
            raise ProductionExecutionError('El ajuste exige motivo.')
        progress = ProductionExecutionService._progress(progress_id)
        component = db.session.get(ComponenteOT, progress.componente_id)
        before = _integer_amount(progress.cantidad_completada or 0)
        after = _integer_amount(new_quantity)
        if after < 0 or component is None or after > _integer_amount(component.cantidad):
            raise ProductionExecutionError('Cantidad ajustada fuera de rango.')
        progress.cantidad_completada = after
        progress.estado = (
            'COMPLETADO' if after == _integer_amount(component.cantidad)
            else ('EN_EJECUCION' if after > 0 else 'PENDIENTE')
        )
        return ProductionExecutionService._create_event(
            progress,
            'PRODUCTION_ADJUSTED',
            idempotency_key,
            actor_name,
            user_id=user_id,
            quantity_delta=Decimal(after - before),
            reason=str(reason).strip(),
            payload={'before': float(before), 'after': float(after)},
        )

    @staticmethod
    def complete_process(
        progress_id,
        idempotency_key,
        actor_name,
        *,
        user_id=None,
        assignment_id=None,
        session_id=None,
    ):
        existing = ProductionExecutionService._existing_event(idempotency_key)
        if existing:
            return existing
        progress = ProductionExecutionService._progress(progress_id)
        component = db.session.get(ComponenteOT, progress.componente_id)
        if component is None or _integer_amount(
            progress.cantidad_completada or 0
        ) < _integer_amount(component.cantidad):
            raise ProductionExecutionError('No se completó la cantidad requerida.')
        if session_id is not None:
            session = db.session.get(SesionPersonalProceso, session_id)
            if session is None or session.estado not in {'ABIERTA', 'PAUSADA'}:
                raise ProductionExecutionError('La sesión no permite finalizar.')
            session.estado = 'CERRADA'
            session.fin = _utc_now()
        progress.estado = 'COMPLETADO'
        return ProductionExecutionService._create_event(
            progress,
            'PROCESS_COMPLETED',
            idempotency_key,
            actor_name,
            user_id=user_id,
            assignment_id=assignment_id,
            session_id=session_id,
        )


class ProductionIncidentService:
    """Incident lifecycle independent from work-order blocks."""

    @staticmethod
    def create(
        ot_id,
        incident_type,
        severity,
        description,
        reporter_name,
        *,
        reporter_id=None,
        component_id=None,
        progress_id=None,
    ):
        severity = str(severity).upper()
        if severity not in {'BAJA', 'MEDIA', 'ALTA', 'CRITICA'}:
            raise ProductionExecutionError('Severidad inválida.')
        if not str(description or '').strip():
            raise ProductionExecutionError('La incidencia exige descripción.')
        incident = IncidenciaProduccion(
            ot_id=ot_id,
            componente_id=component_id,
            avance_id=progress_id,
            tipo=str(incident_type),
            severidad=severity,
            estado='ABIERTA',
            descripcion=str(description).strip(),
            reportada_por_id=reporter_id,
            reportada_por_nombre=_actor_name(reporter_name),
        )
        db.session.add(incident)
        db.session.flush()
        return incident

    @staticmethod
    def review(incident_id):
        incident = db.session.get(IncidenciaProduccion, incident_id)
        if incident is None or incident.estado != 'ABIERTA':
            raise ProductionExecutionError('La incidencia no puede revisarse.')
        incident.estado = 'EN_REVISION'
        db.session.flush()
        return incident

    @staticmethod
    def resolve(incident_id, resolution, resolver_name, resolver_id=None, cancel=False):
        incident = db.session.get(IncidenciaProduccion, incident_id)
        if incident is None or incident.estado not in {'ABIERTA', 'EN_REVISION'}:
            raise ProductionExecutionError('La incidencia ya es terminal.')
        if not str(resolution or '').strip():
            raise ProductionExecutionError('La resolución exige detalle.')
        incident.estado = 'CANCELADA' if cancel else 'RESUELTA'
        incident.resolucion = str(resolution).strip()
        incident.resuelta_por_id = resolver_id
        incident.resuelta_por_nombre = _actor_name(resolver_name)
        incident.fecha_resolucion = _utc_now()
        db.session.flush()
        return incident
