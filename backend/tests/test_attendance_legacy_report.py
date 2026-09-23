"""Reglas del reporte anterior y límites para datos de personal."""
from datetime import date, datetime, timedelta
from types import SimpleNamespace

from db_config import db
from models.asistencia import AttendanceEvent, AttendancePerson, AttendanceShiftAssignment
from services.attendance_legacy_report import build_report, report_day, rounded_extra, shift_for
from utils.plant_time import PLANT_UTC_OFFSET
from test_attendance_module import attendance_admin, terminal, _plant_iso, _auth


def person():
    return SimpleNamespace(id=1, hikvision_person_id='1001', name='Prueba', attendance_group='PRODUCTION', report_company=None, report_contract=None)


def event(day, hour, minute, kind, identifier):
    local = datetime.combine(day, datetime.min.time()).replace(hour=hour, minute=minute)
    return SimpleNamespace(id=identifier, occurred_at=local - PLANT_UTC_OFFSET, event_type=kind, source='DEVICE')


def test_extra_rounding_boundaries_and_six_hour_cap():
    assert [rounded_extra(n) for n in (1, 34, 35, 50, 51, 59, 60)] == [0, 0, 30, 30, 60, 60, 60]
    day = date(2026, 9, 21)
    row = report_day(person(), day, [event(day, 7, 0, 'IN', 1), event(day, 23, 0, 'OUT', 2)], 'DAY_PLANT', False, datetime(2026, 9, 23))
    assert row['jornal_minutes'] == 480
    assert row['overtime_minutes'] == 360


def test_jornal_grace_and_half_hour_reduction():
    day = date(2026, 9, 21)
    near = report_day(person(), day, [event(day, 7, 0, 'IN', 1), event(day, 15, 50, 'OUT', 2)], 'DAY_PLANT', False, datetime(2026, 9, 23))
    short = report_day(person(), day, [event(day, 7, 0, 'IN', 1), event(day, 15, 49, 'OUT', 2)], 'DAY_PLANT', False, datetime(2026, 9, 23))
    assert near['jornal_minutes'] == 480
    assert short['jornal_minutes'] == 450


def test_duplicate_mark_is_flagged_without_double_counting():
    day = date(2026, 9, 21)
    row = report_day(person(), day, [event(day, 7, 0, 'IN', 1), event(day, 7, 2, 'IN', 2), event(day, 16, 0, 'OUT', 3)], 'DAY_PLANT', False, datetime(2026, 9, 23))
    assert row['jornal_minutes'] == 480
    assert row['event_count'] == 3
    assert row['marks'][1]['duplicate'] is True
    assert row['issues'] == ['DUPLICATE_MARK']


def test_holiday_and_missing_record_are_not_automatic_absences():
    day = date(2026, 4, 2)
    holiday = report_day(person(), day, [event(day, 7, 0, 'IN', 1), event(day, 15, 0, 'OUT', 2)], 'DAY_PLANT', True, datetime(2026, 9, 23))
    missing = report_day(person(), date(2026, 9, 21), [], 'DAY_PLANT', False, datetime(2026, 9, 23))
    assert holiday['special_minutes'] == 480 and holiday['jornal_minutes'] == 0
    assert missing['status'] == 'NO_RECORD' and missing['issues'] == []


def test_previous_report_uses_general_day_schedule_even_for_office_and_saturday():
    office = person()
    office.attendance_group = 'OFFICE_ADMIN'
    saturday = date(2026, 9, 19)
    code = shift_for(office, saturday, {})
    row = report_day(office, saturday, [event(saturday, 7, 0, 'IN', 1), event(saturday, 16, 0, 'OUT', 2)], code, False, datetime(2026, 9, 23))
    assert code == 'DAY_PLANT'
    assert row['jornal_minutes'] == 480
    assert row['special_minutes'] == 0


def test_night_shift_attributes_morning_exit_to_previous_day(app, migrated_schema):
    with app.app_context():
        day = date(2026, 9, 21)
        worker = AttendancePerson(hikvision_person_id='night', name='Operario nocturno', attendance_group='GRATING', created_at=datetime(2020, 1, 1))
        db.session.add(worker)
        db.session.flush()
        db.session.add(AttendanceShiftAssignment(person_id=worker.id, shift_code='NIGHT_18_03', starts_on=day))
        entry = event(day, 18, 0, 'IN', 1)
        exit_mark = event(day + timedelta(days=1), 3, 0, 'OUT', 2)
        db.session.add_all([
            AttendanceEvent(person_id=worker.id, device_id=1, occurred_at=entry.occurred_at, event_type='IN'),
            AttendanceEvent(person_id=worker.id, device_id=1, occurred_at=exit_mark.occurred_at, event_type='OUT'),
        ])
        # Existing events require a device row.
        from models.asistencia import AttendanceDevice
        db.session.add(AttendanceDevice(id=1, name='Equipo', model='Prueba'))
        db.session.commit()
        report = build_report({'from': day.isoformat(), 'to': day.isoformat()}, datetime(2026, 9, 23))
        row = next(row for row in report['rows'] if row['person_id'] == worker.id)
        assert row['shift'] == 'NIGHT_18_03'
        assert row['event_count'] == 2
        assert row['jornal_minutes'] == 480


def test_shift_assignment_requires_manager_and_rejects_overlap(client, attendance_admin, app, terminal):
    url = f'/api/v1/attendance/people/{terminal["person_id"]}/shifts'
    first = {'shift_code': 'NIGHT_19_04', 'starts_on': '2026-05-15', 'ends_on': '2026-05-31'}
    assert attendance_admin.post(url, json=first).status_code == 201
    assert attendance_admin.post(url, json={**first, 'starts_on': '2026-05-20'}).status_code == 409
    edit_url = url + '/1'
    assert attendance_admin.patch(edit_url, json={**first, 'ends_on': '2026-05-20'}).status_code == 200
    assert attendance_admin.get('/api/v1/attendance/people').get_json()['data'][0]['shift_assignments'][0]['ends_on'] == '2026-05-20'


def test_report_endpoint_requires_view_and_keeps_original_marks(client, attendance_admin, terminal):
    day = date(2026, 9, 21)
    client.post('/api/v1/attendance/events', headers=_auth(terminal), json={'events': [
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 7, 0), 'hikvision_event_id': 9911, 'event_type': 'IN'},
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 16, 0), 'hikvision_event_id': 9912, 'event_type': 'OUT'},
    ]})
    data = attendance_admin.get(f'/api/v1/attendance/report?from={day}&to={day}').get_json()['data']
    assert data['rows'][0]['jornal_minutes'] == 480
    assert len(data['marks']) == 2
    assert all('marks' not in row for row in data['rows'])


def test_reporting_migration_is_additive_and_reversible_on_disposable_sqlite():
    from importlib import import_module
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from sqlalchemy import create_engine, inspect, text

    migration = import_module('migrations.versions.20260922_0058_attendance_reporting_profiles')
    engine = create_engine('sqlite://')
    with engine.begin() as connection:
        connection.execute(text('CREATE TABLE attendance_people (id INTEGER PRIMARY KEY, name VARCHAR(120) NOT NULL)'))
        connection.execute(text("INSERT INTO attendance_people (id, name) VALUES (1, 'Operario')"))
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
        tables = set(inspect(connection).get_table_names())
        assert {'attendance_shift_assignments', 'attendance_report_holidays'} <= tables
        assert {'report_company', 'report_contract'} <= {column['name'] for column in inspect(connection).get_columns('attendance_people')}
        assert connection.execute(text('SELECT name FROM attendance_people WHERE id = 1')).scalar() == 'Operario'
        assert connection.execute(text('SELECT COUNT(*) FROM attendance_report_holidays')).scalar() == 2
        with Operations.context(MigrationContext.configure(connection)):
            migration.downgrade()
        assert 'attendance_shift_assignments' not in inspect(connection).get_table_names()
        assert connection.execute(text('SELECT name FROM attendance_people WHERE id = 1')).scalar() == 'Operario'
