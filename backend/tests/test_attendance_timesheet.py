"""Tareo: la hoja persona × día que RR. HH. llenaba a mano.

Protege que las cifras salgan de las marcaciones con las mismas reglas del
reporte, que lo que hay que revisar quede señalado sin declararse falta, y que
el filtro por grupo deje fuera a los demás.
"""

from datetime import date, datetime, timedelta

from db_config import db
from models.asistencia import AttendanceJustification, AttendancePerson
from services.attendance_timesheet import build_timesheet
from test_attendance_module import attendance_admin, rrhh, terminal, _plant_iso, _auth  # noqa: F401


MONDAY = date(2026, 9, 21)
NOW = datetime(2026, 9, 29, 12)


def _deliver(client, terminal, marks, person='1001', start=7000):
    events = [{'hikvision_person_id': person, 'occurred_at': _plant_iso(day, hour, minute),
               'hikvision_event_id': start + index, 'event_type': kind}
              for index, (day, hour, minute, kind) in enumerate(marks)]
    assert client.post('/api/v1/attendance/events', json={'events': events},
                       headers=_auth(terminal)).status_code == 201


def _since_before(app, person_id):
    with app.app_context():
        db.session.get(AttendancePerson, person_id).created_at = datetime(2020, 1, 1)
        db.session.commit()


def test_a_week_becomes_one_row_with_daily_hours_and_totals(client, app, terminal):
    _since_before(app, terminal['person_id'])
    tuesday, sunday = MONDAY + timedelta(days=1), MONDAY + timedelta(days=6)
    _deliver(client, terminal, [
        (MONDAY, 7, 0, 'IN'), (MONDAY, 19, 0, 'OUT'),      # 8 h + 3 h extras
        (tuesday, 7, 0, 'IN'),                              # sin salida: a revisar
        (sunday, 8, 0, 'IN'), (sunday, 12, 0, 'OUT'),       # domingo: dominical
    ])
    with app.app_context():
        sheet = build_timesheet({'from': MONDAY.isoformat(), 'to': sunday.isoformat(), 'group': 'PRODUCTION'}, NOW)
    assert [day['date'] for day in sheet['days']][0] == MONDAY.isoformat()
    assert sheet['days'][-1]['sunday'] is True
    row = sheet['people'][0]
    monday_cell = row['days'][MONDAY.isoformat()]
    assert (monday_cell['jornal_minutes'], monday_cell['overtime_minutes'], monday_cell['state']) == (480, 180, 'OK')
    assert row['days'][tuesday.isoformat()]['state'] == 'REVIEW'
    assert row['days'][(MONDAY + timedelta(days=2)).isoformat()]['state'] == 'NO_RECORD'
    assert row['days'][sunday.isoformat()]['special_minutes'] == 240
    assert row['totals']['overtime_minutes'] == 180
    assert row['totals']['special_minutes'] == 240
    assert row['review'] >= 2
    assert sheet['summary']['to_review'] == 1


def test_a_justified_day_stops_asking_for_review_and_adds_manual_hours(client, app, terminal):
    _since_before(app, terminal['person_id'])
    with app.app_context():
        db.session.add(AttendanceJustification(
            person_id=terminal['person_id'], day=MONDAY, reason='OBRA', jornal_minutes=480,
        ))
        db.session.commit()
    with app.app_context():
        sheet = build_timesheet({'from': MONDAY.isoformat(), 'to': MONDAY.isoformat()}, NOW)
    cell = sheet['people'][0]['days'][MONDAY.isoformat()]
    assert cell['state'] == 'JUSTIFIED'
    assert cell['justification']['reason'] == 'OBRA'
    assert cell['jornal_minutes'] == 480 and cell['manual'] is True
    assert sheet['summary']['to_review'] == 0


def test_the_group_filter_leaves_other_groups_out(client, app, terminal):
    with app.app_context():
        db.session.add(AttendancePerson(hikvision_person_id='2002', name='Oficina', attendance_group='OFFICE_SAC',
                                        created_at=datetime(2020, 1, 1)))
        db.session.commit()
    _since_before(app, terminal['person_id'])
    with app.app_context():
        sheet = build_timesheet({'from': MONDAY.isoformat(), 'to': MONDAY.isoformat(), 'group': 'PRODUCTION'}, NOW)
    assert [row['code'] for row in sheet['people']] == ['1001']


def test_the_endpoint_requires_view_and_rejects_long_ranges(client, rrhh, terminal):
    assert rrhh.get('/api/v1/attendance/timesheet?group=PRODUCTION').status_code == 200
    today = date.today()
    far = (today - timedelta(days=40)).isoformat()
    assert rrhh.get(f'/api/v1/attendance/timesheet?from={far}&to={today.isoformat()}').status_code == 400


def test_planilla_comes_first_and_each_block_is_alphabetical(client, app, terminal):
    with app.app_context():
        base = db.session.get(AttendancePerson, terminal['person_id'])
        base.name, base.payroll_type, base.created_at = 'Cabrera Carlos, David', 'RHP', datetime(2020, 1, 1)
        for code, name, payroll in (('2001', 'Valderrama Alva, Sergio', 'PLANILLA'),
                                    ('2002', 'Lamper Torres, Jose Ali', 'PLANILLA'),
                                    ('2003', 'Barzola Camarena, Jesus', None)):
            db.session.add(AttendancePerson(hikvision_person_id=code, name=name, payroll_type=payroll,
                                            attendance_group='PRODUCTION', created_at=datetime(2020, 1, 1)))
        db.session.commit()
    with app.app_context():
        sheet = build_timesheet({'from': MONDAY.isoformat(), 'to': MONDAY.isoformat(), 'group': 'PRODUCTION'}, NOW)
    assert [row['name'] for row in sheet['people']] == [
        'Lamper Torres, Jose Ali', 'Valderrama Alva, Sergio', 'Cabrera Carlos, David', 'Barzola Camarena, Jesus',
    ]
    assert sheet['people'][0]['payroll_type'] == 'PLANILLA'


def test_rrhh_sets_the_hours_of_a_day_without_touching_the_marks(client, app, rrhh, terminal):
    _since_before(app, terminal['person_id'])
    _deliver(client, terminal, [(MONDAY, 7, 0, 'IN')])  # olvidó marcar la salida
    url = f'/api/v1/attendance/people/{terminal["person_id"]}/timesheet/{MONDAY.isoformat()}'
    saved = rrhh.put(url, json={'jornal_minutes': 480, 'overtime_minutes': 60, 'note': 'Salió 17:00 según supervisor'})
    assert saved.status_code == 200
    body = saved.get_json()['data']
    assert body['calculated_jornal_minutes'] == 0
    assert body['updated_by'] == 'Recursos Humanos'
    with app.app_context():
        sheet = build_timesheet({'from': MONDAY.isoformat(), 'to': MONDAY.isoformat()}, NOW)
        from models.asistencia import AttendanceEvent
        assert AttendanceEvent.query.count() == 1
    cell = sheet['people'][0]['days'][MONDAY.isoformat()]
    assert (cell['state'], cell['jornal_minutes'], cell['overtime_minutes']) == ('ADJUSTED', 480, 60)
    assert cell['adjustment']['note'] == 'Salió 17:00 según supervisor'
    assert cell['adjustment_history'][0]['action'] == 'SAVE'
    assert cell['adjustment_history'][0]['changed_by'] == 'Recursos Humanos'
    assert sheet['people'][0]['review'] == 1  # ajustar horas no resuelve la marcación faltante
    assert rrhh.put(url, json={'jornal_minutes': 900, 'overtime_minutes': 600}).status_code == 422
    assert rrhh.delete(url).status_code == 200
    with app.app_context():
        sheet = build_timesheet({'from': MONDAY.isoformat(), 'to': MONDAY.isoformat()}, NOW)
    assert sheet['people'][0]['days'][MONDAY.isoformat()]['state'] == 'REVIEW'
    assert [entry['action'] for entry in sheet['people'][0]['days'][MONDAY.isoformat()]['adjustment_history']] == ['SAVE', 'RESET']


def test_only_who_justifies_can_adjust_hours(attendance_admin, terminal):
    url = f'/api/v1/attendance/people/{terminal["person_id"]}/timesheet/{MONDAY.isoformat()}'
    assert attendance_admin.put(url, json={'jornal_minutes': 480}).status_code == 403


def test_profile_fields_are_validated_and_saved(attendance_admin, terminal):
    url = f'/api/v1/attendance/people/{terminal["person_id"]}'
    ok = attendance_admin.patch(url, json={'payroll_type': 'planilla', 'worker_category': 'OBRERO',
                                           'birth_date': '1983-03-23'})
    assert ok.status_code == 200
    data = ok.get_json()['data']
    assert (data['payroll_type'], data['worker_category'], data['birth_date']) == ('PLANILLA', 'OBRERO', '1983-03-23')
    assert attendance_admin.patch(url, json={'payroll_type': 'CAS'}).status_code == 422
    assert attendance_admin.patch(url, json={'birth_date': '2099-01-01'}).status_code == 422
    cleared = attendance_admin.patch(url, json={'payroll_type': '', 'birth_date': ''}).get_json()['data']
    assert cleared['payroll_type'] is None and cleared['birth_date'] is None


def test_profile_migration_is_additive_and_reversible():
    from importlib import import_module
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from sqlalchemy import create_engine, inspect, text

    migration = import_module('migrations.versions.20260924_0062_attendance_profile_and_timesheet')
    engine = create_engine('sqlite://')
    with engine.begin() as connection:
        connection.execute(text('CREATE TABLE usuarios (id INTEGER PRIMARY KEY)'))
        connection.execute(text('CREATE TABLE attendance_people (id INTEGER PRIMARY KEY, name VARCHAR(120) NOT NULL)'))
        connection.execute(text("INSERT INTO attendance_people (id, name) VALUES (1, 'Operario')"))
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
        columns = {column['name'] for column in inspect(connection).get_columns('attendance_people')}
        assert {'payroll_type', 'worker_category', 'birth_date'} <= columns
        assert 'attendance_timesheet_adjustments' in inspect(connection).get_table_names()
        assert connection.execute(text('SELECT payroll_type FROM attendance_people')).scalar() is None
        with Operations.context(MigrationContext.configure(connection)):
            migration.downgrade()
        assert 'payroll_type' not in {c['name'] for c in inspect(connection).get_columns('attendance_people')}
        assert connection.execute(text('SELECT name FROM attendance_people')).scalar() == 'Operario'


def test_profile_loader_matches_only_unambiguous_names(app, migrated_schema, tmp_path, monkeypatch, capsys):
    import sys
    from scripts import load_attendance_profiles as loader

    with app.app_context():
        for code, name in (('1', 'Jose Ali Lamper Torres'), ('2', 'Ricardo Tacuri Torres'),
                           ('3', 'Josue Daniel Tacuri Torres'), ('4', 'Victor Ramos')):
            db.session.add(AttendancePerson(hikvision_person_id=code, name=name, attendance_group='PRODUCTION'))
        db.session.commit()
    source = tmp_path / 'lista.tsv'
    source.write_text(
        'NOMBRES\tMODALIDAD\tEMPRESA\tMES\tFECHA CUMPLEAÑOS\tOBRERO/EMPLEADO\n'
        'Lamper Torres, Jose Ali\tPLANILLA\tTSM SAC\tMARZO\t23/03/1983\tOBRERO\n'
        'Tacuri Torres Ricardo\tPLANILLA\tTSM SAC\tSETIEMBRE\t4/09/1983\tEMPLEADO\n'
        'Ramos Victor\tPLANILLA\tTSM SAC\tOCTUBRE\t12/10/1969\tEMPLEADO\n'
        'Persona Que No Existe\tRHP\tTSM SAC\tENERO\t1/01/1990\tOBRERO\n', encoding='utf-8')

    monkeypatch.setattr(sys, 'argv', ['loader', str(source)])
    loader.main()
    with app.app_context():
        assert AttendancePerson.query.filter_by(hikvision_person_id='1').one().payroll_type is None
    monkeypatch.setattr(sys, 'argv', ['loader', str(source), '--apply'])
    loader.main()
    out = capsys.readouterr().out
    assert 'Persona Que No Existe' in out and 'Ramos Victor' in out
    with app.app_context():
        lamper = AttendancePerson.query.filter_by(hikvision_person_id='1').one()
        assert (lamper.payroll_type, lamper.report_company, lamper.worker_category) == ('PLANILLA', 'TSM SAC', 'OBRERO')
        assert lamper.birth_date == date(1983, 3, 23)
        assert AttendancePerson.query.filter_by(hikvision_person_id='2').one().worker_category == 'EMPLEADO'
        assert AttendancePerson.query.filter_by(hikvision_person_id='3').one().payroll_type is None
        assert AttendancePerson.query.filter_by(hikvision_person_id='4').one().payroll_type is None


def test_todays_open_workday_counts_hours_until_now(client, app, terminal):
    """Entró a las 7:00 y son las 14:00: lleva 6 h (7 menos el refrigerio)."""
    _since_before(app, terminal['person_id'])
    _deliver(client, terminal, [(MONDAY, 7, 0, 'IN')])
    two_pm = datetime(2026, 9, 21, 19)  # 14:00 en planta
    with app.app_context():
        sheet = build_timesheet({'from': MONDAY.isoformat(), 'to': MONDAY.isoformat()}, two_pm)
        from services.attendance_legacy_report import build_report
        closed_only = build_report({'from': MONDAY.isoformat(), 'to': MONDAY.isoformat()}, two_pm)['rows'][0]
    cell = sheet['people'][0]['days'][MONDAY.isoformat()]
    assert (cell['state'], cell['jornal_minutes'], cell['provisional']) == ('OPEN', 360, True)
    assert closed_only['jornal_minutes'] == 0  # el reporte descargable sigue contando sólo lo cerrado


def test_labor_starts_at_the_schedule_not_at_the_early_mark(client, app, terminal):
    """Entrar 6:30 con horario 7:00–16:00 no suma media hora: cuenta desde las 7:00."""
    from services.attendance_legacy_report import build_report
    _since_before(app, terminal['person_id'])
    _deliver(client, terminal, [(MONDAY, 6, 30, 'IN'), (MONDAY, 16, 0, 'OUT')])
    with app.app_context():
        row = build_report({'from': MONDAY.isoformat(), 'to': MONDAY.isoformat()}, NOW)['rows'][0]
    assert (row['jornal_minutes'], row['overtime_minutes']) == (480, 0)
    assert row['raw_minutes'] == 9 * 60
    assert row['first_in'].startswith(f'{MONDAY.isoformat()}T11:30')  # la marcación no cambia


def test_fifteen_minutes_late_is_tolerated_and_the_sixteenth_costs_half_an_hour(client, app, terminal):
    from services.attendance_legacy_report import build_report
    _since_before(app, terminal['person_id'])
    tuesday = MONDAY + timedelta(days=1)
    _deliver(client, terminal, [
        (MONDAY, 7, 15, 'IN'), (MONDAY, 16, 0, 'OUT'),
        (tuesday, 7, 16, 'IN'), (tuesday, 16, 0, 'OUT'),
    ])
    with app.app_context():
        rows = {row['date']: row for row in build_report(
            {'from': MONDAY.isoformat(), 'to': tuesday.isoformat()}, NOW)['rows']}
    on_time, late = rows[MONDAY.isoformat()], rows[tuesday.isoformat()]
    assert 'LATE' not in on_time['issues'] and on_time['jornal_minutes'] == 480
    assert 'LATE' in late['issues'] and late['late_minutes'] == 16
    assert late['jornal_minutes'] == 450
