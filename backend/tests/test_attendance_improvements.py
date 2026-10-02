"""Cross-view contracts for reversible status, reviewed hours and dated rules."""

from datetime import datetime, timedelta, timezone

from db_config import db
from models.asistencia import (
    AttendanceEvent, AttendancePerson, AttendanceSchedule,
    AttendanceScheduleDay, AttendanceShiftAssignment, AttendanceTimesheetPeriod,
)
from models.usuario import PermisoSistema, RolSistema, Usuario
from services.attendance_schedules import ScheduleBook
from utils.plant_time import plant_day
from test_attendance_module import attendance_admin, rrhh, terminal, _plant_iso, _auth  # noqa: F401


def _administration_approver(app, *, can_prepare=False):
    with app.app_context():
        user = Usuario(username='aprobador_asistencia', nombre='Administración', rol='viewer',
                       activo=True, password_hash='x')
        role = RolSistema(clave='rol_aprobador_asistencia', nombre='Aprobador', activo=True)
        permissions = []
        keys = ('attendance.view', 'attendance.approve') + (('attendance.justify',) if can_prepare else ())
        for key in keys:
            permission = PermisoSistema.query.filter_by(clave=key).first()
            if permission is None:
                permission = PermisoSistema(clave=key, nombre=key)
                db.session.add(permission)
            permissions.append(permission)
        role.permisos = permissions
        user.roles = [role]
        db.session.add(user)
        db.session.commit()
        return user.id


def _login_as(client, user_id):
    with client.session_transaction() as session:
        session['_user_id'] = str(user_id)
        session['_fresh'] = True


def _workday():
    day = plant_day() - timedelta(days=1)
    while day.weekday() == 6:
        day -= timedelta(days=1)
    return day


def test_manual_deactivation_survives_marks_and_roster_sync(client, attendance_admin, app, terminal):
    person_id = terminal['person_id']
    path = f'/api/v1/attendance/people/{person_id}'
    # La marcación es de hace un instante y no de las 07:00: de madrugada, las
    # 07:00 de hoy todavía son futuro y el historial no muestra marcaciones
    # futuras, así que la prueba fallaba según la hora a la que corría.
    marked_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    day = plant_day(marked_at)
    window = f'from={day.isoformat()}&to={day.isoformat()}'
    assert attendance_admin.patch(path, json={'active': False}).status_code == 422
    changed = attendance_admin.patch(path, json={
        'active': False, 'status_reason': 'Terminó el contrato', 'effective_on': day.isoformat(),
    })
    assert changed.status_code == 200
    assert changed.get_json()['data']['inactive_reason'] == 'Terminó el contrato'

    delivered = client.post('/api/v1/attendance/events', headers=_auth(terminal), json={'events': [{
        'hikvision_person_id': '1001', 'occurred_at': marked_at.isoformat(),
        'hikvision_event_id': 99001, 'event_type': 'IN',
    }]})
    assert delivered.get_json()['data']['inactive_marked'] == ['1001']
    synced = attendance_admin.post('/api/v1/attendance/people/sync', json={'people': [{
        'hikvision_person_id': '1001', 'name': 'Persona sincronizada',
        'attendance_group': 'PRODUCTION', 'active': True,
    }]})
    assert synced.status_code == 200
    with app.app_context():
        assert db.session.get(AttendancePerson, person_id).active is False
        assert AttendanceEvent.query.filter_by(person_id=person_id).count() == 1
    assert attendance_admin.get('/api/v1/attendance/today').get_json()['data']['people'] == []
    assert attendance_admin.get(f'/api/v1/attendance/history?{window}').get_json()['data']['total'] == 0
    assert attendance_admin.get(f'/api/v1/attendance/history?{window}&include_inactive=true').get_json()['data']['total'] == 1
    alerts = attendance_admin.get(f'/api/v1/attendance/history?{window}&incidents=true').get_json()['data']['rows']
    assert len(alerts) == 1 and 'INACTIVE_MARK' in alerts[0]['issues']

    restored = attendance_admin.patch(path, json={'active': True, 'status_reason': 'Nuevo contrato'})
    assert restored.status_code == 200
    assert restored.get_json()['data']['inactive_since'] is None
    assert attendance_admin.get('/api/v1/attendance/history').get_json()['data']['total'] == 1
    assert 'INACTIVE_MARK' in attendance_admin.get('/api/v1/attendance/history?incidents=true').get_json()['data']['rows'][0]['issues']


def test_closed_timesheet_keeps_approved_hours_and_rejects_edits(client, app, rrhh, terminal):
    day = _workday()
    with app.app_context():
        db.session.get(AttendancePerson, terminal['person_id']).created_at = datetime(2020, 1, 1)
        db.session.commit()
    delivered = client.post('/api/v1/attendance/events', headers=_auth(terminal), json={'events': [
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 7, 0), 'hikvision_event_id': 99011, 'event_type': 'IN'},
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 16, 0), 'hikvision_event_id': 99012, 'event_type': 'OUT'},
    ]})
    assert delivered.status_code == 201
    period = {'from': day.isoformat(), 'to': day.isoformat(), 'group': 'PRODUCTION'}
    response = rrhh.post('/api/v1/attendance/timesheet/period', json={**period, 'action': 'REVIEW'})
    assert response.status_code == 200, response.get_json()
    assert rrhh.post('/api/v1/attendance/timesheet/period', json={**period, 'action': 'APPROVE'}).status_code == 403
    _login_as(client, _administration_approver(app))
    for action in ('APPROVE', 'CLOSE'):
        response = client.post('/api/v1/attendance/timesheet/period', json={**period, 'action': action})
        assert response.status_code == 200, response.get_json()
    sheet = rrhh.get(f'/api/v1/attendance/timesheet?from={day}&to={day}&group=PRODUCTION').get_json()['data']
    assert sheet['period']['status'] == 'CLOSED'
    exported = rrhh.get(f'/api/v1/attendance/report?from={day}&to={day}&group=PRODUCTION&kind=timesheet').get_json()['data']
    assert exported['period_status'] == 'CLOSED'
    cell = sheet['people'][0]['days'][day.isoformat()]
    assert exported['rows'][0]['jornal_minutes'] == cell['jornal_minutes']
    with app.app_context():
        db.session.get(AttendancePerson, terminal['person_id']).active = False
        db.session.commit()
    frozen = rrhh.get(f'/api/v1/attendance/report?from={day}&to={day}&group=PRODUCTION&kind=timesheet').get_json()['data']
    assert frozen['population_basis'] == 'APPROVED_SNAPSHOT'
    assert frozen['rows'][0]['jornal_minutes'] == cell['jornal_minutes']
    assert 'payroll_type' in frozen['rows'][0]
    with app.app_context():
        _login_as(client, Usuario.query.filter_by(username='rrhh').one().id)
    adjustment = rrhh.put(f'/api/v1/attendance/people/{terminal["person_id"]}/timesheet/{day}', json={
        'jornal_minutes': 480, 'overtime_minutes': 0, 'note': 'Cambio posterior',
    })
    assert adjustment.status_code == 409


def test_system_admin_can_approve_a_complete_period_it_sent_to_review(client, app, terminal):
    day = _workday()
    with app.app_context():
        db.session.get(AttendancePerson, terminal['person_id']).created_at = datetime(2020, 1, 1)
        db.session.commit()
    delivered = client.post('/api/v1/attendance/events', headers=_auth(terminal), json={'events': [
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 7, 0), 'hikvision_event_id': 99111, 'event_type': 'IN'},
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 16, 0), 'hikvision_event_id': 99112, 'event_type': 'OUT'},
    ]})
    assert delivered.status_code == 201
    _login_as(client, _administration_approver(app, can_prepare=True))
    period = {'from': day.isoformat(), 'to': day.isoformat(), 'group': 'PRODUCTION'}
    for action in ('REVIEW', 'APPROVE'):
        response = client.post('/api/v1/attendance/timesheet/period', json={**period, 'action': action})
        assert response.status_code == 200, response.get_json()


def test_reviewed_no_record_leaves_incident_queue_and_tareo(rrhh, app, terminal):
    day = _workday()
    with app.app_context():
        db.session.get(AttendancePerson, terminal['person_id']).created_at = datetime(2020, 1, 1)
        db.session.commit()
    base = f'/api/v1/attendance/history?from={day}&to={day}&incidents=true'
    assert rrhh.get(base).get_json()['data']['rows'][0]['issues'] == ['NO_RECORD']
    response = rrhh.put(f'/api/v1/attendance/people/{terminal["person_id"]}/incidents/{day}/NO_RECORD', json={
        'status': 'DISMISSED', 'note': 'Día revisado con RR. HH.',
    })
    assert response.status_code == 200
    assert rrhh.get(base).get_json()['data']['rows'] == []
    sheet = rrhh.get(f'/api/v1/attendance/timesheet?from={day}&to={day}').get_json()['data']
    assert sheet['summary']['to_review'] == 0


def test_adjusting_hours_does_not_silence_the_original_incident(client, rrhh, app, terminal):
    day = _workday()
    with app.app_context():
        db.session.get(AttendancePerson, terminal['person_id']).created_at = datetime(2020, 1, 1)
        db.session.commit()
    marked = client.post('/api/v1/attendance/events', headers=_auth(terminal), json={'events': [{
        'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 7, 0),
        'hikvision_event_id': 99301, 'event_type': 'IN',
    }]})
    assert marked.status_code == 201
    adjusted = rrhh.put(f'/api/v1/attendance/people/{terminal["person_id"]}/timesheet/{day}', json={
        'jornal_minutes': 480, 'overtime_minutes': 0, 'note': 'Salida confirmada por supervisor',
    })
    assert adjusted.status_code == 200
    sheet = rrhh.get(f'/api/v1/attendance/timesheet?from={day}&to={day}').get_json()['data']
    assert sheet['people'][0]['days'][day.isoformat()]['state'] == 'ADJUSTED'
    assert sheet['summary']['to_review'] == 1
    pending = rrhh.get(f'/api/v1/attendance/history?from={day}&to={day}&incidents=true').get_json()['data']
    assert pending['rows'][0]['issues'] == ['MISSING_OUT']


def test_schedule_edit_keeps_the_rule_of_prior_days(attendance_admin, app, terminal):
    previous = _workday()
    today = plant_day()
    with app.app_context():
        schedule = AttendanceSchedule(name='Turno especial', days=[AttendanceScheduleDay(
            weekday=previous.weekday(), start_minute=420, end_minute=960, jornal_minutes=480,
        )])
        db.session.add(schedule)
        db.session.flush()
        db.session.add(AttendanceShiftAssignment(
            person_id=terminal['person_id'], schedule_id=schedule.id, starts_on=previous,
        ))
        db.session.commit()
        schedule_id = schedule.id
    updated = attendance_admin.patch(f'/api/v1/attendance/schedules/{schedule_id}', json={
        'name': 'Turno especial', 'effective_on': today.isoformat(),
        'days': [{'weekday': previous.weekday(), 'start': '08:00', 'end': '17:00'}],
    })
    assert updated.status_code == 200, updated.get_json()
    with app.app_context():
        person = db.session.get(AttendancePerson, terminal['person_id'])
        book = ScheduleBook([person.id], previous, today)
        assert book.schedule_for(person, previous).days[0].start_minute == 420
        assert book.schedule_for(person, today).days[0].start_minute == 480


def test_unrelated_closed_period_does_not_block_a_schedule(attendance_admin, app, migrated_schema):
    today = plant_day()
    with app.app_context():
        schedule = AttendanceSchedule(name='Turno planta', default_scope='PLANT', days=[AttendanceScheduleDay(
            weekday=today.weekday(), start_minute=420, end_minute=960, jornal_minutes=480,
        )])
        db.session.add(schedule)
        db.session.add(AttendanceTimesheetPeriod(
            starts_on=today, ends_on=today, attendance_group='OFFICE_SAC', status='CLOSED',
        ))
        db.session.commit()
        schedule_id = schedule.id
    updated = attendance_admin.patch(f'/api/v1/attendance/schedules/{schedule_id}', json={
        'name': 'Turno planta', 'effective_on': today.isoformat(),
        'days': [{'weekday': today.weekday(), 'start': '08:00', 'end': '17:00'}],
    })
    assert updated.status_code == 200, updated.get_json()


def test_today_uses_the_same_day_calculation_as_history(client, attendance_admin, app, terminal):
    day = _workday()
    with app.app_context():
        db.session.get(AttendancePerson, terminal['person_id']).created_at = datetime(2020, 1, 1)
        db.session.commit()
    delivered = client.post('/api/v1/attendance/events', headers=_auth(terminal), json={'events': [
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 7, 0), 'hikvision_event_id': 99101, 'event_type': 'IN'},
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 16, 0), 'hikvision_event_id': 99102, 'event_type': 'OUT'},
    ]})
    assert delivered.status_code == 201
    current = attendance_admin.get(f'/api/v1/attendance/today?date={day}').get_json()['data']['people'][0]['calculated']
    historical = attendance_admin.get(f'/api/v1/attendance/history?from={day}&to={day}').get_json()['data']['rows'][0]
    assert current['jornal_minutes'] == historical['jornal_minutes']
    assert current['overtime_minutes'] == historical['overtime_minutes']
    assert current['late_minutes'] == historical['late_minutes']


def test_failed_terminal_sync_can_retry_and_shows_processed_counts(client, attendance_admin, terminal):
    path = f'/api/v1/attendance/devices/{terminal["device_id"]}/sync'
    first = attendance_admin.post(path, json={}).get_json()['data']['sync_requested_at']
    failed = client.post('/api/v1/attendance/agent/status', headers=_auth(terminal), json={'status': 'SYNC_ERROR'})
    assert failed.status_code == 200
    second = attendance_admin.post(path, json={}).get_json()['data']['sync_requested_at']
    assert second != first
    synced = client.post('/api/v1/attendance/people/sync', headers=_auth(terminal), json={
        'people': [], 'sync_request': second,
    })
    assert synced.status_code == 200
    device = next(item for item in attendance_admin.get('/api/v1/attendance/devices').get_json()['data']
                  if item['id'] == terminal['device_id'])
    assert device['sync_created_count'] == 0
    assert device['sync_updated_count'] == 0
    assert device['sync_completed_at'] is not None
