"""Atomic V5 production execution operations.

The normalized progress row remains the aggregate.  Every business operation
that changes it also appends its explanatory event in the same SQLAlchemy
transaction; callers own the final commit/rollback boundary.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from contextvars import ContextVar
from functools import wraps
from hashlib import sha256
from inspect import signature
import json

from sqlalchemy import select

from db_config import db
from utils.plant_time import plant_day
from utils.schema_capabilities import get_schema_capabilities
from models.catalogo_ot import CatalogoOT
from models.usuario import Usuario
from services.production_lifecycle import is_closed_state, lifecycle_state
from services.production_progress import component_progress_integrity
from models.produccion import (
    AsignacionPersonalProcesoV5,
    AvanceElementoProcesoV5,
    BitacoraOT,
    ComponenteOT,
    EventoProduccion,
    IncidenciaProduccion,
    PackingList,
    PersonalProduccion,
    ProcesoProduccionV5,
    SesionPersonalProceso,
)


class ProductionExecutionError(ValueError):
    """An execution command violates the V5 state contract."""


_command_context = ContextVar('production_command', default=None)


def execution_command(target, *, returns_session=False):
    """Serialize the aggregate and bind a retry key to the exact command/actor.

    Uses the existing append-only event, not a second command/audit store.
    The caller must roll back any failure (including a concurrent unique-key race).
    """
    def decorate(command):
        contract = signature(command)

        @wraps(command)
        def execute(*args, **kwargs):
            bound = contract.bind(*args, **kwargs)
            bound.apply_defaults()
            values = bound.arguments
            key = values['idempotency_key']
            if not isinstance(key, str) or not key.strip() or len(key) > 160:
                raise ProductionExecutionError('La clave de reintento es obligatoria (máximo 160).')
            _actor_name(values['actor_name'])
            fingerprint = {
                'name': command.__name__,
                'digest': sha256(json.dumps(values, sort_keys=True, default=str).encode()).hexdigest(),
            }
            progress_id = values.get('progress_id')
            if target == 'assignment':
                assignment = ProductionExecutionService._assignment(values['assignment_id'])
                progress_id = assignment.avance_id
            elif target == 'session':
                session = db.session.get(SesionPersonalProceso, values['session_id'])
                if session is None:
                    raise ProductionExecutionError('La sesión no existe.')
                progress_id = ProductionExecutionService._assignment(session.asignacion_id).avance_id
            progress = ProductionExecutionService._progress(progress_id, lock=True)
            if target == 'assignment':
                db.session.refresh(assignment)
            elif target == 'session':
                db.session.refresh(session)
            existing = ProductionExecutionService._existing_event(key)
            if existing:
                if existing.avance_id != progress.id or existing.payload_json.get('_command') != fingerprint:
                    raise ProductionExecutionError('La clave de reintento ya pertenece a otra solicitud.')
                return db.session.get(SesionPersonalProceso, existing.sesion_id) if returns_session else existing
            ProductionExecutionService._assert_operable(progress)
            token = _command_context.set(fingerprint)
            try:
                return command(*args, **kwargs)
            finally:
                _command_context.reset(token)
        return execute
    return decorate


def _utc_now():
    return datetime.now(timezone.utc)


def _stamp_started(progress, instant=None):
    """Fecha el inicio real del paso la primera vez que hay trabajo.

    Los comandos en vivo no escribían estas dos columnas: sólo lo hacía la
    captura retrospectiva. Un paso ejecutado desde la SPA quedaba con
    ``fecha_inicio`` y ``fecha_fin`` en NULL, así que «cuándo empezó
    realmente» no tenía respuesta para nada registrado en el momento, y la
    adherencia al plan y la duración real eran incalculables.

    Nunca se pisa un valor existente: si alguien ya declaró el día, el evento
    en vivo no lo corrige.
    """
    if progress.fecha_inicio is None:
        progress.fecha_inicio = plant_day(instant)
        _stamp_origin(progress, 'DERIVADA')


def _stamp_finished(progress, instant=None):
    """Fecha el término real cuando el paso queda completo."""
    progress.fecha_fin = plant_day(instant)
    _stamp_origin(progress, 'DERIVADA')


def _stamp_origin(progress, origin):
    """De dónde salió la fecha, si el esquema puede guardarlo.

    Nunca degrada una fecha declarada: si alguien indicó el día, el evento en
    vivo no lo convierte en derivado.
    """
    if not get_schema_capabilities().supports_work_date_origin:
        return
    if getattr(progress, 'origen_fecha', None) != 'DECLARADA':
        progress.origen_fecha = origin


def _amount(value):
    try:
        result = Decimal(str(value))
        if not result.is_finite():
            raise ValueError('non-finite')
        return result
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


def _real_date(value, field_name):
    if value is None or value == '':
        return None
    if isinstance(value, datetime) or not isinstance(value, date):
        raise ProductionExecutionError(
            f'{field_name} debe conservar granularidad de fecha sin hora.'
        )
    return value


class ProductionExecutionService:
    ACTIVE_ASSIGNMENT_STATES = {'PENDIENTE', 'ACTIVA'}
    NON_TERMINAL_SESSION_STATES = {'ABIERTA', 'PAUSADA'}
    LEGACY_PROCESS_FIELDS = {
        'hab': 'hab_real',
        'arm': 'arm_real',
        'sol': 'sol_real',
        'lim': 'lim_real',
        'lib': 'lib_real',
        'gal': 'gal_real',
        'are': 'are_real',
        'pin': 'pin_real',
        'des': 'des_real',
    }

    @staticmethod
    def _progress(progress_id, *, lock=False):
        if lock:
            # Same lock order as manual OT completion and HTTP scope writes.
            from services.production_lifecycle import lock_order
            reference = db.session.get(AvanceElementoProcesoV5, progress_id)
            if reference is not None:
                lock_order(ProductionExecutionService._ot_id(reference))
            progress = db.session.execute(
                select(AvanceElementoProcesoV5)
                .where(AvanceElementoProcesoV5.id == progress_id)
                .with_for_update()
                .execution_options(populate_existing=True)
            ).scalar_one_or_none()
        else:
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
    def _assert_operable(progress):
        component = db.session.get(ComponenteOT, progress.componente_id)
        packing = db.session.get(PackingList, component.pl_id) if component else None
        order = db.session.get(CatalogoOT, packing.ot_id) if packing else None
        if order is None or order.archivado or packing.archivado:
            raise ProductionExecutionError('La OT o Packing List no está disponible.')
        if is_closed_state(lifecycle_state(order.item)):
            raise ProductionExecutionError('La OT no admite ejecución en su estado operativo actual.')
        if not progress.aplica or str(component.categoria or 'FABRICACION').upper() != 'FABRICACION':
            raise ProductionExecutionError('El avance no pertenece al alcance de fabricación aplicable.')

    @staticmethod
    def _linked_session(progress, assignment_id, session_id, allowed_states):
        session = db.session.get(SesionPersonalProceso, session_id) if session_id is not None else None
        if session_id is not None and (session is None or session.estado not in allowed_states):
            raise ProductionExecutionError('La sesión no permite esta operación.')
        if session is not None:
            if assignment_id is not None and assignment_id != session.asignacion_id:
                raise ProductionExecutionError('La sesión no pertenece a la asignación.')
            assignment_id = session.asignacion_id
        if assignment_id is not None:
            assignment = ProductionExecutionService._assignment(assignment_id)
            if assignment.avance_id != progress.id or assignment.estado != 'ACTIVA':
                raise ProductionExecutionError('La asignación no pertenece al avance o no está activa.')
        return assignment_id, session

    @staticmethod
    def _sync_quantity(progress, user_id):
        component = db.session.get(ComponenteOT, progress.componente_id)
        process = db.session.get(ProcesoProduccionV5, progress.proceso_id)
        field = ProductionExecutionService.LEGACY_PROCESS_FIELDS.get(str(process.codigo).lower())
        if field:
            setattr(component, field, progress.cantidad_completada)
        progress.actualizado_por_id = user_id
        progress.fecha_actualizacion = _utc_now()

    @staticmethod
    def _enforce_precedence(progress, new_quantity):
        """Keep every fabrication quantity monotone along the route.

        Work may overlap, but a later process can never exceed an earlier one.
        Missing applicable rows are zero, not an escape hatch. Quality release
        and dispatch remain separate gates and do not participate here.
        """
        component = db.session.get(ComponenteOT, progress.componente_id)
        if component is None:
            raise ProductionExecutionError('El componente no existe.')
        process = db.session.get(ProcesoProduccionV5, progress.proceso_id)
        current_code = str(getattr(process, 'codigo', '') or '').casefold()
        if current_code in {'lib', 'des'}:
            return

        rows = (
            AvanceElementoProcesoV5.query
            .filter_by(componente_id=component.id, aplica=True)
            .order_by(AvanceElementoProcesoV5.orden, AvanceElementoProcesoV5.id)
            .all()
        )
        by_code = {}
        explicit_order = []
        for row in rows:
            row_process = db.session.get(ProcesoProduccionV5, row.proceso_id)
            code = str(getattr(row_process, 'codigo', '') or '').casefold()
            if not code:
                continue
            by_code[code] = row
            if (
                code not in {'lib', 'des'}
                and bool(getattr(row_process, 'cuenta_avance_fisico', True))
            ):
                explicit_order.append(code)

        integrity = component_progress_integrity(component)
        expected = [
            code for code in integrity['expected_processes']
            if code not in {'lib', 'des'}
        ]
        if integrity['mode'] == 'NORMALIZED' and not integrity['calculable']:
            # Older normalized records may point to a draft/version while the
            # capability cache is unavailable. Their explicit ordered rows
            # still provide a safe monotone sequence; the read model reports
            # the missing route so it can be repaired without halting work.
            expected = explicit_order
        if current_code not in expected:
            raise ProductionExecutionError(
                'El proceso no pertenece a la ruta física vigente del elemento.'
            )

        target = _integer_amount(new_quantity)
        position = expected.index(current_code)
        for code in expected[:position]:
            previous = by_code.get(code)
            completed = _integer_amount(
                previous.cantidad_completada or 0
            ) if previous is not None else 0
            if completed < target:
                raise ProductionExecutionError(
                    f'El proceso anterior {code.upper()} registra {completed}; '
                    f'no puede avanzarse {current_code.upper()} a {target}.'
                )
        for code in expected[position + 1:]:
            later = by_code.get(code)
            completed = _integer_amount(
                later.cantidad_completada or 0
            ) if later is not None else 0
            if completed > target:
                raise ProductionExecutionError(
                    f'El proceso posterior {code.upper()} ya registra {completed}; '
                    f'{current_code.upper()} no puede reducirse a {target}.'
                )

    @staticmethod
    def _assert_not_below_structures(progress, new_quantity):
        """Un ajuste no deja la fila por debajo de lo atribuido a estructuras.

        La fila es el total; las líneas de lote dicen qué parte es de cada
        estructura. Bajar el total por debajo de esa suma dejaría estructuras
        con avance que la fila ya no tiene: primero se anula el lote.
        """
        if not getattr(get_schema_capabilities(), 'supports_structure_batches', False):
            return
        from sqlalchemy import func
        from models.alcance_ot import AvanceLoteLinea
        attributed = db.session.query(
            func.coalesce(func.sum(AvanceLoteLinea.cantidad), 0)
        ).filter(AvanceLoteLinea.avance_id == progress.id).scalar()
        attributed = _integer_amount(attributed or 0)
        if new_quantity < attributed:
            raise ProductionExecutionError(
                f'{attributed} unidades de esta fila están atribuidas a estructuras; '
                'anula el lote correspondiente antes de bajar el avance a '
                f'{new_quantity}.'
            )

    @staticmethod
    def _has_sessions(progress_id, states):
        return SesionPersonalProceso.query.join(
            AsignacionPersonalProcesoV5,
            SesionPersonalProceso.asignacion_id == AsignacionPersonalProcesoV5.id,
        ).filter(AsignacionPersonalProcesoV5.avance_id == progress_id,
                 SesionPersonalProceso.estado.in_(states)).first() is not None

    @staticmethod
    def _audit(progress, message, user_id=None):
        user = db.session.get(Usuario, user_id) if user_id else None
        db.session.add(BitacoraOT(
            ot_id=ProductionExecutionService._ot_id(progress),
            usuario_id=user_id, usuario_nombre=user.nombre if user else None,
            tipo='production_execution', mensaje=message,
        ))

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
            payload_json={**(payload or {}), **({'_command': _command_context.get()} if _command_context.get() else {})},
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
        progress = ProductionExecutionService._progress(progress_id, lock=True)
        ProductionExecutionService._assert_operable(progress)
        person = db.session.get(PersonalProduccion, personnel_id)
        if person is None:
            raise ProductionExecutionError('La persona no existe.')
        if not person.activo:
            raise ProductionExecutionError(
                'No se puede crear una asignación para personal inactivo.'
            )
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
        if role == 'RESPONSABLE':
            current_responsible = AsignacionPersonalProcesoV5.query.filter(
                AsignacionPersonalProcesoV5.avance_id == progress.id,
                AsignacionPersonalProcesoV5.rol_trabajo == 'RESPONSABLE',
                AsignacionPersonalProcesoV5.estado.in_(
                    ProductionExecutionService.ACTIVE_ASSIGNMENT_STATES
                ),
            ).first()
            if current_responsible is not None:
                raise ProductionExecutionError(
                    'El proceso ya tiene un responsable operativo actual.'
                )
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
        ProductionExecutionService._audit(progress, f'Asignación {assignment.id}: {person.nombre}, {role}, avance {progress.id}.', user_id)
        return assignment

    @staticmethod
    def _assignment_snapshot(assignments):
        return [
            {
                'assignment_id': assignment.id,
                'personnel_id': assignment.personal_id,
                'role': assignment.rol_trabajo,
                'state': assignment.estado,
                'valid_from': (
                    assignment.vigente_desde.isoformat()
                    if assignment.vigente_desde else None
                ),
                'valid_until': (
                    assignment.vigente_hasta.isoformat()
                    if assignment.vigente_hasta else None
                ),
            }
            for assignment in sorted(assignments, key=lambda item: item.id)
        ]

    @staticmethod
    def _sync_current_team(
        progress,
        responsible_personnel_id,
        support_personnel_ids,
        user_id,
        registered_at,
    ):
        support_ids = {int(personnel_id) for personnel_id in support_personnel_ids}
        responsible_id = (
            int(responsible_personnel_id)
            if responsible_personnel_id is not None else None
        )
        if responsible_id is not None and responsible_id in support_ids:
            raise ProductionExecutionError(
                'La misma persona no puede ser responsable y apoyo del mismo proceso.'
            )

        desired_roles = {personnel_id: 'APOYO' for personnel_id in support_ids}
        if responsible_id is not None:
            desired_roles[responsible_id] = 'RESPONSABLE'

        current = list(db.session.execute(
            select(AsignacionPersonalProcesoV5)
            .where(
                AsignacionPersonalProcesoV5.avance_id == progress.id,
                AsignacionPersonalProcesoV5.estado.in_(
                    ProductionExecutionService.ACTIVE_ASSIGNMENT_STATES
                ),
            )
            .with_for_update()
        ).scalars())
        by_person = {assignment.personal_id: assignment for assignment in current}

        for personnel_id, role in desired_roles.items():
            existing = by_person.get(personnel_id)
            if existing is not None and existing.rol_trabajo == role:
                continue
            person = db.session.get(PersonalProduccion, personnel_id)
            if person is None:
                raise ProductionExecutionError('Una persona seleccionada no existe.')
            if not person.activo:
                raise ProductionExecutionError(
                    'No se puede crear una asignación para personal inactivo.'
                )

        ended = []
        for assignment in current:
            desired_role = desired_roles.get(assignment.personal_id)
            if desired_role == assignment.rol_trabajo:
                continue
            if SesionPersonalProceso.query.filter(
                SesionPersonalProceso.asignacion_id == assignment.id,
                SesionPersonalProceso.estado.in_({'ABIERTA', 'PAUSADA'}),
            ).first():
                raise ProductionExecutionError('Cierra la sesión antes de reemplazar la asignación.')
            assignment.estado = 'CANCELADA'
            assignment.vigente_hasta = registered_at
            ended.append(assignment.id)

        db.session.flush()

        created = []
        for personnel_id, role in desired_roles.items():
            existing = by_person.get(personnel_id)
            if existing is not None and existing.rol_trabajo == role:
                continue
            assignment = ProductionExecutionService.assign(
                progress.id,
                personnel_id,
                role,
                user_id=user_id,
                activate=True,
            )
            created.append(assignment.id)

        active = list(AsignacionPersonalProcesoV5.query.filter(
            AsignacionPersonalProcesoV5.avance_id == progress.id,
            AsignacionPersonalProcesoV5.estado.in_(
                ProductionExecutionService.ACTIVE_ASSIGNMENT_STATES
            ),
        ).all())
        responsible_count = sum(
            assignment.rol_trabajo == 'RESPONSABLE' for assignment in active
        )
        if responsible_count > 1:
            raise ProductionExecutionError(
                'El proceso no puede tener dos responsables operativos actuales.'
            )
        return active, {'created': created, 'ended': ended}

    @staticmethod
    @execution_command('progress')
    def capture_retrospective_execution(
        progress_id,
        completed_quantity,
        real_start,
        real_end,
        responsible_personnel_id,
        support_personnel_ids,
        idempotency_key,
        actor_name,
        *,
        user_id=None,
        observation=None,
    ):
        """Capture a past process fact now without inventing sessions/events.

        Real dates remain SQL DATE values.  The append-only event timestamp is
        the registration time; the past dates are evidence inside its payload.
        Callers own commit/rollback so progress, team and event stay atomic.
        """
        existing = ProductionExecutionService._existing_event(idempotency_key)
        if existing:
            return existing

        progress = db.session.execute(
            select(AvanceElementoProcesoV5)
            .where(AvanceElementoProcesoV5.id == progress_id)
            .with_for_update()
        ).scalar_one_or_none()
        if progress is None:
            raise ProductionExecutionError('El avance no existe.')
        if progress.estado in {'OMITIDO', 'BLOQUEADO'}:
            raise ProductionExecutionError(
                'El estado actual no permite captura retrospectiva.'
            )
        if ProductionExecutionService._has_sessions(progress.id, {'ABIERTA', 'PAUSADA'}):
            raise ProductionExecutionError('Cierra las sesiones antes de registrar una retrospectiva.')
        component = db.session.get(ComponenteOT, progress.componente_id)
        if component is None:
            raise ProductionExecutionError('El componente no existe.')

        quantity = _integer_amount(completed_quantity)
        required_quantity = _integer_amount(component.cantidad)
        if quantity < 0 or quantity > required_quantity:
            raise ProductionExecutionError('Cantidad completada fuera de rango.')
        ProductionExecutionService._assert_not_below_structures(progress, quantity)
        start_date = _real_date(real_start, 'La fecha real de inicio')
        end_date = _real_date(real_end, 'La fecha real de término')
        if start_date and end_date and end_date < start_date:
            raise ProductionExecutionError(
                'La fecha real de término no puede preceder al inicio.'
            )
        if end_date and quantity < required_quantity:
            raise ProductionExecutionError(
                'Para registrar término real debe completarse la cantidad requerida.'
            )
        ProductionExecutionService._enforce_precedence(progress, quantity)

        historical_assignments = list(
            AsignacionPersonalProcesoV5.query.filter_by(
                avance_id=progress.id
            ).all()
        )
        before = {
            'completed_quantity': _integer_amount(
                progress.cantidad_completada or 0
            ),
            'real_start': (
                progress.fecha_inicio.isoformat() if progress.fecha_inicio else None
            ),
            'real_end': (
                progress.fecha_fin.isoformat() if progress.fecha_fin else None
            ),
            'state': progress.estado,
            'assignments': ProductionExecutionService._assignment_snapshot(
                historical_assignments
            ),
        }

        registered_at = _utc_now()
        active_assignments, assignment_changes = (
            ProductionExecutionService._sync_current_team(
                progress,
                responsible_personnel_id,
                support_personnel_ids or [],
                user_id,
                registered_at,
            )
        )
        progress.cantidad_completada = quantity
        progress.fecha_inicio = start_date
        progress.fecha_fin = end_date
        if start_date is not None or end_date is not None:
            _stamp_origin(progress, 'DECLARADA')
        progress.actualizado_por_id = user_id
        progress.fecha_actualizacion = registered_at
        if required_quantity > 0 and quantity == required_quantity:
            progress.estado = 'COMPLETADO'
        elif quantity > 0 or start_date is not None:
            progress.estado = 'EN_EJECUCION'
        elif progress.estado not in {'PENDIENTE', 'LISTO'}:
            progress.estado = 'PENDIENTE'

        process = db.session.get(ProcesoProduccionV5, progress.proceso_id)
        process_code = str(process.codigo or '').lower() if process else ''
        legacy_field = ProductionExecutionService.LEGACY_PROCESS_FIELDS.get(
            process_code
        )
        if legacy_field:
            setattr(component, legacy_field, quantity)

        after = {
            'completed_quantity': quantity,
            'real_start': start_date.isoformat() if start_date else None,
            'real_end': end_date.isoformat() if end_date else None,
            'state': progress.estado,
            'assignments': ProductionExecutionService._assignment_snapshot(
                active_assignments
            ),
        }
        event = ProductionExecutionService._create_event(
            progress,
            'PRODUCTION_ADJUSTED',
            idempotency_key,
            actor_name,
            user_id=user_id,
            quantity_delta=Decimal(quantity - before['completed_quantity']),
            reason=(
                str(observation).strip()
                if str(observation or '').strip()
                else 'Registro retrospectivo manual de ejecución'
            ),
            payload={
                'entry_mode': 'RETROSPECTIVE_MANUAL',
                'registered_at': registered_at.isoformat(),
                'before': before,
                'after': after,
                'real_start': after['real_start'],
                'real_end': after['real_end'],
                'assignment_changes': assignment_changes,
                'retrospective_sessions_created': 0,
                'observation': str(observation or '').strip() or None,
            },
        )
        db.session.flush()
        return event

    @staticmethod
    def finish_assignment(assignment_id, cancel=False, user_id=None):
        assignment = ProductionExecutionService._assignment(assignment_id)
        ProductionExecutionService._progress(assignment.avance_id, lock=True)
        if SesionPersonalProceso.query.filter(
            SesionPersonalProceso.asignacion_id == assignment.id,
            SesionPersonalProceso.estado.in_({'ABIERTA', 'PAUSADA'}),
        ).first():
            raise ProductionExecutionError('Cierra la sesión antes de finalizar la asignación.')
        if assignment.estado not in ProductionExecutionService.ACTIVE_ASSIGNMENT_STATES:
            raise ProductionExecutionError('La asignación ya es terminal.')
        assignment.estado = 'CANCELADA' if cancel else 'COMPLETADA'
        assignment.vigente_hasta = _utc_now()
        ProductionExecutionService._audit(
            ProductionExecutionService._progress(assignment.avance_id),
            f'Asignación {assignment.id}: {assignment.estado}.', user_id,
        )
        db.session.flush()
        return assignment

    @staticmethod
    @execution_command('assignment', returns_session=True)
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
        _stamp_started(progress, session.inicio)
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
    @execution_command('session', returns_session=True)
    def pause_session(session_id, idempotency_key, actor_name, user_id=None, reason=None):
        session = db.session.get(SesionPersonalProceso, session_id)
        if session is None or session.estado != 'ABIERTA':
            raise ProductionExecutionError('Solo una sesión abierta puede pausarse.')
        existing = ProductionExecutionService._existing_event(idempotency_key)
        if existing:
            return session
        assignment = ProductionExecutionService._assignment(session.asignacion_id)
        progress = ProductionExecutionService._progress(assignment.avance_id)
        if progress.estado in {'COMPLETADO', 'OMITIDO', 'BLOQUEADO'}:
            raise ProductionExecutionError('Un paso completado no puede pausarse.')
        session.estado = 'PAUSADA'
        db.session.flush()
        progress.estado = 'EN_EJECUCION' if ProductionExecutionService._has_sessions(progress.id, {'ABIERTA'}) else 'PAUSADO'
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
    @execution_command('session', returns_session=True)
    def resume_session(session_id, idempotency_key, actor_name, user_id=None):
        session = db.session.get(SesionPersonalProceso, session_id)
        if session is None or session.estado != 'PAUSADA':
            raise ProductionExecutionError('Solo una sesión pausada puede reanudarse.')
        existing = ProductionExecutionService._existing_event(idempotency_key)
        if existing:
            return session
        assignment = ProductionExecutionService._assignment(session.asignacion_id)
        progress = ProductionExecutionService._progress(assignment.avance_id)
        if progress.estado in {'COMPLETADO', 'OMITIDO', 'BLOQUEADO'}:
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
    def close_session(session_id, observation=None, user_id=None):
        session = db.session.get(SesionPersonalProceso, session_id)
        if session is None or session.estado not in {'ABIERTA', 'PAUSADA'}:
            raise ProductionExecutionError('La sesión ya es terminal.')
        assignment = ProductionExecutionService._assignment(session.asignacion_id)
        progress = ProductionExecutionService._progress(assignment.avance_id, lock=True)
        session.estado = 'CERRADA'
        session.fin = _utc_now()
        if observation:
            session.observacion = observation
        db.session.flush()
        if progress.estado not in {'COMPLETADO', 'BLOQUEADO', 'OMITIDO'}:
            progress.estado = 'EN_EJECUCION' if ProductionExecutionService._has_sessions(progress.id, {'ABIERTA'}) else 'PAUSADO'
        ProductionExecutionService._audit(progress, f'Sesión {session.id} cerrada. {observation or ""}', user_id)
        return session

    @staticmethod
    def annul_session(session_id, reason, user_id=None):
        session = db.session.get(SesionPersonalProceso, session_id)
        if session is None or session.estado in {'CERRADA', 'ANULADA'}:
            raise ProductionExecutionError('La sesión ya es terminal.')
        if not str(reason or '').strip():
            raise ProductionExecutionError('La anulación exige motivo.')
        assignment = ProductionExecutionService._assignment(session.asignacion_id)
        progress = ProductionExecutionService._progress(assignment.avance_id, lock=True)
        session.estado = 'ANULADA'
        session.fin = _utc_now()
        session.observacion = str(reason).strip()
        db.session.flush()
        if progress.estado not in {'COMPLETADO', 'BLOQUEADO', 'OMITIDO'}:
            progress.estado = 'EN_EJECUCION' if ProductionExecutionService._has_sessions(progress.id, {'ABIERTA'}) else 'PAUSADO'
        ProductionExecutionService._audit(progress, f'Sesión {session.id} anulada: {reason}', user_id)
        return session

    @staticmethod
    @execution_command('progress')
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
        assignment_id, _ = ProductionExecutionService._linked_session(
            progress, assignment_id, session_id, {'ABIERTA'}
        )
        component = db.session.get(ComponenteOT, progress.componente_id)
        before = _integer_amount(progress.cantidad_completada or 0)
        after = before + delta
        if component is None or after > _integer_amount(component.cantidad):
            raise ProductionExecutionError('El avance supera la cantidad requerida.')
        ProductionExecutionService._enforce_precedence(progress, after)
        progress.cantidad_completada = after
        progress.estado = 'EN_EJECUCION'
        _stamp_started(progress)
        ProductionExecutionService._sync_quantity(progress, user_id)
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
    @execution_command('progress')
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
        if progress.estado in {'OMITIDO', 'BLOQUEADO'}:
            raise ProductionExecutionError('El paso no admite ajuste.')
        if ProductionExecutionService._has_sessions(progress.id, {'ABIERTA', 'PAUSADA'}):
            raise ProductionExecutionError('Cierra las sesiones antes de ajustar el avance.')
        component = db.session.get(ComponenteOT, progress.componente_id)
        before = _integer_amount(progress.cantidad_completada or 0)
        after = _integer_amount(new_quantity)
        if after < 0 or component is None or after > _integer_amount(component.cantidad):
            raise ProductionExecutionError('Cantidad ajustada fuera de rango.')
        ProductionExecutionService._assert_not_below_structures(progress, after)
        ProductionExecutionService._enforce_precedence(progress, after)
        progress.cantidad_completada = after
        progress.estado = (
            'COMPLETADO' if after == _integer_amount(component.cantidad)
            else ('EN_EJECUCION' if after > 0 else 'PENDIENTE')
        )
        if progress.estado != 'COMPLETADO':
            progress.fecha_fin = None
        ProductionExecutionService._sync_quantity(progress, user_id)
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
    @execution_command('progress')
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
        if progress.estado in {'COMPLETADO', 'OMITIDO', 'BLOQUEADO'}:
            raise ProductionExecutionError('El paso no admite finalización.')
        component = db.session.get(ComponenteOT, progress.componente_id)
        if component is None or _integer_amount(
            progress.cantidad_completada or 0
        ) < _integer_amount(component.cantidad):
            raise ProductionExecutionError('No se completó la cantidad requerida.')
        ProductionExecutionService._enforce_precedence(
            progress, progress.cantidad_completada or 0,
        )
        assignment_id, session = ProductionExecutionService._linked_session(
            progress, assignment_id, session_id, {'ABIERTA', 'PAUSADA'}
        )
        if session is not None:
            session.estado = 'CERRADA'
            session.fin = _utc_now()
        db.session.flush()
        if ProductionExecutionService._has_sessions(progress.id, {'ABIERTA', 'PAUSADA'}):
            raise ProductionExecutionError('Cierra las demás sesiones antes de finalizar el proceso.')
        progress.estado = 'COMPLETADO'
        _stamp_started(progress)
        _stamp_finished(progress, session.fin if session is not None else None)
        ProductionExecutionService._sync_quantity(progress, user_id)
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
        order = db.session.get(CatalogoOT, ot_id)
        if order is None or order.archivado:
            raise ProductionExecutionError('La OT no está disponible.')
        if not str(incident_type or '').strip():
            raise ProductionExecutionError('La incidencia exige tipo.')
        if progress_id is not None:
            progress = ProductionExecutionService._progress(progress_id)
            if ProductionExecutionService._ot_id(progress) != ot_id or (
                component_id is not None and component_id != progress.componente_id
            ):
                raise ProductionExecutionError('El avance no pertenece a la OT/componente de la incidencia.')
            component_id = progress.componente_id
        if component_id is not None:
            component = db.session.get(ComponenteOT, component_id)
            packing = db.session.get(PackingList, component.pl_id) if component else None
            if packing is None or packing.ot_id != ot_id:
                raise ProductionExecutionError('El componente no pertenece a la OT de la incidencia.')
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
