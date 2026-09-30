"""Horarios configurables y jornada por turno.

Lo que estas pruebas protegen: que una marcación de madrugada cierre la
jornada del turno noche en vez de abrir otra, que cada persona se calcule con
su horario —no con el de su grupo— y que el catálogo de horarios no deje
huérfana a nadie.
"""

from datetime import date, datetime, timedelta

import pytest

from db_config import db
from models.asistencia import (
    AttendanceEvent, AttendancePerson, AttendanceSchedule, AttendanceScheduleDay,
    AttendanceShiftAssignment,
)
from services import attendance_service
from services.attendance_reporting import history_report
from utils.plant_time import PLANT_UTC_OFFSET
from test_attendance_module import attendance_admin, rrhh, terminal, _plant_iso, _auth  # noqa: F401


MONDAY = date(2026, 9, 21)
AFTER = datetime(2026, 9, 29, 12)  # Mucho después: ninguna jornada sigue en curso.


def _utc(day, hour, minute=0):
    return datetime.combine(day, datetime.min.time()).replace(hour=hour, minute=minute) - PLANT_UTC_OFFSET


def _schedule(name, rows, scope=None):
    return AttendanceSchedule(name=name, default_scope=scope, days=[
        AttendanceScheduleDay(
            weekday=weekday, start_minute=start, end_minute=end,
            break_start_minute=break_start, break_end_minute=break_end, jornal_minutes=jornal,
        ) for weekday, start, end, break_start, break_end, jornal in rows
    ])


def _assign(app, person_id, schedule, starts_on=MONDAY - timedelta(days=30)):
    with app.app_context():
        db.session.add(schedule)
        db.session.flush()
        db.session.add(AttendanceShiftAssignment(
            person_id=person_id, schedule_id=schedule.id, starts_on=starts_on,
        ))
        # Dada de alta antes del rango: sus días sin marca también se listan.
        db.session.get(AttendancePerson, person_id).created_at = datetime(2020, 1, 1)
        db.session.commit()
        return schedule.id


def _night():
    return _schedule('Noche 19:00–04:00', [(day, 1140, 240, 0, 60, 480) for day in range(6)])


def _deliver(client, terminal, marks, declared=False):
    events = []
    for serial, (day, hour, minute, kind) in enumerate(marks, start=5000):
        item = {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, hour, minute),
                'hikvision_event_id': serial}
        if declared:
            item['event_type'] = kind
        events.append(item)
    response = client.post('/api/v1/attendance/events', json={'events': events}, headers=_auth(terminal))
    assert response.status_code == 201


def _history(app, day, now=AFTER):
    with app.app_context():
        return {
            (row['date'], row['person_id']): row
            for row in history_report({'from': day.isoformat(), 'to': (day + timedelta(days=1)).isoformat()}, now)['rows']
        }


# ------------------------------------------------------------ turno noche

def test_the_early_morning_mark_closes_the_night_shift(client, app, terminal):
    """El caso que se reportó: entra 19:00, sale 04:30. Una jornada, no dos."""
    _assign(app, terminal['person_id'], _night())
    tuesday = MONDAY + timedelta(days=1)
    _deliver(client, terminal, [(MONDAY, 19, 0, None), (tuesday, 4, 30, None)])

    with app.app_context():
        stored = [event.event_type for event in AttendanceEvent.query.order_by(AttendanceEvent.occurred_at).all()]
        assert stored == ['IN', 'OUT']
        assert all(event.direction_inferred for event in AttendanceEvent.query.all())

    rows = _history(app, MONDAY)
    night = rows[(MONDAY.isoformat(), terminal['person_id'])]
    assert night['status'] == 'COMPLETE'
    assert night['issues'] == []
    assert night['jornal_minutes'] == 480
    assert night['overtime_minutes'] == 0  # reportetsm rounds a 30-minute excess down
    assert rows[(tuesday.isoformat(), terminal['person_id'])]['status'] == 'NO_RECORD'


def test_marks_saved_before_the_fix_are_read_again_by_shift(app, terminal):
    """Las marcaciones viejas se dedujeron por día de calendario: la salida de
    madrugada quedó guardada como ingreso. No se reescriben; se releen."""
    _assign(app, terminal['person_id'], _night())
    tuesday = MONDAY + timedelta(days=1)
    with app.app_context():
        for index, (at, kind) in enumerate([
            (_utc(MONDAY, 19), 'IN'), (_utc(tuesday, 4, 5), 'IN'),
            (_utc(tuesday, 19), 'OUT'), (_utc(tuesday + timedelta(days=1), 4), 'IN'),
        ]):
            db.session.add(AttendanceEvent(
                person_id=terminal['person_id'], device_id=terminal['device_id'],
                hikvision_event_id=100 + index, occurred_at=at, event_type=kind,
            ))
        db.session.commit()

    rows = _history(app, MONDAY)
    for day in (MONDAY, tuesday):
        row = rows[(day.isoformat(), terminal['person_id'])]
        assert row['status'] == 'COMPLETE', day
        assert row['jornal_minutes'] == 480
    with app.app_context():
        # Lo guardado sigue intacto.
        assert [event.event_type for event in AttendanceEvent.query.order_by(AttendanceEvent.occurred_at)] == [
            'IN', 'IN', 'OUT', 'IN',
        ]


def test_marking_the_exit_twice_does_not_open_a_new_workday(client, app, terminal):
    """El caso reportado: salió 18:58 y volvió a pasar el dedo 18:59. La
    segunda es la misma salida, no un ingreso sin salida."""
    _deliver(client, terminal, [(MONDAY, 7, 0, None), (MONDAY, 16, 58, None), (MONDAY, 16, 59, None)])
    with app.app_context():
        stored = [event.event_type for event in AttendanceEvent.query.order_by(AttendanceEvent.occurred_at)]
        assert stored == ['IN', 'OUT', 'OUT']
    row = _history(app, MONDAY)[(MONDAY.isoformat(), terminal['person_id'])]
    assert row['status'] == 'COMPLETE'
    assert 'MISSING_OUT' not in row['issues']


def test_a_quick_return_counts_once_the_workday_closes(client, app, terminal):
    """El caso reportado: salió 13:00, volvió 13:02 y salió 19:00. Con el día
    cerrado, la de 13:02 es un regreso, no un doble toque: la tarde cuenta."""
    _deliver(client, terminal, [
        (MONDAY, 10, 0, None), (MONDAY, 13, 0, None), (MONDAY, 13, 2, None), (MONDAY, 19, 0, None),
    ])
    row = _history(app, MONDAY)[(MONDAY.isoformat(), terminal['person_id'])]
    assert row['status'] == 'COMPLETE'
    assert 'MISSING_OUT' not in row['issues']
    assert [mark['event_type'] for mark in row['marks']] == ['IN', 'OUT', 'IN', 'OUT']
    # 10:00–13:00 y 13:02–19:00, sin el refrigerio: la jornada completa.
    assert row['jornal_minutes'] == 480


def test_leaving_for_an_appointment_and_coming_back_adds_both_stretches(client, app, terminal):
    """Entra 7:00, sale 11:00 a una cita, vuelve 14:00 y sale 16:00."""
    _deliver(client, terminal, [
        (MONDAY, 7, 0, None), (MONDAY, 11, 0, None), (MONDAY, 14, 0, None), (MONDAY, 16, 0, None),
    ])
    row = _history(app, MONDAY)[(MONDAY.isoformat(), terminal['person_id'])]
    assert row['status'] == 'COMPLETE'
    assert [mark['event_type'] for mark in row['marks']] == ['IN', 'OUT', 'IN', 'OUT']
    assert row['jornal_minutes'] == 360  # 4 h + 2 h; el refrigerio cayó fuera


def test_a_double_tap_at_both_ends_still_reads_as_one_workday(client, app, terminal):
    _deliver(client, terminal, [
        (MONDAY, 7, 0, None), (MONDAY, 7, 1, None), (MONDAY, 16, 0, None), (MONDAY, 16, 1, None),
    ])
    row = _history(app, MONDAY)[(MONDAY.isoformat(), terminal['person_id'])]
    assert row['status'] == 'COMPLETE'
    assert row['jornal_minutes'] == 480


def test_a_quick_repeat_today_is_still_read_as_a_double_tap(client, app, terminal):
    """Con la jornada en curso no se adivina: se toma como repetida."""
    _deliver(client, terminal, [(MONDAY, 7, 0, None), (MONDAY, 7, 2, None)])
    with app.app_context():
        rows = history_report({'from': MONDAY.isoformat(), 'to': MONDAY.isoformat()}, _utc(MONDAY, 9, 0))['rows']
    row = next(item for item in rows if item['person_id'] == terminal['person_id'])
    assert row['status'] == 'OPEN'
    assert [mark['event_type'] for mark in row['marks']] == ['IN', 'IN']


def test_a_repeat_stored_as_an_entry_is_read_again_as_the_exit(app, terminal):
    """Lo guardado antes de la corrección: la repetida quedó como ingreso."""
    with app.app_context():
        for index, (at, kind) in enumerate([
            (_utc(MONDAY, 8, 11), 'OUT'), (_utc(MONDAY, 18, 58), 'OUT'), (_utc(MONDAY, 18, 59), 'OUT'),
        ]):
            db.session.add(AttendanceEvent(
                person_id=terminal['person_id'], device_id=terminal['device_id'],
                hikvision_event_id=200 + index, occurred_at=at, event_type=kind,
            ))
        db.session.commit()
    row = _history(app, MONDAY)[(MONDAY.isoformat(), terminal['person_id'])]
    assert 'MISSING_OUT' not in row['issues']
    assert row['status'] == 'COMPLETE'


def test_a_declared_direction_is_never_rewritten(client, app, terminal):
    _assign(app, terminal['person_id'], _night())
    tuesday = MONDAY + timedelta(days=1)
    _deliver(client, terminal, [(MONDAY, 19, 0, 'IN'), (tuesday, 4, 0, 'IN')], declared=True)
    row = _history(app, MONDAY)[(MONDAY.isoformat(), terminal['person_id'])]
    assert row['issues'] == ['MISSING_OUT', 'REPEATED_IN']


def test_at_two_in_the_morning_the_night_worker_is_still_inside(client, app, terminal):
    """El tablero de hoy, de madrugada, muestra la jornada que empezó ayer."""
    _assign(app, terminal['person_id'], _night())
    tuesday = MONDAY + timedelta(days=1)
    _deliver(client, terminal, [(MONDAY, 19, 0, None)])
    with app.app_context():
        people, marks, _devices, windows = attendance_service.day_snapshot(tuesday, now=_utc(tuesday, 2))
        window = windows[terminal['person_id']]
        assert window.day == MONDAY
        assert window.crosses_midnight
        assert [(mark.workday, mark.event_type) for mark in marks] == [(MONDAY, 'IN')]
        # Por la tarde ya rige la jornada del día.
        _people, marks, _devices, windows = attendance_service.day_snapshot(tuesday, now=_utc(tuesday, 15))
        assert windows[terminal['person_id']].day == tuesday
        assert marks == []


def test_a_day_worker_who_stays_past_midnight_keeps_one_workday(client, app, terminal):
    """Trabajó de corrido: entró 07:00 y salió 02:00. La salida es de ayer, y
    el ingreso de las 07:00 del día siguiente abre otra jornada."""
    tuesday = MONDAY + timedelta(days=1)
    _deliver(client, terminal, [(MONDAY, 7, 0, None), (tuesday, 2, 0, None), (tuesday, 7, 0, None)])
    with app.app_context():
        assert [event.event_type for event in AttendanceEvent.query.order_by(AttendanceEvent.occurred_at)] == [
            'IN', 'OUT', 'IN',
        ]
    row = _history(app, MONDAY)[(MONDAY.isoformat(), terminal['person_id'])]
    assert row['status'] == 'COMPLETE'
    assert row['jornal_minutes'] == 480
    assert row['overtime_minutes'] == 360  # payable overtime is capped at six hours


# ---------------------------------------------------- horarios personales

def test_a_personal_schedule_moves_the_late_threshold(client, app, terminal):
    """Prada entra a las 8:00: llegar a las 8:00 no es tardanza, salir a las
    17:00 no es hora extra."""
    _assign(app, terminal['person_id'], _schedule(
        'Planta 08:00–17:00', [(day, 480, 1020, 720, 780, 480) for day in range(6)],
    ))
    _deliver(client, terminal, [(MONDAY, 8, 0, 'IN'), (MONDAY, 17, 0, 'OUT')], declared=True)
    row = _history(app, MONDAY)[(MONDAY.isoformat(), terminal['person_id'])]
    assert row['issues'] == []
    assert row['late_minutes'] == 0
    assert row['jornal_minutes'] == 480
    assert row['overtime_minutes'] == 0
    assert row['schedule'].startswith('Planta 08:00–17:00')


def test_each_weekday_can_have_its_own_hours(client, app, terminal):
    """Yostin: lunes a viernes 08:30–18:30 y el sábado 08:00–12:00."""
    saturday = MONDAY + timedelta(days=5)
    _assign(app, terminal['person_id'], _schedule('Oficina con sábado', [
        *[(day, 510, 1110, 720, 780, 540) for day in range(5)],
        (5, 480, 720, None, None, 240),
    ]))
    _deliver(client, terminal, [(saturday, 8, 0, 'IN'), (saturday, 12, 0, 'OUT')], declared=True)
    with app.app_context():
        row = next(item for item in history_report(
            {'from': saturday.isoformat(), 'to': saturday.isoformat()}, AFTER)['rows']
            if item['person_id'] == terminal['person_id'])
    assert row['jornal_minutes'] == 240
    assert row['overtime_minutes'] == 0
    assert row['issues'] == []


def test_the_assignment_only_rules_inside_its_dates(client, app, terminal):
    _assign(app, terminal['person_id'], _night(), starts_on=MONDAY + timedelta(days=1))
    _deliver(client, terminal, [(MONDAY, 7, 0, 'IN'), (MONDAY, 16, 0, 'OUT')], declared=True)
    row = _history(app, MONDAY)[(MONDAY.isoformat(), terminal['person_id'])]
    assert row['schedule'].startswith('Planta')
    assert row['jornal_minutes'] == 480


# ------------------------------------------------------------- catálogo

def _payload(**overrides):
    body = {'name': 'Oficina 09:00–19:00', 'days': [
        {'weekday': day, 'start': '09:00', 'end': '19:00', 'break_start': '13:00', 'break_end': '14:00'}
        for day in range(5)
    ]}
    body.update(overrides)
    return body


def test_rrhh_reads_but_does_not_edit_schedules(rrhh, migrated_schema):
    assert rrhh.get('/api/v1/attendance/schedules').status_code == 200
    assert rrhh.post('/api/v1/attendance/schedules', json=_payload()).status_code == 403


def test_create_schedule_derives_the_jornal_and_rejects_nonsense(attendance_admin, migrated_schema):
    created = attendance_admin.post('/api/v1/attendance/schedules', json=_payload())
    assert created.status_code == 201
    data = created.get_json()['data']
    assert data['days'][0]['jornal_minutes'] == 540
    assert data['summary'] == 'Lun a Vie 09:00–19:00'
    assert attendance_admin.post('/api/v1/attendance/schedules', json=_payload()).status_code == 409
    bad_break = _payload(name='Otro', days=[{'weekday': 0, 'start': '09:00', 'end': '12:00',
                                             'break_start': '13:00', 'break_end': '14:00'}])
    assert attendance_admin.post('/api/v1/attendance/schedules', json=bad_break).status_code == 422
    assert attendance_admin.post('/api/v1/attendance/schedules', json=_payload(name='X', days=[])).status_code == 422
    night = attendance_admin.post('/api/v1/attendance/schedules', json={'name': 'Noche 19:00–05:00', 'days': [
        {'weekday': 0, 'start': '19:00', 'end': '05:00', 'break_start': '00:00', 'break_end': '01:00'}]})
    assert night.status_code == 201
    assert night.get_json()['data']['days'][0] == {
        'weekday': 0, 'start': '19:00', 'end': '05:00', 'break_start': '00:00', 'break_end': '01:00',
        'jornal_minutes': 540, 'crosses_midnight': True,
    }


def test_a_schedule_in_use_cannot_be_deleted(attendance_admin, app, terminal):
    schedule_id = _assign(app, terminal['person_id'], _night())
    assert attendance_admin.delete(f'/api/v1/attendance/schedules/{schedule_id}').status_code == 409
    people = attendance_admin.get('/api/v1/attendance/people').get_json()['data']
    assert people[0]['shift_assignments'][0]['schedule_name'] == 'Noche 19:00–04:00'


def test_the_default_schedule_can_be_edited_but_not_deleted(attendance_admin, app, migrated_schema):
    with app.app_context():
        plant = _schedule('Planta', [(day, 420, 960, 720, 780, 480) for day in range(6)], scope='PLANT')
        db.session.add(plant)
        db.session.commit()
        plant_id = plant.id
    assert attendance_admin.delete(f'/api/v1/attendance/schedules/{plant_id}').status_code == 422
    assert attendance_admin.patch(f'/api/v1/attendance/schedules/{plant_id}',
                                  json=_payload(name='Planta', active=False)).status_code == 422
    edited = attendance_admin.patch(f'/api/v1/attendance/schedules/{plant_id}', json=_payload(name='Planta'))
    assert edited.status_code == 200
    assert edited.get_json()['data']['default_scope'] == 'PLANT'


def test_today_carries_each_persons_schedule(attendance_admin, terminal):
    person = attendance_admin.get('/api/v1/attendance/today').get_json()['data']['people'][0]
    assert person['schedule']['name'] == 'Planta'
    assert person['schedule']['jornal_minutes'] in (0, 480)


# ------------------------------------------------------------- migración

def test_schedules_migration_translates_night_shifts_and_reverts():
    from importlib import import_module
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from sqlalchemy import create_engine, inspect, text

    migration = import_module('migrations.versions.20260924_0061_attendance_schedules')
    engine = create_engine('sqlite://')
    with engine.begin() as connection:
        connection.execute(text('CREATE TABLE attendance_people (id INTEGER PRIMARY KEY, name VARCHAR(120) NOT NULL)'))
        connection.execute(text(
            'CREATE TABLE attendance_shift_assignments (id INTEGER PRIMARY KEY, person_id INTEGER NOT NULL, '
            'shift_code VARCHAR(20) NOT NULL, starts_on DATE NOT NULL, ends_on DATE, '
            "CONSTRAINT ck_attendance_shift_code CHECK (shift_code IN ('NIGHT_19_04', 'NIGHT_18_03')))"
        ))
        connection.execute(text(
            'CREATE TABLE attendance_events (id INTEGER PRIMARY KEY, person_id INTEGER NOT NULL, '
            "event_type VARCHAR(10) NOT NULL)"
        ))
        connection.execute(text("INSERT INTO attendance_people (id, name) VALUES (1, 'Operario')"))
        connection.execute(text(
            "INSERT INTO attendance_shift_assignments (id, person_id, shift_code, starts_on) "
            "VALUES (1, 1, 'NIGHT_18_03', '2026-09-01')"
        ))
        connection.execute(text("INSERT INTO attendance_events (id, person_id, event_type) VALUES (1, 1, 'IN')"))
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
        names = [row[0] for row in connection.execute(text('SELECT name FROM attendance_schedules ORDER BY id'))]
        assert names == ['Planta', 'Oficina', 'Noche 19:00–04:00', 'Noche 18:00–03:00']
        assigned = connection.execute(text(
            'SELECT s.name FROM attendance_shift_assignments a JOIN attendance_schedules s ON s.id = a.schedule_id'
        )).scalar()
        assert assigned == 'Noche 18:00–03:00'
        assert connection.execute(text('SELECT COUNT(*) FROM attendance_schedule_days')).scalar() == 23
        assert 'direction_inferred' in {c['name'] for c in inspect(connection).get_columns('attendance_events')}
        assert connection.execute(text('SELECT event_type FROM attendance_events')).scalar() == 'IN'
        with Operations.context(MigrationContext.configure(connection)):
            migration.downgrade()
        assert 'attendance_schedules' not in inspect(connection).get_table_names()
        assert connection.execute(text('SELECT shift_code FROM attendance_shift_assignments')).scalar() == 'NIGHT_18_03'
        assert connection.execute(text('SELECT event_type FROM attendance_events')).scalar() == 'IN'
