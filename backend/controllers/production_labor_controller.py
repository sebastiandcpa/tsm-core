"""API adapter for validated production tareo and labor configuration."""

import datetime
import re
import unicodedata

from flask import current_app, jsonify, request
from flask_login import current_user
from sqlalchemy import case
from sqlalchemy.exc import IntegrityError, OperationalError, ProgrammingError
from sqlalchemy.orm import selectinload

from db_config import db
from models.catalogo_ot import CatalogoOT, OTPlanificacion
from models.catalogo_ot import CatalogoOTV5
from models.produccion import (
    AvanceElementoProceso, ComponenteOT, PackingList, PersonalProduccion,
    ProcesoProduccion, PuestoProduccion, RegistroTareoProduccion,
)
from services import audit_trail
from services.process_plan import process_plan
from services.production_lifecycle import is_closed_state, lifecycle_state
from services.personnel_directory import (
    RecordNotFound, RecordReferenced, delete_person, delete_position,
    has_references, personnel_reference_map, personnel_references,
    position_reference_map, position_references,
)
from services.labor_reconciliation import daily_differences
from services.labor_operations import intervals_available
from services.photo_inbox import available as photo_inbox_available, enqueue_person, reconcile_person
from services.production_labor_intervals import register_interval, change_interval, daily_intervals, remove_unallocated
from utils.schema_capabilities import get_schema_capabilities
from services.production_labor_service import (
    COST_CENTERS, MONEY, ProductionLaborError, ProductionLaborService, daily_labor,
    decimal_input, integer_input, labor_metrics, order_labor_breakdown,
    work_date_input,
)


#: The tareo/positions surface is defined by revision 20260905_0027.  Until it
#: is applied, the ORM legitimately selects columns and joins a table that do
#: not exist yet.  That is a MISSING SCHEMA condition and must be reported as
#: such: swallowing it into the generic 409 made a pending migration look like
#: "ese personal ya está registrado", which is simply false.
SCHEMA_REQUIRED_REVISION = '20260905_0027'


def _schema_required_message():
    """Name the database that is actually missing the revision.

    The runtime and migration targets are configured independently, so a
    message that only says "esta base de datos" leaves the operator guessing
    which one it means.  The sanitized target removes that ambiguity; the
    password is never part of it.
    """
    try:
        from utils.database_settings import describe
        target = describe(str(db.engine.url.render_as_string(hide_password=True)))
    except Exception:
        target = None
    suffix = f' Base de datos en uso: {target}.' if target else ''
    return (
        'Personal de producción y Tareo requieren la revisión de base de datos '
        f'{SCHEMA_REQUIRED_REVISION}, que aún no está aplicada en la base de '
        f'datos que la aplicación está usando.{suffix}'
    )


def _is_missing_schema(error):
    """True when the database rejected the statement for a missing object."""
    if not isinstance(error, (ProgrammingError, OperationalError)):
        return False
    original = getattr(error, 'orig', None)
    # PostgreSQL: 42P01 undefined_table, 42703 undefined_column.
    pgcode = getattr(original, 'pgcode', None)
    if pgcode in {'42P01', '42703'}:
        return True
    text = str(original or error).lower()
    return (
        'undefinedtable' in text
        or 'undefinedcolumn' in text
        or 'no such table' in text
        or 'no such column' in text
        or ('does not exist' in text and ('column' in text or 'relation' in text))
    )


def _payload():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ProductionLaborError('Se requiere un objeto JSON.')
    return data


def _position_ids(value):
    if not isinstance(value, list) or any(type(item) is not int or item < 1 for item in value):
        raise ProductionLaborError('puestos_secundarios_ids debe ser una lista de identificadores.')
    if len(value) != len(set(value)):
        raise ProductionLaborError('puestos_secundarios_ids no puede contener duplicados.')
    return value


def _personnel_key(value):
    normalized = unicodedata.normalize('NFKD', value)
    normalized = ''.join(
        character for character in normalized
        if not unicodedata.combining(character)
    )
    return re.sub(r'\s+', ' ', normalized).strip().casefold()


#: Maintaining a person's CURRENT jornal/base hours is personnel setup, not
#: labor-cost analytics.  Administrator holds this; only Gerencia additionally
#: holds production.labor_cost.view for historical OT cost figures.
RATE_MANAGE = 'production.personnel.rate.manage'
COST_VIEW = 'production.labor_cost.view'


def _resolve_photos(person_id, actor_id):
    # The hours have already committed; integration failures cannot undo them.
    try:
        reconcile_person(person_id, actor_id=actor_id)
    except Exception as error:
        db.session.rollback()
        current_app.logger.warning('photo_inbox_labor_pending person=%s error_type=%s', person_id, type(error).__name__)


def _can_manage_rates():
    return current_user.has_permission(RATE_MANAGE)


def _can_see_personnel_rates():
    return _can_manage_rates() or current_user.has_permission(COST_VIEW)


def _identity_text(value, field, limit):
    """Texto corto de identidad; vacío se guarda como ausente, no como ''."""
    if value is None:
        return None
    if not isinstance(value, str) or len(value.strip()) > limit:
        raise ProductionLaborError(f'{field} admite hasta {limit} caracteres.')
    return value.strip() or None


def _configure_person(person, data, *, can_manage_cost):
    financial = {'jornal_actual', 'horas_base_jornal'} & set(data)
    if financial and not can_manage_cost:
        raise PermissionError('No tienes permiso para configurar el jornal del personal.')
    if 'nombre' in data:
        name = data['nombre']
        if not isinstance(name, str) or not name.strip() or len(name.strip()) > 120:
            raise ProductionLaborError('nombre es obligatorio y admite hasta 120 caracteres.')
        key = _personnel_key(name)
        conflict = PersonalProduccion.query.filter(
            PersonalProduccion.nombre_clave == key,
            PersonalProduccion.id != person.id,
        ).first()
        if conflict is not None:
            raise ProductionLaborError('Ese personal ya está registrado.')
        person.nombre = name.strip()
        person.nombre_clave = key
    if 'puesto_principal_id' in data:
        value = data['puesto_principal_id']
        if value is None:
            person.puesto_principal_id = None
        else:
            position = db.session.get(PuestoProduccion, integer_input(value, 'puesto_principal_id'))
            if position is None or not position.activo:
                raise ProductionLaborError('El puesto principal no está disponible.')
            person.puesto_principal_id = position.id
    if 'puestos_secundarios_ids' in data:
        positions = [db.session.get(PuestoProduccion, position_id) for position_id in _position_ids(data['puestos_secundarios_ids'])]
        if any(position is None or not position.activo for position in positions):
            raise ProductionLaborError('Uno de los puestos secundarios no está disponible.')
        if person.puesto_principal_id in {position.id for position in positions}:
            raise ProductionLaborError('El puesto principal no puede repetirse como secundario.')
        person.puestos_secundarios = positions
    if person.puesto_principal_id in {position.id for position in person.puestos_secundarios}:
        raise ProductionLaborError('El puesto principal no puede repetirse como secundario.')
    # Identidad laboral: el código es la clave estable del trabajador —la misma
    # que ya usa el tareo en planta— y por eso no puede repetirse.
    if 'codigo_trabajador' in data:
        person.codigo_trabajador = _identity_text(
            data['codigo_trabajador'], 'codigo_trabajador', 20,
        )
        if person.codigo_trabajador is not None:
            conflict = PersonalProduccion.query.filter(
                PersonalProduccion.codigo_trabajador == person.codigo_trabajador,
                PersonalProduccion.id != person.id,
            ).first()
            if conflict is not None:
                raise ProductionLaborError(
                    f'El código {person.codigo_trabajador} ya pertenece a otra persona.'
                )
    if 'documento_identidad' in data:
        person.documento_identidad = _identity_text(
            data['documento_identidad'], 'documento_identidad', 20,
        )
    if 'linea' in data:
        person.linea = _identity_text(data['linea'], 'linea', 30)
    if 'activo' in data:
        if type(data['activo']) is not bool:
            raise ProductionLaborError('activo debe ser booleano.')
        person.activo = data['activo']
    if financial:
        jornal = data.get('jornal_actual', person.jornal_actual)
        base_hours = data.get('horas_base_jornal', person.horas_base_jornal)
        person.jornal_actual = decimal_input(jornal, 'jornal_actual', positive=True, scale=MONEY)
        person.horas_base_jornal = decimal_input(base_hours, 'horas_base_jornal', positive=True)
    return person


#: Empty reference counts, so a record nobody points at still reports the
#: same shape as one that is referenced.
_NO_PERSONNEL_REFERENCES = {'assignments': 0, 'work_sessions': 0, 'tareo': 0}
_NO_POSITION_REFERENCES = {'principal_of': 0, 'secondary_of': 0, 'tareo': 0}


def _personnel_payload(person, references, *, include_cost):
    """Serialize a person plus whether a permanent delete is allowed.

    ``can_delete`` is the same rule the DELETE endpoint enforces, exposed so
    the UI never offers an action the API would refuse.  The API remains the
    authority: the check is repeated there against live data.
    """
    counts = references.get(person.id, _NO_PERSONNEL_REFERENCES)
    payload = person.to_dict(include_cost=include_cost)
    payload['references'] = dict(counts)
    payload['can_delete'] = not has_references(counts)
    return payload


def _position_payload(position, references):
    counts = references.get(position.id, _NO_POSITION_REFERENCES)
    payload = position.to_dict()
    payload['references'] = dict(counts)
    payload['can_delete'] = not has_references(counts)
    return payload


def _one_personnel_payload(person, *, include_cost):
    """Same shape as the list rows, for a single create/update response.

    The SPA merges these responses straight into its table, so they must carry
    the same ``can_delete`` contract or a freshly edited row would lose its
    action.
    """
    return _personnel_payload(
        person, {person.id: personnel_references(person.id)},
        include_cost=include_cost,
    )


def _one_position_payload(position):
    return _position_payload(position, {position.id: position_references(position.id)})


def register_labor_routes(bp, api_error, permission_required):
    from controllers.labor_sheets_controller import register_sheet_routes
    register_sheet_routes(bp, api_error, permission_required)
    from controllers.labor_history_controller import register_history_routes
    register_history_routes(bp, api_error, permission_required)

    @bp.get('/production/labor/positions')
    @permission_required('users.manage')
    def labor_positions():
        try:
            positions = PuestoProduccion.query.order_by(PuestoProduccion.nombre, PuestoProduccion.id).all()
            references = position_reference_map()
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            raise
        return jsonify({'data': [
            _position_payload(position, references) for position in positions
        ]})

    @bp.post('/production/labor/positions')
    @permission_required('users.manage')
    def create_labor_position():
        try:
            data = _payload()
            code = data.get('codigo')
            name = data.get('nombre')
            if not isinstance(code, str) or not code.strip() or len(code.strip()) > 40:
                raise ProductionLaborError('codigo es obligatorio y admite hasta 40 caracteres.')
            if not isinstance(name, str) or not name.strip() or len(name.strip()) > 100:
                raise ProductionLaborError('nombre es obligatorio y admite hasta 100 caracteres.')
            position = PuestoProduccion(codigo=code.strip().upper(), nombre=name.strip())
            db.session.add(position)
            db.session.commit()
            return jsonify({'data': _one_position_payload(position)}), 201
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error('INVALID_LABOR', str(exc), 400)
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            return api_error('LABOR_POSITION_CONFLICT', 'No fue posible registrar el puesto.', 409)

    @bp.patch('/production/labor/positions/<int:position_id>')
    @permission_required('users.manage')
    def update_labor_position(position_id):
        try:
            position = db.session.get(PuestoProduccion, position_id)
            if position is None:
                return api_error('NOT_FOUND', 'El puesto no existe.', 404)
            data = _payload()
            if 'nombre' in data:
                name = data['nombre']
                if not isinstance(name, str) or not name.strip() or len(name.strip()) > 100:
                    raise ProductionLaborError('nombre es obligatorio y admite hasta 100 caracteres.')
                position.nombre = name.strip()
            if 'codigo' in data:
                code = data['codigo']
                if not isinstance(code, str) or not code.strip() or len(code.strip()) > 40:
                    raise ProductionLaborError('codigo es obligatorio y admite hasta 40 caracteres.')
                position.codigo = code.strip().upper()
            if 'activo' in data:
                if type(data['activo']) is not bool:
                    raise ProductionLaborError('activo debe ser booleano.')
                position.activo = data['activo']
            db.session.commit()
            return jsonify({'data': _one_position_payload(position)})
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error('INVALID_LABOR', str(exc), 400)
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            return api_error('LABOR_POSITION_CONFLICT', 'No fue posible actualizar el puesto.', 409)

    @bp.delete('/production/labor/positions/<int:position_id>')
    @permission_required('users.manage')
    def remove_labor_position(position_id):
        """Delete a position nothing points at; refuse and explain otherwise.

        A position that is somebody's principal or secondary post, or that
        appears in tareo, is in use.  Deleting it would either break those
        rows or silently rewrite a person's configuration, so the answer is
        409 with the blocking counts and deactivation as the alternative.
        """
        try:
            name = delete_position(position_id)
            db.session.commit()
        except RecordNotFound as exc:
            db.session.rollback()
            return api_error('NOT_FOUND', str(exc), 404)
        except RecordReferenced as exc:
            db.session.rollback()
            response, status = api_error('POSITION_IN_USE', str(exc), 409)
            body = response.get_json()
            body['error']['references'] = exc.references
            return jsonify(body), status
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            return api_error(
                'LABOR_POSITION_CONFLICT', 'No fue posible eliminar el puesto.', 409
            )
        return jsonify({'data': {'id': position_id, 'nombre': name, 'deleted': True}})

    @bp.get('/production/labor/personnel')
    @permission_required('users.manage')
    def labor_personnel():
        try:
            # puestos_secundarios is lazy='select', so listing without this
            # option cost one extra query per person.
            people = PersonalProduccion.query.options(
                selectinload(PersonalProduccion.puestos_secundarios)
            ).order_by(PersonalProduccion.nombre, PersonalProduccion.id).all()
            references = personnel_reference_map()
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            raise
        # The current rate is configuration and is returned to whoever may
        # maintain it. Historical OT labor cost stays behind labor_cost.view.
        include_rate = _can_see_personnel_rates()
        return jsonify({'data': [
            _personnel_payload(person, references, include_cost=include_rate)
            for person in people
        ]})

    @bp.post('/production/labor/personnel')
    @permission_required('users.manage')
    def create_labor_personnel():
        try:
            data = _payload()
            name = data.get('nombre')
            if not isinstance(name, str) or not name.strip() or len(name.strip()) > 120:
                raise ProductionLaborError('nombre es obligatorio y admite hasta 120 caracteres.')
            key = _personnel_key(name)
            person = PersonalProduccion.query.filter_by(nombre_clave=key).first()
            if person is not None and person.activo:
                return api_error('PERSONNEL_EXISTS', 'Ese personal ya está registrado.', 409)
            created = person is None
            if person is None:
                person = PersonalProduccion(nombre=name.strip(), nombre_clave=key)
                db.session.add(person)
                db.session.flush()
            else:
                person.nombre = name.strip()
                person.activo = True
            _configure_person(
                person, data,
                can_manage_cost=_can_manage_rates(),
            )
            db.session.commit()
            return jsonify({
                'data': _one_personnel_payload(
                    person, include_cost=_can_see_personnel_rates()
                ),
                'created': created,
            }), 201 if created else 200
        except PermissionError as exc:
            db.session.rollback()
            return api_error('PERMISSION_DENIED', str(exc), 403)
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error('INVALID_LABOR', str(exc), 400)
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            return api_error('LABOR_PERSONNEL_CONFLICT', 'No fue posible registrar el personal.', 409)

    @bp.patch('/production/labor/personnel/<int:personnel_id>')
    @permission_required('users.manage')
    def configure_labor_personnel(personnel_id):
        try:
            person = db.session.get(PersonalProduccion, personnel_id)
            if person is None:
                return api_error('NOT_FOUND', 'El personal no existe.', 404)
            _configure_person(
                person, _payload(),
                can_manage_cost=_can_manage_rates(),
            )
            db.session.commit()
            return jsonify({'data': _one_personnel_payload(person, include_cost=_can_see_personnel_rates())})
        except PermissionError as exc:
            db.session.rollback()
            return api_error('PERMISSION_DENIED', str(exc), 403)
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error('INVALID_LABOR', str(exc), 400)
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            return api_error('LABOR_PERSONNEL_CONFLICT', 'No fue posible actualizar el personal.', 409)

    @bp.delete('/production/labor/personnel/<int:personnel_id>')
    @permission_required('users.manage')
    def remove_labor_personnel(personnel_id):
        """Delete a person who has no production history; refuse otherwise.

        Tareo, process assignments and work sessions are audit-relevant
        operational records.  When any of them names this person the delete is
        refused with 409 and the caller is told to deactivate instead, which
        preserves the history and only stops new assignments.  Nothing is
        cascade-deleted here.
        """
        try:
            name = delete_person(personnel_id)
            db.session.commit()
        except RecordNotFound as exc:
            db.session.rollback()
            return api_error('NOT_FOUND', str(exc), 404)
        except RecordReferenced as exc:
            db.session.rollback()
            response, status = api_error('PERSONNEL_HAS_HISTORY', str(exc), 409)
            body = response.get_json()
            body['error']['references'] = exc.references
            return jsonify(body), status
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            return api_error(
                'LABOR_PERSONNEL_CONFLICT', 'No fue posible eliminar el personal.', 409
            )
        return jsonify({'data': {'id': personnel_id, 'nombre': name, 'deleted': True}})

    @bp.get('/production/labor')
    @permission_required('production.labor.view')
    def list_labor():
        query = RegistroTareoProduccion.query
        if request.args.get('include_void') != 'true':
            query = query.filter(RegistroTareoProduccion.activo.is_(True))
        progress_id = request.args.get('avance_id', type=int)
        order_id = request.args.get('ot_id', type=int)
        if progress_id:
            query = query.filter(RegistroTareoProduccion.avance_id == progress_id)
        if order_id:
            query = query.filter(RegistroTareoProduccion.ot_id == order_id)
        work_date = request.args.get('fecha')
        if work_date:
            try:
                query = query.filter(
                    RegistroTareoProduccion.fecha_trabajo == work_date_input(work_date, 'fecha')
                )
            except ProductionLaborError as exc:
                return api_error('INVALID_LABOR', str(exc), 400)
        try:
            records = query.order_by(RegistroTareoProduccion.fecha_trabajo.desc(), RegistroTareoProduccion.id.desc()).all()
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            raise
        include_cost = current_user.has_permission(COST_VIEW)
        return jsonify({'data': [record.to_dict(include_cost=include_cost) for record in records]})

    @bp.post('/production/labor')
    @permission_required('production.labor.manage')
    def create_labor():
        try:
            record = ProductionLaborService.create(_payload(), actor_id=current_user.id)
            db.session.commit()
            return jsonify({'data': record.to_dict(include_cost=current_user.has_permission(COST_VIEW))}), 201
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error('INVALID_LABOR', str(exc), 409)

    @bp.post('/production/labor/daily')
    @permission_required('production.labor.manage')
    def create_daily_labor():
        """Carga del cierre de turno: una sola cifra de horas por OT y proceso.

        El servidor la reparte entre jornal y horas extra según la jornada de
        8 horas, de modo que quien registra no tiene que decidirlo. Si el
        pedido trae ``tipo_hora``, manda esa elección: las horas extra suelen
        completarse más tarde, cuando el reparto automático ya las contaría
        como jornada.
        """
        try:
            records = ProductionLaborService.register_day_hours(
                _payload(), actor_id=current_user.id,
            )
            db.session.commit()
            include_cost = current_user.has_permission(COST_VIEW)
            return jsonify({'data': {
                'registros': [record.to_dict(include_cost=include_cost) for record in records],
            }}), 201
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error(exc.code, str(exc), 409)
        except IntegrityError:
            db.session.rollback()
            return api_error('OPERATION_CONFLICT', 'La carga coincide con otra operación. Recarga el día antes de repetir.', 409)

    @bp.post('/production/labor/intervals')
    @permission_required('production.labor.manage')
    def create_labor_interval():
        try:
            interval = register_interval(_payload(), actor_id=current_user.id)
            enqueue_person(interval.personal_id)
            db.session.commit()
            _resolve_photos(interval.personal_id, current_user.id)
            return jsonify({'data': interval.to_dict()}), 201
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error(exc.code, str(exc), 409)
        except IntegrityError:
            db.session.rollback()
            return api_error('OPERATION_CONFLICT', 'La operación ya está siendo registrada. Recarga el día antes de repetir.', 409)

    @bp.post('/production/labor/batch')
    @permission_required('production.labor.manage')
    def create_labor_batch():
        from services.production_labor_batch import register_batch
        try:
            records = register_batch(_payload(), actor_id=current_user.id)
            people = sorted({record.personal_id for record in records})
            for person_id in people:
                enqueue_person(person_id)
            db.session.commit()
            for person_id in people:
                _resolve_photos(person_id, current_user.id)
            return jsonify({'data': {'registros': [record.to_dict(include_cost=current_user.has_permission(COST_VIEW)) for record in records]}}), 201
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error(exc.code, str(exc), 409)
        except IntegrityError:
            db.session.rollback()
            return api_error('OPERATION_CONFLICT', 'La tabla coincide con otra carga. Recarga antes de repetir.', 409)

    @bp.patch('/production/labor/intervals/<int:interval_id>')
    @bp.post('/production/labor/intervals/<int:interval_id>/void')
    @permission_required('production.labor.manage')
    def update_labor_interval(interval_id):
        try:
            interval = change_interval(interval_id, _payload(), actor_id=current_user.id, void=request.method == 'POST')
            enqueue_person(interval.personal_id)
            db.session.commit()
            _resolve_photos(interval.personal_id, current_user.id)
            return jsonify({'data': interval.to_dict()})
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error(exc.code, str(exc), 409)
        except IntegrityError:
            db.session.rollback()
            return api_error('OPERATION_CONFLICT', 'Otro registro cambió mientras guardabas. Recarga el día antes de repetir.', 409)

    @bp.post('/production/labor/<int:record_id>/unallocated/void')
    @permission_required('production.labor.manage')
    def void_unallocated_labor(record_id):
        try:
            record = remove_unallocated(record_id, _payload(), actor_id=current_user.id)
            db.session.commit()
            return jsonify({'data': record.to_dict(include_cost=current_user.has_permission(COST_VIEW))})
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error(exc.code, str(exc), 409)
        except IntegrityError:
            db.session.rollback()
            return api_error('OPERATION_CONFLICT', 'Otra operación cambió el saldo. Recarga el día.', 409)

    @bp.patch('/production/labor/<int:record_id>')
    @permission_required('production.labor.manage')
    def update_labor(record_id):
        try:
            record = ProductionLaborService.update(record_id, _payload(), actor_id=current_user.id)
            db.session.commit()
            return jsonify({'data': record.to_dict(include_cost=current_user.has_permission(COST_VIEW))})
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error('INVALID_LABOR', str(exc), 409)

    @bp.delete('/production/labor/<int:record_id>')
    @permission_required('production.labor.manage')
    def void_labor(record_id):
        try:
            record = ProductionLaborService.void(record_id, actor_id=current_user.id)
            db.session.commit()
            return jsonify({'data': record.to_dict(include_cost=current_user.has_permission(COST_VIEW))})
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error('INVALID_LABOR', str(exc), 409)

    @bp.get('/production/labor/roster')
    @permission_required('production.labor.view')
    def labor_roster():
        """Todo lo que la pantalla de tareo necesita elegir, en una sola llamada.

        Va sin dinero: quien registra horas en planta no ve jornales ni costos,
        que siguen detrás de ``production.labor_cost.view``.
        """
        try:
            # Telecom primero y Grating al final: la línea que trabaja el MES
            # es la que el coordinador busca casi siempre, y hacerlo bajar por
            # una lista alfabética de más de cincuenta nombres para llegar a
            # ella es trabajo que la pantalla puede ahorrarle.
            by_line = case(
                (PersonalProduccion.linea == 'TELECOM', 0),
                (PersonalProduccion.linea == 'GRATING', 2),
                else_=1,
            )
            people = (
                PersonalProduccion.query
                .filter_by(activo=True)
                .options(selectinload(PersonalProduccion.puestos_secundarios))
                .order_by(by_line, PersonalProduccion.nombre, PersonalProduccion.id)
                .all()
            )
            processes = (
                ProcesoProduccion.query
                .filter_by(activo=True)
                .order_by(ProcesoProduccion.orden, ProcesoProduccion.nombre)
                .all()
            )
            states = dict(
                db.session.query(CatalogoOTV5.ot_id, CatalogoOTV5.estado_operacional).all()
            )
            orders = (
                CatalogoOT.query
                .filter(CatalogoOT.archivado.is_(False))
                .order_by(CatalogoOT.ot.desc())
                .all()
            )
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            raise

        # Las OT en proceso primero, que son las que la planta va a tocar hoy;
        # las demás quedan debajo, disponibles pero fuera del camino.
        available = []
        for order in orders:
            state = states.get(order.item)
            if is_closed_state(state):
                continue
            # El ciclo de vida V5 manda; una OT que nunca lo recibió conserva su
            # estado histórico y no se le inventa uno.
            in_progress = (
                state == 'EN_PROCESO' if state
                else (order.estado or '').strip().lower() == 'en proceso'
            )
            available.append({
                'id': order.item,
                'ot': order.ot,
                'cliente': order.cliente,
                'descripcion': order.descripcion,
                'estado_operacional': state,
                'estado': order.estado,
                'en_proceso': in_progress,
            })
        available.sort(key=lambda row: (not row['en_proceso'], row['ot'] or ''))

        from services.production_labor_scope import roster_structures, roster_lots
        order_ids = [row['id'] for row in available]
        return jsonify({'data': {
            'personal': [{
                'id': person.id,
                'nombre': person.nombre,
                'codigo_trabajador': person.codigo_trabajador,
                'linea': person.linea,
                'puesto_principal': (
                    person.puesto_principal.to_dict() if person.puesto_principal else None
                ),
                # El tareo sugiere procesos por el puesto, y alguien habilitado
                # en dos oficios debe ver los dos.
                'puestos_secundarios': [
                    puesto.to_dict() for puesto in person.puestos_secundarios
                ],
            } for person in people],
            'procesos': [{
                'id': process.id, 'codigo': process.codigo, 'nombre': process.nombre,
            } for process in processes],
            'ots': available,
            'supports_intervals': intervals_available(),
            'supports_labor_sheets': get_schema_capabilities().supports_labor_sheets,
            'supports_labor_history': get_schema_capabilities().supports_labor_history,
            'supports_labor_lots': get_schema_capabilities().supports_labor_lots,
            'supports_labor_scope': get_schema_capabilities().supports_labor_scope,
            'estructuras': roster_structures(order_ids),
            'packing_lists': roster_lots(order_ids),
            'supports_photo_inbox': photo_inbox_available(),
            # Destinos para las horas que no pertenecen a ninguna OT.
            'centros_costo': [
                {'codigo': code, 'nombre': name}
                for code, name in sorted(COST_CENTERS.items())
            ],
        }})

    @bp.get('/production/labor/daily')
    @permission_required('production.labor.view')
    def labor_daily():
        """Lo registrado un día y el total por persona, para cerrar el turno."""
        try:
            work_date = work_date_input(request.args.get('fecha'), 'fecha')
        except ProductionLaborError as exc:
            return api_error('INVALID_LABOR', str(exc), 400)
        try:
            records, totals = daily_labor(work_date)
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            raise
        include_cost = current_user.has_permission(COST_VIEW)
        return jsonify({'data': {
            'fecha': work_date.isoformat(),
            'registros': [record.to_dict(include_cost=include_cost) for record in records],
            'totales_por_persona': totals,
            'tramos': [interval.to_dict() for interval in daily_intervals(work_date)],
        }})

    @bp.get('/production/labor/differences')
    @permission_required('production.labor.audit')
    def labor_differences():
        """Alertas del día: lo que producción y el tareo no dicen igual.

        Son avisos, no bloqueos: nada impide registrar ni cerrar el día. El
        permiso es propio porque quien llena las horas no tiene por qué verse
        auditado mientras las llena.
        """
        try:
            work_date = work_date_input(request.args.get('fecha'), 'fecha')
        except ProductionLaborError as exc:
            return api_error('INVALID_LABOR', str(exc), 400)
        try:
            differences = daily_differences(work_date, now=datetime.datetime.now(
                datetime.timezone.utc,
            ))
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            raise
        return jsonify({'data': differences})

    @bp.get('/production/labor/metrics')
    @permission_required('production.labor.view')
    def labor_metric_summary():
        try:
            metrics = labor_metrics(
                progress_id=request.args.get('avance_id', type=int),
                order_id=request.args.get('ot_id', type=int),
            )
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            raise
        return jsonify({'data': {**metrics, 'man_hours': f"{metrics['man_hours']:.3f}"}})

    @bp.get('/production/labor/orders/<int:order_id>/breakdown')
    @permission_required('production.labor.view', COST_VIEW)
    def labor_order_breakdown(order_id):
        """El esfuerzo puesto en una OT, abierto por proceso y por persona.

        El dinero sólo viaja si quien pregunta puede verlo: en planta se
        registran horas y no se conocen jornales, y esa frontera se sostiene
        no enviando el costo, no ocultándolo en la pantalla.
        """
        try:
            breakdown = order_labor_breakdown(
                order_id, include_cost=current_user.has_permission(COST_VIEW),
            )
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            raise
        plan = OTPlanificacion.query.filter_by(ot_id=order_id).first()
        planned = plan.horas_hombre_previstas if plan else None
        return jsonify({'data': {
            **breakdown,
            'horas_hombre_previstas': (
                f'{planned:.2f}' if planned is not None else None
            ),
        }})

    def _plan_payload(plan):
        """Las claves con apellido, y las antiguas mientras alguien las lea.

        Estas dos fechas no son un hecho: son la ventana en la que la planta
        espera fabricar, y funcionan antes de que exista ningún avance. El
        nombre ``fecha_inicio_fabricacion`` no lo decía.
        """
        start = plan.plan_inicio_fabricacion if plan else None
        end = plan.plan_termino_fabricacion if plan else None
        planned_hours = plan.horas_hombre_previstas if plan else None
        return {
            'plan_inicio_fabricacion': start.isoformat() if start else None,
            'plan_termino_fabricacion': end.isoformat() if end else None,
            'fecha_inicio_fabricacion': start.isoformat() if start else None,
            'fecha_fin_produccion': end.isoformat() if end else None,
            # HH con que se cotizó la OT. Nula mientras nadie las cargue: sin
            # ese número no hay contra qué comparar y no se inventa uno.
            'horas_hombre_previstas': (
                f'{planned_hours:.2f}' if planned_hours is not None else None
            ),
        }

    def _plan_input(data, key, legacy_key, current):
        """Ausente deja el valor; presente y nulo lo borra."""
        for field in (key, legacy_key):
            if field in data:
                if data[field] is None:
                    return None
                return work_date_input(data[field], key)
        return current

    @bp.get('/production/orders/<int:order_id>/plan-dates')
    @bp.get('/production/orders/<int:order_id>/fabrication-dates')
    @permission_required('ot.view')
    def fabrication_dates(order_id):
        order = db.session.get(CatalogoOT, order_id)
        if order is None or order.archivado:
            return api_error('NOT_FOUND', 'La OT no está disponible.', 404)
        try:
            plan = OTPlanificacion.query.filter_by(ot_id=order_id).first()
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            raise
        return jsonify({'data': _plan_payload(plan)})

    @bp.get('/production/orders/<int:order_id>/process-plan')
    @permission_required('ot.view')
    def order_process_plan(order_id):
        """El plan de la OT proceso a proceso, sobre su alcance real.

        Devuelve el alcance aunque no haya plan tecleado: una OT sin plan
        tiene igualmente sus procesos por delante, y una lista vacía diría
        que no hay nada que fabricar. Las fechas quedan en ``null`` mientras
        nadie las escriba, que es lo que de verdad se sabe.
        """
        try:
            plan = process_plan(order_id)
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            raise
        if plan is None:
            return api_error('NOT_FOUND', 'La OT no está disponible.', 404)
        return jsonify({'data': plan})

    @bp.patch('/production/orders/<int:order_id>/plan-dates')
    @bp.patch('/production/orders/<int:order_id>/fabrication-dates')
    @permission_required('production.edit')
    def update_fabrication_dates(order_id):
        try:
            order = db.session.get(CatalogoOT, order_id, with_for_update=True)
            if order is None or order.archivado:
                return api_error('NOT_FOUND', 'La OT no está disponible.', 404)
            if is_closed_state(lifecycle_state(order.item)):
                raise ProductionLaborError('La OT no admite modificar fechas de fabricación en su estado actual.')
            data = _payload()
            plan = OTPlanificacion.query.filter_by(ot_id=order_id).with_for_update().first()
            if plan is None:
                plan = OTPlanificacion(ot_id=order_id)
                db.session.add(plan)
            start = _plan_input(
                data, 'plan_inicio_fabricacion', 'fecha_inicio_fabricacion',
                plan.plan_inicio_fabricacion,
            )
            end = _plan_input(
                data, 'plan_termino_fabricacion', 'fecha_fin_produccion',
                plan.plan_termino_fabricacion,
            )
            if end is not None and start is not None and end < start:
                raise ProductionLaborError('plan_termino_fabricacion no puede ser anterior al inicio.')
            planned_hours = plan.horas_hombre_previstas
            if 'horas_hombre_previstas' in data:
                raw = data['horas_hombre_previstas']
                planned_hours = (
                    None if raw is None
                    else decimal_input(
                        raw, 'horas_hombre_previstas', positive=True, scale=MONEY,
                    )
                )
            before = {
                'plan_inicio_fabricacion': plan.plan_inicio_fabricacion,
                'plan_termino_fabricacion': plan.plan_termino_fabricacion,
                'horas_hombre_previstas': plan.horas_hombre_previstas,
            }
            plan.plan_inicio_fabricacion = start
            plan.plan_termino_fabricacion = end
            plan.horas_hombre_previstas = planned_hours
            audit_trail.record_change(
                'OT_PLAN_MODIFICADO',
                entidad_tipo='ot_planificacion',
                entidad_id=order_id,
                ot_id=order_id,
                before=before,
                after={
                    'plan_inicio_fabricacion': start,
                    'plan_termino_fabricacion': end,
                    'horas_hombre_previstas': planned_hours,
                },
                actor=current_user,
            )
            db.session.commit()
            return jsonify({'data': _plan_payload(plan)})
        except ProductionLaborError as exc:
            db.session.rollback()
            return api_error('INVALID_FABRICATION_DATES', str(exc), 409)
        except Exception as exc:
            db.session.rollback()
            if _is_missing_schema(exc):
                return api_error('SCHEMA_REQUIRED', _schema_required_message(), 409)
            raise
