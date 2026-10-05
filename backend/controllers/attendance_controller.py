"""Control de asistencia — frontera HTTP del módulo.

Dos públicos distintos comparten este prefijo:

- **La pantalla**, con sesión de Flask-Login y permiso ``attendance.view`` para
  leer, ``attendance.manage`` para administrar padrón, turnos y feriados,
  ``attendance.justify`` para cerrar una jornada con su motivo y
  ``attendance.devices.manage`` para los terminales.
- **El agente del terminal**, que no tiene sesión. Se autentica con el token
  que se le emitió al equipo (``X-TSM-Attendance-Token`` o
  ``Authorization: Bearer``) y sólo puede entregar marcaciones y consultar su
  propia identidad.

El token viaja en cabecera, nunca en la URL: una URL queda en logs, en el
historial del navegador y en los proxies del camino.
"""

import base64
import binascii
import json
from datetime import date, timedelta, timezone

from flask import abort, current_app, jsonify, request
from flask_login import current_user
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from db_config import db
from extensions import limiter
from models.asistencia import (
    ATTENDANCE_GROUPS,
    ATTENDANCE_PAYROLL_TYPES,
    ATTENDANCE_WORKER_CATEGORIES,
    UNASSIGNED_GROUP,
    AttendanceDevice,
    AttendancePerson,
    AttendancePersonStatusChange,
    AttendanceIssueResolution,
    AttendanceSchedule,
    AttendanceScheduleDay,
    AttendanceScheduleVersion,
    AttendanceShiftAssignment,
    AttendanceTimesheetPeriod,
    AttendanceReportHoliday,
    utc_now,
)
from services import attendance_service
from services.attendance_schedules import (
    ScheduleBook,
    schedule_json,
    validate_schedule_payload,
    window_json,
)
from services.attendance_service import AttendanceError
from utils.plant_time import plant_day
from utils.schema_capabilities import get_schema_capabilities


#: Un agente que entrega cada pocos segundos, con margen para reintentos y
#: para más de una puerta. Lo suficientemente alto como para no estorbar y lo
#: suficientemente bajo como para que un token filtrado no inunde la tabla.
INGEST_RATE_LIMIT = '120 per minute'

SCHEMA_MESSAGE = (
    'El control de asistencia requiere Database 20260925_0069 o posterior.'
)


def _iso(value):
    if value is None:
        return None
    moment = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    return moment.isoformat()


def _person_json(person, last_event_at=None):
    """Una persona del padrón.

    ``last_event_at`` sólo viaja en el listado completo: es lo que permite
    distinguir a quien ya no trabaja —lleva semanas sin marcar— de quien
    simplemente no vino hoy. Se pasa desde fuera para no consultar una vez por
    persona.
    """
    return {
        'id': person.id,
        'hikvision_person_id': person.hikvision_person_id,
        'name': person.name,
        'document': person.document or '',
        'group': person.attendance_group,
        'position': person.position,
        'active': bool(person.active),
        'inactive_since': person.inactive_since.isoformat() if person.inactive_since else None,
        'inactive_reason': person.inactive_reason or '',
        'last_event_at': _iso(last_event_at),
        'report_company': person.report_company or '',
        'report_contract': person.report_contract or '',
        'payroll_type': person.payroll_type,
        'worker_category': person.worker_category,
        'birth_date': person.birth_date.isoformat() if person.birth_date else None,
    }


def _report_fields(body):
    values = {}
    for field, limit in (('report_company', 120), ('report_contract', 80)):
        if field in body:
            value = str(body[field] or '').strip()
            if field == 'report_company' and value == 'TSMG SAC':
                value = 'TSM GROUP'
            if len(value) > limit:
                raise AttendanceError('REPORT_FIELD_INVALID', 'Revisa la longitud de empresa y contrato.', 422)
            values[field] = value or None
    for field, allowed, label in (
        ('payroll_type', ATTENDANCE_PAYROLL_TYPES, 'la modalidad'),
        ('worker_category', ATTENDANCE_WORKER_CATEGORIES, 'la categoría'),
    ):
        if field in body:
            value = str(body[field] or '').strip().upper() or None
            if value is not None and value not in allowed:
                raise AttendanceError('PROFILE_FIELD_INVALID', f'Revisa {label}.', 422)
            values[field] = value
    if 'birth_date' in body:
        raw = str(body['birth_date'] or '').strip()
        try:
            born = date.fromisoformat(raw) if raw else None
        except ValueError:
            raise AttendanceError('PROFILE_FIELD_INVALID', 'Revisa la fecha de cumpleaños.', 422) from None
        if born and not date(1900, 1, 1) <= born <= plant_day():
            raise AttendanceError('PROFILE_FIELD_INVALID', 'Revisa la fecha de cumpleaños.', 422)
        values['birth_date'] = born
    return values


def _shift_json(shift):
    return {'id': shift.id, 'person_id': shift.person_id, 'schedule_id': shift.schedule_id,
            'schedule_name': shift.schedule.name if shift.schedule else '',
            'starts_on': shift.starts_on.isoformat(),
            'ends_on': shift.ends_on.isoformat() if shift.ends_on else None}


def _shift_values(body):
    if not isinstance(body, dict):
        raise AttendanceError('SHIFT_INVALID', 'Indica el horario y sus fechas.', 400)
    schedule_id = body.get('schedule_id')
    schedule = (
        db.session.get(AttendanceSchedule, schedule_id)
        if isinstance(schedule_id, int) and not isinstance(schedule_id, bool) else None
    )
    if schedule is None or not schedule.active:
        raise AttendanceError('SHIFT_INVALID', 'Selecciona un horario activo.', 422)
    try:
        start = date.fromisoformat(body.get('starts_on', ''))
        end = date.fromisoformat(body['ends_on']) if body.get('ends_on') else None
    except (TypeError, ValueError):
        raise AttendanceError('SHIFT_INVALID', 'Revisa las fechas de inicio y fin.', 422) from None
    if end and end < start:
        raise AttendanceError('SHIFT_INVALID', 'El fin del horario debe ser igual o posterior al inicio.', 422)
    return {'schedule_id': schedule.id, 'starts_on': start, 'ends_on': end}


def _reject_shift_overlap(person_id, values, excluded_id=None):
    rows = AttendanceShiftAssignment.query.filter_by(person_id=person_id).all()
    for item in rows:
        if item.id == excluded_id:
            continue
        if item.starts_on <= (values['ends_on'] or date.max) and values['starts_on'] <= (item.ends_on or date.max):
            raise AttendanceError('SHIFT_OVERLAP', 'La persona ya tiene un horario asignado en esas fechas.', 409)


def _event_json(event, mark=None):
    """Una marcación. Con ``mark``, leída en su jornada y con su sentido en ella."""
    return {
        'id': str(event.id),
        'person_id': event.person_id,
        'device_id': event.device_id,
        'hikvision_event_id': event.hikvision_event_id,
        'occurred_at': _iso(event.occurred_at),
        'event_type': mark.event_type if mark else event.event_type,
        'workday': mark.workday.isoformat() if mark else None,
        'received_at': _iso(event.received_at),
        'source': event.source,
        'inactive_at_ingest': bool(event.inactive_at_ingest),
    }


def _justification_json(record):
    """Una jornada explicada: motivo, nota y —si trabajó fuera— sus horas.

    ``manual`` viaja siempre para que la pantalla pueda decir que esas horas
    las cargó una persona y no el terminal.
    """
    return {
        'person_id': record.person_id,
        'day': record.day.isoformat(),
        'reason': record.reason,
        'note': record.note or '',
        'jornal_minutes': record.jornal_minutes,
        'overtime_minutes': record.overtime_minutes,
        'manual': bool(record.jornal_minutes or record.overtime_minutes),
        'registered_by': record.author.nombre if record.author else None,
        'updated_at': _iso(record.updated_at),
    }


def _device_json(device, now=None):
    """Estado publicado de un terminal.

    ``ONLINE`` no es un campo guardado: es la respuesta a «¿habló el agente
    hace poco?». Un equipo que no reporta en el doble del intervalo de entrega
    está, para la pantalla, sin conexión.
    """
    reference = now or utc_now()
    silence = (
        (reference - device.last_seen_at).total_seconds()
        if device.last_seen_at else None
    )
    return {
        'id': device.id,
        'name': device.name,
        'model': device.model,
        'location': device.location or '',
        'serial_number': device.serial_number,
        'status': 'ONLINE' if silence is not None and silence <= 180 else 'OFFLINE',
        'active': bool(device.active),
        'paired': bool(device.ingest_token_hash),
        'last_seen_at': _iso(device.last_seen_at),
        'last_event_at': _iso(device.last_event_at),
        'sync_requested_at': _iso(device.sync_requested_at),
        'sync_completed_at': _iso(device.sync_completed_at),
        'sync_created_count': device.sync_created_count,
        'sync_updated_count': device.sync_updated_count,
        'agent_status': device.agent_status,
        'agent_reported_at': _iso(device.agent_reported_at),
    }


def _requested_day():
    raw = (request.args.get('date') or '').strip()
    if not raw:
        return plant_day()
    try:
        return date.fromisoformat(raw)
    except ValueError:
        raise AttendanceError(
            'DATE_INVALID', 'La fecha debe tener el formato AAAA-MM-DD.', 400
        ) from None


def _basic_candidates(authorization):
    """Token dentro de una credencial Basic, venga como usuario o como clave.

    La pantalla «HTTP Listening» del terminal no deja añadir cabeceras, pero
    parte del firmware sí admite usuario y contraseña para el host de destino.
    Quien lo configure no tiene por qué saber en cuál de los dos campos va el
    token, así que se prueban los dos.
    """
    try:
        raw = base64.b64decode(authorization[6:].strip(), validate=True)
    except (binascii.Error, ValueError):
        return ()
    try:
        decoded = raw.decode('utf-8')
    except UnicodeDecodeError:
        return ()
    user, separator, password = decoded.partition(':')
    if not separator:
        return (decoded.strip(),) if decoded.strip() else ()
    return tuple(value for value in (password.strip(), user.strip()) if value)


def _token_candidates():
    """Tokens que trae la petición, en orden de preferencia.

    Son varios porque cada emisor tiene sus límites: el agente manda una
    cabecera propia, una integración manda ``Bearer`` y el terminal —que no
    puede mandar cabeceras— sólo puede ofrecer Basic o la URL.
    """
    header = request.headers.get('X-TSM-Attendance-Token', '').strip()
    if header:
        return (header,)
    authorization = request.headers.get('Authorization', '').strip()
    if authorization.lower().startswith('bearer '):
        token = authorization[7:].strip()
        return (token,) if token else ()
    if authorization.lower().startswith('basic '):
        return _basic_candidates(authorization)
    return ()


def _bearer_token():
    candidates = _token_candidates()
    return candidates[0] if candidates else ''


def register_attendance_routes(bp, api_error, permission_required):
    def schema_guard():
        if get_schema_capabilities().supports_attendance:
            return None
        return api_error('SCHEMA_REQUIRED', SCHEMA_MESSAGE, 409)

    def failure(error):
        return api_error(error.code, error.message, error.status)

    def authenticated_device(path_token=None):
        """Terminal dueño del token, o el error que corresponde.

        ``path_token`` sólo llega por la ruta de enganche, que existe para el
        firmware que no puede mandar cabeceras de ninguna forma.
        """
        candidates = (path_token,) if path_token else _token_candidates()
        candidates = tuple(token for token in candidates if token)
        if not candidates:
            raise AttendanceError(
                'DEVICE_TOKEN_REQUIRED',
                'Falta el token del terminal.',
                401,
            )
        for token in candidates:
            device = attendance_service.device_from_token(token)
            if device is not None:
                return device
        raise AttendanceError(
            'DEVICE_TOKEN_INVALID',
            'El token no corresponde a ningún terminal activo.',
            401,
        )

    # ---------------------------------------------------------------- lectura

    @bp.get('/attendance/report')
    @permission_required('attendance.view')
    def attendance_report():
        blocked = schema_guard()
        if blocked:
            return blocked
        from services.attendance_legacy_report import build_report
        try:
            kind = request.args.get('kind', 'calculated')
            if kind not in ('marks', 'calculated', 'timesheet'):
                return api_error('REPORT_KIND_INVALID', 'Elige marcaciones, asistencia calculada o tareo.', 422)
            period = None
            if kind == 'timesheet':
                from services.attendance_timesheet import period_record
                period, _, _, _ = period_record(request.args)
            frozen = period and period.status in ('APPROVED', 'CLOSED') and period.report_snapshot_json
            data = json.loads(period.report_snapshot_json) if frozen else build_report(request.args, count_open=kind == 'timesheet')
            if frozen and request.args.get('search'):
                needle = request.args['search'].strip().casefold()
                data['rows'] = [row for row in data['rows'] if needle in f"{row['name']} {row['person_code']}".casefold()]
            if kind == 'timesheet':
                from services.attendance_timesheet import build_timesheet
                timesheet = build_timesheet(request.args)
                people = {person['person_id']: person for person in timesheet['people']}
                cells = {
                    (person['person_id'], day): cell
                    for person in timesheet['people']
                    for day, cell in person['days'].items()
                }
                for row in data['rows']:
                    cell = cells[(row['person_id'], row['date'])]
                    row['calculated_jornal_minutes'] = row['jornal_minutes']
                    row['calculated_overtime_minutes'] = row['overtime_minutes']
                    row['jornal_minutes'] = cell['jornal_minutes']
                    row['overtime_minutes'] = cell['overtime_minutes']
                    row['special_minutes'] = cell['special_minutes']
                    row['adjustment'] = cell['adjustment']
                    row['justification'] = cell['justification']
                    row['status'] = cell['state']
                    row['payroll_type'] = people[row['person_id']]['payroll_type']
            data['population_count'] = len({row['person_id'] for row in data['rows']})
            data['filters'] = {
                'group': request.args.get('group') or '',
                'search': request.args.get('search') or '',
                'include_inactive': request.args.get('include_inactive') == 'true',
            }
            data['population_basis'] = 'APPROVED_SNAPSHOT' if frozen else 'CURRENT'
            data['kind'] = kind
            data['period_status'] = period.status if period else 'DRAFT'
            # Marcaciones originales en una lista propia; el resumen no repite
            # los eventos en cada fila del JSON descargado.
            marks = [mark for row in data['rows'] for mark in row.pop('marks')]
            names = {device.id: device.name for device in AttendanceDevice.query.all()}
            for mark in marks:
                mark.setdefault('device_name', names.get(mark.get('device_id')))
            data['marks'] = marks
            return jsonify({'data': data})
        except AttendanceError as error:
            return failure(error)

    @bp.get('/attendance/timesheet')
    @permission_required('attendance.view')
    def attendance_timesheet():
        blocked = schema_guard()
        if blocked:
            return blocked
        from services.attendance_timesheet import build_timesheet
        try:
            return jsonify({'data': build_timesheet(request.args)})
        except AttendanceError as error:
            return failure(error)

    @bp.get('/attendance/labor-comparison')
    @permission_required('attendance.labor.compare')
    def attendance_labor_comparison():
        """Marcador frente a tareo por OT del obrero de producción. Sólo lee."""
        blocked = schema_guard()
        if blocked:
            return blocked
        from services.attendance_labor_comparison import compare
        try:
            return jsonify({'data': compare(request.args)})
        except AttendanceError as error:
            return failure(error)

    @bp.put('/attendance/people/<int:person_id>/production-link')
    @permission_required('attendance.labor.compare')
    @permission_required('attendance.manage')
    def attendance_link_production_person(person_id):
        """Quién es quién en los dos padrones. No cambia horas ni fichas."""
        blocked = schema_guard()
        if blocked:
            return blocked
        person = db.session.get(AttendancePerson, person_id)
        if person is None:
            return api_error('PERSON_NOT_FOUND', 'La persona no está registrada.', 404)
        body = request.get_json(silent=True)
        if not isinstance(body, dict) or 'production_person_id' not in body:
            return api_error('LINK_INVALID', 'Indica la persona de producción o nulo para desvincular.', 400)
        from services.attendance_labor_comparison import link, _production_json
        try:
            target = link(person, body['production_person_id'])
        except AttendanceError as error:
            db.session.rollback()
            return failure(error)
        db.session.commit()
        return jsonify({'data': {'person_id': person.id, 'production': _production_json(target)}})

    @bp.post('/attendance/timesheet/period')
    @permission_required('attendance.view')
    def attendance_transition_timesheet_period():
        blocked = schema_guard()
        if blocked:
            return blocked
        from services.attendance_timesheet import transition_period, period_json
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return api_error('PERIOD_INVALID', 'Indica el periodo y la acción.', 400)
        action = str(body.get('action') or '')
        required = 'attendance.justify' if action == 'REVIEW' else 'attendance.approve'
        if not current_user.has_permission(required):
            abort(403)
        try:
            record = transition_period(body, action, current_user.id)
            db.session.commit()
            return jsonify({'data': period_json(record)})
        except AttendanceError as error:
            db.session.rollback()
            return failure(error)

    @bp.put('/attendance/people/<int:person_id>/timesheet/<string:day>')
    @permission_required('attendance.justify')
    def attendance_save_timesheet_adjustment(person_id, day):
        blocked = schema_guard()
        if blocked:
            return blocked
        from services.attendance_timesheet import save_adjustment
        person = db.session.get(AttendancePerson, person_id)
        if person is None:
            return api_error('PERSON_NOT_FOUND', 'La persona no está registrada en control de asistencia.', 404)
        try:
            record = save_adjustment(
                person, day, request.get_json(silent=True), getattr(current_user, 'id', None),
            )
        except AttendanceError as error:
            db.session.rollback()
            return failure(error)
        db.session.commit()
        from services.attendance_timesheet import adjustment_json
        return jsonify({'data': adjustment_json(record)})

    @bp.delete('/attendance/people/<int:person_id>/timesheet/<string:day>')
    @permission_required('attendance.justify')
    def attendance_remove_timesheet_adjustment(person_id, day):
        blocked = schema_guard()
        if blocked:
            return blocked
        from services.attendance_timesheet import remove_adjustment
        try:
            remove_adjustment(person_id, day, getattr(current_user, 'id', None))
        except AttendanceError as error:
            return failure(error)
        db.session.commit()
        return jsonify({'data': {'person_id': person_id, 'day': day}})

    @bp.get('/attendance/report/holidays')
    @permission_required('attendance.view')
    def attendance_holidays():
        blocked = schema_guard()
        if blocked:
            return blocked
        return jsonify({'data': [{'date': row.day.isoformat(), 'name': row.name}
                                 for row in AttendanceReportHoliday.query.order_by(AttendanceReportHoliday.day).all()]})

    @bp.post('/attendance/report/holidays')
    @permission_required('attendance.manage')
    def attendance_save_holiday():
        blocked = schema_guard()
        if blocked:
            return blocked
        body = request.get_json(silent=True) or {}
        try:
            day = date.fromisoformat(body.get('date', ''))
        except (TypeError, ValueError):
            return api_error('HOLIDAY_INVALID', 'Indica una fecha válida.', 422)
        name = str(body.get('name') or '').strip()
        if not name or len(name) > 120:
            return api_error('HOLIDAY_INVALID', 'Indica el nombre del día.', 422)
        if AttendanceTimesheetPeriod.query.filter(
            AttendanceTimesheetPeriod.starts_on <= day,
            AttendanceTimesheetPeriod.ends_on >= day,
            AttendanceTimesheetPeriod.status.in_(('APPROVED', 'CLOSED')),
        ).first():
            return api_error('PERIOD_LOCKED', 'El feriado afecta un tareo aprobado o cerrado.', 409)
        item = db.session.get(AttendanceReportHoliday, day)
        if item is None:
            item = AttendanceReportHoliday(day=day, name=name)
            db.session.add(item)
        else:
            item.name = name
        db.session.commit()
        return jsonify({'data': {'date': day.isoformat(), 'name': name}})

    @bp.delete('/attendance/report/holidays/<string:day>')
    @permission_required('attendance.manage')
    def attendance_remove_holiday(day):
        blocked = schema_guard()
        if blocked:
            return blocked
        try:
            parsed = date.fromisoformat(day)
        except ValueError:
            return api_error('HOLIDAY_INVALID', 'Indica una fecha válida.', 422)
        item = db.session.get(AttendanceReportHoliday, parsed)
        if item is None:
            return api_error('HOLIDAY_NOT_FOUND', 'El día no está en el calendario.', 404)
        if AttendanceTimesheetPeriod.query.filter(
            AttendanceTimesheetPeriod.starts_on <= parsed,
            AttendanceTimesheetPeriod.ends_on >= parsed,
            AttendanceTimesheetPeriod.status.in_(('APPROVED', 'CLOSED')),
        ).first():
            return api_error('PERIOD_LOCKED', 'El feriado afecta un tareo aprobado o cerrado.', 409)
        db.session.delete(item)
        db.session.commit()
        return jsonify({'data': {'date': parsed.isoformat()}})

    @bp.get('/attendance/history')
    @permission_required('attendance.view')
    def attendance_history():
        blocked = schema_guard()
        if blocked:
            return blocked
        from services.attendance_reporting import history_report
        try:
            return jsonify({'data': history_report(request.args)})
        except AttendanceError as error:
            return failure(error)

    @bp.get('/attendance/today')
    @permission_required('attendance.view')
    def attendance_today():
        blocked = schema_guard()
        if blocked:
            return blocked
        try:
            day = _requested_day()
        except AttendanceError as error:
            return failure(error)

        include_inactive = request.args.get('include_inactive') == 'true'
        now = utc_now()
        people, marks, devices, windows = attendance_service.day_snapshot(
            day, include_inactive=include_inactive, now=now,
        )
        # Cada persona se muestra en su jornada: de madrugada, la del turno
        # noche de ayer. Su justificación es la de esa jornada.
        workdays = {window.day for window in windows.values()} or {day}
        justified = {
            key: row for key, row in attendance_service.justifications_between(
                min(workdays), max(workdays), [person.id for person in people],
            ).items()
            if key[0] in windows and windows[key[0]].day == key[1]
        }
        from collections import defaultdict
        from services.attendance_legacy_report import report_day
        by_person = defaultdict(list)
        for mark in marks:
            by_person[mark.person_id].append(mark)
        holidays = {item.day for item in AttendanceReportHoliday.query.filter(
            AttendanceReportHoliday.day.in_(workdays),
        ).all()}
        calculated = {
            person.id: report_day(person, windows[person.id].day, by_person[person.id],
                                  windows[person.id], windows[person.id].day in holidays,
                                  now, count_open=True)
            for person in people
        }
        return jsonify({'data': {
            'date': day.isoformat(),
            'server_time': _iso(now),
            'people': [
                {**_person_json(person), 'schedule': window_json(windows[person.id]),
                 'calculated': {key: calculated[person.id][key] for key in (
                     'raw_minutes', 'jornal_minutes', 'overtime_minutes',
                     'special_minutes', 'late_minutes',
                 )}}
                for person in people
            ],
            'events': [_event_json(mark.event, mark) for mark in marks],
            'devices': [_device_json(device, now) for device in devices],
            'justifications': [_justification_json(row) for row in justified.values()],
        }})

    @bp.get('/attendance/justifications')
    @permission_required('attendance.view')
    def attendance_justifications():
        blocked = schema_guard()
        if blocked:
            return blocked
        try:
            start = date.fromisoformat(request.args.get('from') or plant_day().isoformat())
            end = date.fromisoformat(request.args.get('to') or start.isoformat())
        except (TypeError, ValueError):
            return api_error('RANGE_INVALID', 'Revisa las fechas del rango.', 422)
        if end < start or (end - start).days > 366:
            return api_error('RANGE_INVALID', 'Elige un rango de hasta un año.', 422)
        rows = attendance_service.justifications_between(start, end)
        return jsonify({'data': [_justification_json(row) for row in rows.values()]})

    @bp.put('/attendance/people/<int:person_id>/justifications/<string:day>')
    @permission_required('attendance.justify')
    def attendance_save_justification(person_id, day):
        blocked = schema_guard()
        if blocked:
            return blocked
        person = db.session.get(AttendancePerson, person_id)
        if person is None:
            return api_error(
                'PERSON_NOT_FOUND', 'La persona no está registrada en control de asistencia.', 404,
            )
        try:
            parsed = date.fromisoformat(day)
        except ValueError:
            return api_error('DAY_INVALID', 'Indica una fecha válida.', 422)
        try:
            from services.attendance_timesheet import ensure_period_unlocked
            ensure_period_unlocked(person, parsed)
            values = attendance_service.validate_justification_payload(
                request.get_json(silent=True) or {}
            )
            record = attendance_service.save_justification(
                person, parsed, values, getattr(current_user, 'id', None),
            )
        except AttendanceError as error:
            return failure(error)
        return jsonify({'data': _justification_json(record)})

    @bp.delete('/attendance/people/<int:person_id>/justifications/<string:day>')
    @permission_required('attendance.justify')
    def attendance_remove_justification(person_id, day):
        blocked = schema_guard()
        if blocked:
            return blocked
        try:
            parsed = date.fromisoformat(day)
        except ValueError:
            return api_error('DAY_INVALID', 'Indica una fecha válida.', 422)
        try:
            from services.attendance_timesheet import ensure_period_unlocked
            person = db.session.get(AttendancePerson, person_id)
            if person:
                ensure_period_unlocked(person, parsed)
            attendance_service.remove_justification(person_id, parsed)
        except AttendanceError as error:
            return failure(error)
        return jsonify({'data': {'person_id': person_id, 'day': parsed.isoformat()}})

    @bp.put('/attendance/people/<int:person_id>/incidents/<string:day>/<string:issue>')
    @permission_required('attendance.justify')
    def attendance_resolve_incident(person_id, day, issue):
        blocked = schema_guard()
        if blocked:
            return blocked
        person = db.session.get(AttendancePerson, person_id)
        if person is None:
            return api_error('PERSON_NOT_FOUND', 'La persona no existe.', 404)
        if issue not in ('MISSING_IN', 'MISSING_OUT', 'REPEATED_IN', 'OUT_BEFORE_IN', 'LATE', 'DUPLICATE_MARK', 'NO_RECORD', 'INACTIVE_MARK'):
            return api_error('ISSUE_INVALID', 'La incidencia no es válida.', 422)
        body = request.get_json(silent=True)
        status = str(body.get('status') or '') if isinstance(body, dict) else ''
        note = str(body.get('note') or '').strip() if isinstance(body, dict) else ''
        if status not in ('PENDING', 'REVIEW', 'RESOLVED', 'DISMISSED') or not note or len(note) > 500:
            return api_error('ISSUE_INVALID', 'Elige un estado y escribe un motivo de hasta 500 caracteres.', 422)
        try:
            parsed = date.fromisoformat(day)
            from services.attendance_timesheet import ensure_period_unlocked
            ensure_period_unlocked(person, parsed)
        except (ValueError, AttendanceError) as error:
            return failure(error) if isinstance(error, AttendanceError) else api_error('DAY_INVALID', 'Fecha no válida.', 422)
        from services.attendance_reporting import history_report
        try:
            rows = history_report({'from': day, 'to': day, 'include_inactive': 'true', 'person_id': person_id})['rows']
        except AttendanceError as error:
            return failure(error)
        if not any(row['person_id'] == person_id and issue in row['raw_issues'] for row in rows):
            return api_error('ISSUE_NOT_FOUND', 'Esta incidencia no está presente en la jornada.', 422)
        record = AttendanceIssueResolution.query.filter_by(person_id=person_id, day=parsed, issue=issue).first()
        if record is None:
            record = AttendanceIssueResolution(person_id=person_id, day=parsed, issue=issue)
            db.session.add(record)
        record.status = status
        record.note = note
        record.updated_by = current_user.id
        record.updated_at = utc_now()
        db.session.commit()
        return jsonify({'data': {'person_id': person_id, 'day': day, 'issue': issue, 'status': status, 'note': note,
                                 'reviewed_by': current_user.nombre, 'updated_at': _iso(record.updated_at)}})

    @bp.get('/attendance/people/<int:person_id>/history')
    @permission_required('attendance.view')
    def attendance_person_history(person_id):
        blocked = schema_guard()
        if blocked:
            return blocked
        person = db.session.get(AttendancePerson, person_id)
        if person is None:
            return api_error(
                'PERSON_NOT_FOUND', 'La persona no está registrada en control de asistencia.', 404
            )
        try:
            days = max(1, min(30, int(request.args.get('days', 5))))
        except (TypeError, ValueError):
            days = 5
        history = attendance_service.person_history(person, plant_day(), days)
        return jsonify({'data': [{
            'date': row['date'],
            'first_in': _iso(row['first_in']),
            'last_out': _iso(row['last_out']),
            'event_count': row['event_count'],
        } for row in history]})

    # ---------------------------------------------------------------- padrón

    @bp.get('/attendance/people')
    @permission_required('attendance.view')
    def attendance_people():
        blocked = schema_guard()
        if blocked:
            return blocked
        people = AttendancePerson.query.options(
            selectinload(AttendancePerson.shift_assignments).selectinload(AttendanceShiftAssignment.schedule)
        ).order_by(AttendancePerson.name).all()
        last_seen = attendance_service.last_event_by_person()
        today = plant_day()
        book = ScheduleBook([person.id for person in people], today, today)
        return jsonify({'data': [
            {**_person_json(person, last_seen.get(person.id)),
             'current_schedule': book.schedule_for(person, today).name,
             'shift_assignments': [_shift_json(shift) for shift in person.shift_assignments]}
            for person in people
        ]})

    # -------------------------------------------------------------- horarios

    @bp.get('/attendance/schedules')
    @permission_required('attendance.view')
    def attendance_schedules():
        blocked = schema_guard()
        if blocked:
            return blocked
        schedules = AttendanceSchedule.query.options(
            selectinload(AttendanceSchedule.days)
        ).order_by(AttendanceSchedule.default_scope.is_(None), AttendanceSchedule.name).all()
        counts = dict(db.session.query(
            AttendanceShiftAssignment.schedule_id,
            db.func.count(db.distinct(AttendanceShiftAssignment.person_id)),
        ).group_by(AttendanceShiftAssignment.schedule_id).all())
        group_counts = dict(db.session.query(
            AttendancePerson.attendance_group, db.func.count(AttendancePerson.id),
        ).group_by(AttendancePerson.attendance_group).all())
        def affected(item):
            if item.default_scope == 'PLANT':
                return group_counts.get('PRODUCTION', 0) + group_counts.get('GRATING', 0)
            if item.default_scope == 'OFFICE':
                return group_counts.get('OFFICE_SAC', 0) + group_counts.get('OFFICE_GROUP', 0)
            return counts.get(item.id, 0)
        return jsonify({'data': [schedule_json(item, counts.get(item.id, 0), affected(item)) for item in schedules]})

    def _save_schedule(schedule, values):
        clash = AttendanceSchedule.query.filter(
            db.func.lower(AttendanceSchedule.name) == values['name'].lower(),
            AttendanceSchedule.id != (schedule.id or 0),
        ).first()
        if clash is not None:
            raise AttendanceError('SCHEDULE_NAME_TAKEN', 'Ya existe un horario con ese nombre.', 409)
        if schedule.default_scope and not values['active']:
            raise AttendanceError(
                'SCHEDULE_DEFAULT', 'El horario habitual de un grupo no se puede desactivar.', 422,
            )
        schedule.name = values['name']
        schedule.active = values['active']
        schedule.days = [AttendanceScheduleDay(**day) for day in values['days']]

    @bp.post('/attendance/schedules')
    @permission_required('attendance.manage')
    def attendance_create_schedule():
        blocked = schema_guard()
        if blocked:
            return blocked
        schedule = AttendanceSchedule()
        try:
            _save_schedule(schedule, validate_schedule_payload(request.get_json(silent=True)))
        except AttendanceError as error:
            return failure(error)
        db.session.add(schedule)
        db.session.commit()
        return jsonify({'data': schedule_json(schedule)}), 201

    @bp.patch('/attendance/schedules/<int:schedule_id>')
    @permission_required('attendance.manage')
    def attendance_update_schedule(schedule_id):
        blocked = schema_guard()
        if blocked:
            return blocked
        schedule = db.session.get(AttendanceSchedule, schedule_id)
        if schedule is None:
            return api_error('SCHEDULE_NOT_FOUND', 'El horario no existe.', 404)
        try:
            body = request.get_json(silent=True)
            values = validate_schedule_payload(body)
            try:
                effective_on = date.fromisoformat(body.get('effective_on') or plant_day().isoformat())
            except (TypeError, ValueError):
                raise AttendanceError('SCHEDULE_DATE_INVALID', 'Revisa la fecha de vigencia.', 422) from None
            if effective_on < plant_day() and not body.get('historical_correction'):
                raise AttendanceError('SCHEDULE_DATE_INVALID', 'Para cambiar fechas pasadas elige corrección histórica.', 422)
            if schedule.default_scope == 'PLANT':
                affected_groups = ('PRODUCTION', 'GRATING')
            elif schedule.default_scope == 'OFFICE':
                affected_groups = ('OFFICE_SAC', 'OFFICE_GROUP')
            else:
                assigned = AttendanceShiftAssignment.query.filter(
                    AttendanceShiftAssignment.schedule_id == schedule.id,
                    (AttendanceShiftAssignment.ends_on.is_(None))
                    | (AttendanceShiftAssignment.ends_on >= effective_on),
                ).all()
                affected_groups = tuple({item.person.attendance_group for item in assigned})
            if affected_groups and AttendanceTimesheetPeriod.query.filter(
                AttendanceTimesheetPeriod.status.in_(('APPROVED', 'CLOSED')),
                AttendanceTimesheetPeriod.ends_on >= effective_on,
                AttendanceTimesheetPeriod.attendance_group.in_(('', *affected_groups)),
            ).first():
                raise AttendanceError('PERIOD_LOCKED', 'Hay un tareo aprobado o cerrado afectado por este horario.', 409)
            baseline = AttendanceScheduleVersion.query.filter_by(schedule_id=schedule.id).first()
            if baseline is None:
                before = {'name': schedule.name, 'days': [{
                    'weekday': day.weekday, 'start_minute': day.start_minute,
                    'end_minute': day.end_minute, 'break_start_minute': day.break_start_minute,
                    'break_end_minute': day.break_end_minute, 'jornal_minutes': day.jornal_minutes,
                } for day in schedule.days]}
                db.session.add(AttendanceScheduleVersion(
                    schedule_id=schedule.id, effective_on=date(1900, 1, 1),
                    payload_json=json.dumps(before), created_at=utc_now(),
                ))
            dated = AttendanceScheduleVersion.query.filter_by(
                schedule_id=schedule.id, effective_on=effective_on,
            ).first()
            payload = json.dumps({'name': values['name'], 'days': values['days']})
            if dated:
                dated.payload_json = payload
            else:
                db.session.add(AttendanceScheduleVersion(
                    schedule_id=schedule.id, effective_on=effective_on,
                    payload_json=payload, created_at=utc_now(),
                ))
            # Los días viejos salen antes de escribir los nuevos: la llave
            # (horario, día) no admite que convivan un instante.
            schedule.days = []
            db.session.flush()
            _save_schedule(schedule, values)
        except AttendanceError as error:
            db.session.rollback()
            return failure(error)
        db.session.commit()
        return jsonify({'data': schedule_json(schedule)})

    @bp.delete('/attendance/schedules/<int:schedule_id>')
    @permission_required('attendance.manage')
    def attendance_remove_schedule(schedule_id):
        blocked = schema_guard()
        if blocked:
            return blocked
        schedule = db.session.get(AttendanceSchedule, schedule_id)
        if schedule is None:
            return api_error('SCHEDULE_NOT_FOUND', 'El horario no existe.', 404)
        if schedule.default_scope:
            return api_error('SCHEDULE_DEFAULT', 'El horario habitual de un grupo no se puede eliminar.', 422)
        if AttendanceShiftAssignment.query.filter_by(schedule_id=schedule.id).first() is not None:
            return api_error(
                'SCHEDULE_IN_USE',
                'Hay personal con este horario asignado. Quita las asignaciones o desactívalo.',
                409,
            )
        db.session.delete(schedule)
        db.session.commit()
        return jsonify({'data': {'id': schedule_id}})

    @bp.post('/attendance/people')
    @permission_required('attendance.manage')
    def attendance_create_person():
        blocked = schema_guard()
        if blocked:
            return blocked
        try:
            body = request.get_json(silent=True)
            values = attendance_service.validate_person_payload(body)
            values.update(_report_fields(body))
        except AttendanceError as error:
            return failure(error)
        if AttendancePerson.query.filter_by(
            hikvision_person_id=values['hikvision_person_id']
        ).first():
            return api_error(
                'PERSON_ALREADY_REGISTERED',
                f'El empleado {values["hikvision_person_id"]} ya está registrado en control de asistencia.',
                409,
            )
        person = AttendancePerson(**values)
        db.session.add(person)
        try:
            db.session.flush()
            attendance_service.ensure_production_profile(person)
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            return api_error(
                'PERSON_CONFLICT',
                'Otra operación registró a esa persona. Recarga la pantalla.',
                409,
            )
        return jsonify({'data': _person_json(person)}), 201

    @bp.patch('/attendance/people/<int:person_id>')
    @permission_required('attendance.manage')
    def attendance_update_person(person_id):
        blocked = schema_guard()
        if blocked:
            return blocked
        person = db.session.get(AttendancePerson, person_id)
        if person is None:
            return api_error(
                'PERSON_NOT_FOUND', 'La persona no está registrada en control de asistencia.', 404
            )
        try:
            body = request.get_json(silent=True)
            values = attendance_service.validate_person_payload(body, existing=person)
            values.update(_report_fields(body))
        except AttendanceError as error:
            return failure(error)
        clash = AttendancePerson.query.filter(
            AttendancePerson.hikvision_person_id == values['hikvision_person_id'],
            AttendancePerson.id != person.id,
        ).first()
        if clash is not None:
            return api_error(
                'PERSON_ALREADY_REGISTERED',
                f'El empleado {values["hikvision_person_id"]} ya está registrado en control de asistencia.',
                409,
            )
        changing_status = values['active'] != person.active
        if changing_status:
            reason = str(body.get('status_reason') or '').strip()
            if not reason or len(reason) > 500:
                return api_error('STATUS_REASON_REQUIRED', 'Indica un motivo de hasta 500 caracteres.', 422)
            try:
                effective_on = date.fromisoformat(body.get('effective_on') or plant_day().isoformat())
            except (ValueError, TypeError):
                return api_error('STATUS_DATE_INVALID', 'Revisa la fecha de vigencia.', 422)
            if effective_on < plant_day(person.created_at) or effective_on > plant_day():
                return api_error('STATUS_DATE_INVALID', 'La fecha debe estar entre el alta y hoy.', 422)
        for key, value in values.items():
            setattr(person, key, value)
        # Ponerlo en Producción lo da de alta también en Personal de producción.
        attendance_service.ensure_production_profile(person)
        if changing_status:
            person.inactive_since = None if person.active else effective_on
            person.inactive_reason = None if person.active else reason
            db.session.add(AttendancePersonStatusChange(
                person_id=person.id, active=person.active, effective_on=effective_on,
                reason=reason, changed_by=current_user.id, created_at=utc_now(),
            ))
        db.session.commit()
        return jsonify({'data': _person_json(person)})

    @bp.post('/attendance/people/<int:person_id>/shifts')
    @permission_required('attendance.manage')
    def attendance_assign_shift(person_id):
        blocked = schema_guard()
        if blocked:
            return blocked
        person = db.session.get(AttendancePerson, person_id)
        if person is None:
            return api_error('PERSON_NOT_FOUND', 'La persona no está registrada.', 404)
        try:
            values = _shift_values(request.get_json(silent=True))
            from services.attendance_timesheet import ensure_range_unlocked
            ensure_range_unlocked(person, values['starts_on'], values['ends_on'])
            _reject_shift_overlap(person_id, values)
        except AttendanceError as error:
            return failure(error)
        item = AttendanceShiftAssignment(person_id=person_id, **values)
        db.session.add(item)
        db.session.commit()
        return jsonify({'data': _shift_json(item)}), 201

    @bp.patch('/attendance/people/<int:person_id>/shifts/<int:shift_id>')
    @permission_required('attendance.manage')
    def attendance_update_shift(person_id, shift_id):
        blocked = schema_guard()
        if blocked:
            return blocked
        item = db.session.get(AttendanceShiftAssignment, shift_id)
        if item is None or item.person_id != person_id:
            return api_error('SHIFT_NOT_FOUND', 'El turno no existe.', 404)
        try:
            values = _shift_values(request.get_json(silent=True))
            from services.attendance_timesheet import ensure_range_unlocked
            person = db.session.get(AttendancePerson, person_id)
            ensure_range_unlocked(person, item.starts_on, item.ends_on)
            ensure_range_unlocked(person, values['starts_on'], values['ends_on'])
            _reject_shift_overlap(person_id, values, shift_id)
        except AttendanceError as error:
            return failure(error)
        for key, value in values.items():
            setattr(item, key, value)
        db.session.commit()
        return jsonify({'data': _shift_json(item)})

    @bp.delete('/attendance/people/<int:person_id>/shifts/<int:shift_id>')
    @permission_required('attendance.manage')
    def attendance_remove_shift(person_id, shift_id):
        blocked = schema_guard()
        if blocked:
            return blocked
        item = db.session.get(AttendanceShiftAssignment, shift_id)
        if item is None or item.person_id != person_id:
            return api_error('SHIFT_NOT_FOUND', 'El turno no existe.', 404)
        from services.attendance_timesheet import ensure_range_unlocked
        try:
            ensure_range_unlocked(db.session.get(AttendancePerson, person_id), item.starts_on, item.ends_on)
        except AttendanceError as error:
            return failure(error)
        db.session.delete(item)
        db.session.commit()
        return jsonify({'data': {'id': shift_id}})

    @bp.post('/attendance/people/sync')
    def attendance_sync_people():
        """Concilia el padrón con la lista de usuarios del terminal.

        La usa el agente cuando trae los usuarios del equipo, y también un
        administrador desde la pantalla. Nunca borra a nadie: una persona que
        ya no está en el terminal se marca inactiva desde el padrón, porque
        borrarla arrastraría su historial de marcaciones.
        """
        blocked = schema_guard()
        if blocked:
            return blocked

        device = None
        if _bearer_token():
            try:
                device = authenticated_device()
            except AttendanceError as error:
                return failure(error)
        elif not (
            current_user.is_authenticated
            and current_user.has_permission('attendance.manage')
        ):
            return api_error(
                'PERMISSION_DENIED',
                'No tienes permiso para administrar el personal de asistencia.',
                403,
            )

        body = request.get_json(silent=True)
        rows = body.get('people') if isinstance(body, dict) else None
        if not isinstance(rows, list):
            return api_error(
                'PAYLOAD_INVALID', 'Envía «people» como lista.', 400
            )

        # Clasificación por descarte: producción ya sabe quién es de GRATING y
        # quién de TELECOM, así que el área se deduce de ahí y quien no esté en
        # ese directorio es de oficina. Es opcional y sólo actúa sobre las
        # personas que llegan sin grupo declarado.
        infer = bool(body.get('infer_group'))
        office_group = str(body.get('office_group') or 'OFFICE_SAC').upper()
        if infer and office_group not in ATTENDANCE_GROUPS:
            return api_error(
                'GROUP_INVALID',
                f'«office_group» debe ser uno de: {", ".join(ATTENDANCE_GROUPS)}.',
                422,
            )
        # Con la revisión 0072 la persona nueva llega «Sin asignar»: su área la
        # decide RR. HH., no el sistema por descarte. Sin ella, se conserva la
        # clasificación de siempre para no romper un servidor sin migrar.
        unassigned = get_schema_capabilities().supports_attendance_unassigned
        index = attendance_service.production_group_index() if infer and not unassigned else {}

        created = updated = 0
        inferred = {'produccion': 0, 'descarte': 0, 'sin_asignar': 0}
        try:
            for row in rows:
                existing = AttendancePerson.query.filter_by(
                    hikvision_person_id=str(row.get('hikvision_person_id', ''))
                ).first() if isinstance(row, dict) else None
                if unassigned and existing is None and isinstance(row, dict) and not row.get('attendance_group'):
                    row = {**row, 'attendance_group': UNASSIGNED_GROUP}
                    inferred['sin_asignar'] += 1
                elif infer and existing is None and isinstance(row, dict) and not row.get('attendance_group'):
                    group, source = attendance_service.infer_group(
                        row.get('name'), index, office_group,
                    )
                    row = {**row, 'attendance_group': group}
                    inferred[source] += 1
                values = attendance_service.validate_person_payload(row, existing=existing)
                _, was_created = attendance_service.upsert_person(values)
                created += int(was_created)
                updated += int(not was_created)
            if device is not None:
                attendance_service.touch_device(device)
                if body.get('sync_request') == _iso(device.sync_requested_at) and device.sync_requested_at:
                    device.sync_completed_at = utc_now()
                    device.sync_created_count = created
                    device.sync_updated_count = updated
            db.session.commit()
        except AttendanceError as error:
            db.session.rollback()
            return failure(error)
        except IntegrityError:
            db.session.rollback()
            return api_error(
                'PERSON_CONFLICT',
                'El personal registrado cambió durante la sincronización. Reintenta.',
                409,
            )
        return jsonify({'data': {
            'created': created,
            'updated': updated,
            'total': created + updated,
            'inferred_from_production': inferred['produccion'],
            'inferred_as_office': inferred['descarte'],
            'unassigned': inferred['sin_asignar'],
        }})

    # ------------------------------------------------------------- terminales

    @bp.get('/attendance/devices')
    @permission_required('attendance.devices.manage')
    def attendance_devices():
        blocked = schema_guard()
        if blocked:
            return blocked
        now = utc_now()
        devices = AttendanceDevice.query.order_by(AttendanceDevice.name.asc()).all()
        return jsonify({
            'data': [_device_json(device, now) for device in devices]
        })

    @bp.post('/attendance/devices')
    @permission_required('attendance.devices.manage')
    def attendance_create_device():
        """Da de alta un terminal y devuelve su token **una sola vez**."""
        blocked = schema_guard()
        if blocked:
            return blocked
        body = request.get_json(silent=True) or {}
        name = str(body.get('name') or '').strip()
        if not name:
            return api_error(
                'DEVICE_NAME_REQUIRED', 'Indica el nombre del terminal.', 422
            )
        device = AttendanceDevice(
            name=name,
            model=str(body.get('model') or 'DS-K1T342').strip(),
            location=str(body.get('location') or '').strip(),
            serial_number=str(body.get('serial_number') or '').strip() or None,
            ip_address=str(body.get('ip_address') or '').strip() or None,
            active=True,
        )
        token = attendance_service.issue_ingest_token(device)
        db.session.add(device)
        try:
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            return api_error(
                'DEVICE_SERIAL_TAKEN',
                'Ya existe un terminal con ese número de serie.',
                409,
            )
        return jsonify({
            'data': _device_json(device),
            # Se muestra una vez: sólo se guarda su hash.
            'ingest_token': token,
        }), 201

    @bp.post('/attendance/devices/<int:device_id>/token')
    @permission_required('attendance.devices.manage')
    def attendance_rotate_device_token(device_id):
        blocked = schema_guard()
        if blocked:
            return blocked
        device = db.session.get(AttendanceDevice, device_id)
        if device is None:
            return api_error('DEVICE_NOT_FOUND', 'El terminal no existe.', 404)
        token = attendance_service.issue_ingest_token(device)
        db.session.commit()
        return jsonify({'data': _device_json(device), 'ingest_token': token})

    # ---------------------------------------------------------------- agente

    @bp.post('/attendance/devices/<int:device_id>/sync')
    @permission_required('attendance.devices.manage')
    def attendance_request_sync(device_id):
        blocked = schema_guard()
        if blocked:
            return blocked
        device = db.session.get(AttendanceDevice, device_id)
        if device is None or not device.active:
            return api_error('DEVICE_NOT_FOUND', 'El terminal activo no existe.', 404)
        pending = device.sync_requested_at and (
            not device.sync_completed_at or device.sync_completed_at < device.sync_requested_at
        )
        failed = (pending and device.agent_status == 'SYNC_ERROR' and device.agent_reported_at
                  and device.agent_reported_at >= device.sync_requested_at)
        if pending and not failed and utc_now() - device.sync_requested_at < timedelta(minutes=10):
            # Repetir la petición mientras está pendiente devuelve el mismo
            # comando: no crea una segunda sincronización.
            return jsonify({'data': _device_json(device)}), 202
        device.sync_requested_at = utc_now()
        device.sync_created_count = None
        device.sync_updated_count = None
        if device.agent_status == 'SYNC_ERROR':
            device.agent_status = None
        db.session.commit()
        return jsonify({'data': _device_json(device)}), 202

    @bp.post('/attendance/agent/status')
    @limiter.limit(INGEST_RATE_LIMIT)
    def attendance_agent_status():
        blocked = schema_guard()
        if blocked:
            return blocked
        try:
            device = authenticated_device()
        except AttendanceError as error:
            return failure(error)
        body = request.get_json(silent=True)
        status = body.get('status') if isinstance(body, dict) else None
        if status not in ('CONNECTED', 'UNREACHABLE', 'AUTH_FAILED', 'CLOCK_ERROR', 'SYNC_ERROR'):
            return api_error('STATUS_INVALID', 'El diagnóstico no es válido.', 400)
        device.agent_status = status
        device.agent_reported_at = utc_now()
        db.session.commit()
        return jsonify({'data': _device_json(device)})

    @bp.get('/attendance/agent/session')
    def attendance_agent_session():
        """Comprobación de conexión del agente: qué terminal es y desde cuándo.

        Existe para que instalar el agente tenga una respuesta inmediata —«el
        token sirve, soy la puerta principal»— en vez de tener que esperar a la
        primera marcación real para descubrir que algo estaba mal.
        """
        blocked = schema_guard()
        if blocked:
            return blocked
        try:
            device = authenticated_device()
        except AttendanceError as error:
            return failure(error)
        return jsonify({'data': {
            'device': _device_json(device),
            'server_time': _iso(utc_now()),
            'groups': list(ATTENDANCE_GROUPS),
        }})

    def _ingest(path_token=None):
        """Entrega de marcaciones del terminal. Idempotente y sin sesión.

        Una entrega vacía es un latido válido: confirma que el agente sigue
        vivo aunque nadie haya marcado.
        """
        blocked = schema_guard()
        if blocked:
            return blocked
        try:
            device = authenticated_device(path_token)
            result = attendance_service.ingest(device, request.get_json(silent=True))
            db.session.commit()
        except AttendanceError as error:
            db.session.rollback()
            return failure(error)
        except IntegrityError:
            db.session.rollback()
            # La llave natural del terminal ya tenía ese evento: otra entrega
            # simultánea ganó la carrera. No es un fallo del agente.
            return jsonify({'data': {
                'accepted': 0, 'duplicated': 0, 'rejected': [],
                'conflict': True,
            }}), 200
        except Exception:
            db.session.rollback()
            current_app.logger.exception(
                'attendance_ingest_failed', extra={'device_id': device.id},
            )
            return api_error(
                'INGEST_FAILED', 'No se pudieron registrar las marcaciones.', 500
            )

        if result['rejected']:
            current_app.logger.warning(
                'attendance_ingest_rejected device_id=%s count=%s',
                device.id,
                len(result['rejected']),
            )
        return jsonify({'data': {
            'accepted': len(result['accepted']),
            'duplicated': result['duplicated'],
            'rejected': result['rejected'],
            # Gente dada de baja que volvió a marcar: hay que revisarla.
            'inactive_marked': result.get('inactive_marked', []),
            'events': [_event_json(event) for event in result['accepted']],
        }}), 201 if result['accepted'] else 200

    @bp.post('/attendance/events')
    @limiter.limit(INGEST_RATE_LIMIT)
    def attendance_ingest_events():
        return _ingest()

    @bp.post('/attendance/events/hook/<token>')
    @limiter.limit(INGEST_RATE_LIMIT)
    def attendance_ingest_hook(token):
        """Entrega con el token en la URL, para el terminal que empuja solo.

        La pantalla «HTTP Listening» del DS-K1T342 sólo pide dirección, puerto
        y ruta: no hay dónde escribir una cabecera. Sin esta ruta, el equipo no
        podría entregar por sí mismo y haría falta un PC encendido siempre.

        **Esta URL es el secreto.** Exige HTTPS —en claro viaja en los logs de
        cualquier proxy del camino— y se invalida reemitiendo el token del
        terminal. Se prefiere la cabecera siempre que el firmware la permita;
        esto es el último recurso, no el camino normal.
        """
        return _ingest(path_token=token)
