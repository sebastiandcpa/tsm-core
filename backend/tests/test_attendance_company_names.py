"""Nombres equivalentes, separación de empresas y migración acotada."""
from datetime import datetime
import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, text

from controllers.attendance_controller import _report_fields
from db_config import db
from models.asistencia import AttendancePerson
from scripts.update_attendance_company_names import identity, preview, main
from services.attendance_reporting import history_report


def test_company_input_normalizes_only_known_alias():
    assert _report_fields({'report_company': 'TSMG SAC'})['report_company'] == 'TSM GROUP'
    for company in ('TSM SAC', 'Otra empresa'):
        assert _report_fields({'report_company': company})['report_company'] == company


def test_company_filter_accepts_both_names_without_crossing_companies(app):
    with app.app_context():
        for code, company, group in [('c1', 'TSMG SAC', 'GRATING'), ('c2', 'TSM GROUP', 'OFFICE_GROUP'), ('c3', 'TSM SAC', 'PRODUCTION')]:
            db.session.add(AttendancePerson(hikvision_person_id=code, name=code, attendance_group=group,
                                           report_company=company, created_at=datetime(2020, 1, 1)))
        db.session.commit()
        for alias in ('TSMG SAC', 'TSM GROUP'):
            rows = history_report({'from': '2026-09-21', 'to': '2026-09-21', 'company': alias}, datetime(2026, 9, 29))['rows']
            assert {row['name'] for row in rows} == {'c1', 'c2'}
        rows = history_report({'from': '2026-09-21', 'to': '2026-09-21', 'company': 'TSM GROUP', 'group': 'GRATING'}, datetime(2026, 9, 29))['rows']
        assert {row['name'] for row in rows} == {'c1'}


def test_data_migration_updates_only_company_and_can_run_again():
    path = Path(__file__).parents[1] / 'migrations/versions/20261004_0087_attendance_company_group_name.py'
    spec = importlib.util.spec_from_file_location('names_migration', path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = create_engine('sqlite://')
    with engine.begin() as connection:
        connection.execute(text('CREATE TABLE attendance_people (id INTEGER, report_company TEXT, attendance_group TEXT)'))
        connection.execute(text('CREATE TABLE alembic_version (version_num TEXT)'))
        connection.execute(text("INSERT INTO alembic_version VALUES ('20261004_0086')"))
        connection.execute(text("INSERT INTO attendance_people VALUES (1, 'TSMG SAC', 'GRATING'), (2, 'TSM SAC', 'PRODUCTION'), (3, 'TSM GROUP', 'OFFICE_GROUP')"))
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            migration.upgrade()
        assert list(connection.execute(text('SELECT * FROM attendance_people ORDER BY id'))) == [
            (1, 'TSM GROUP', 'GRATING'), (2, 'TSM SAC', 'PRODUCTION'), (3, 'TSM GROUP', 'OFFICE_GROUP')]
    assert preview(engine) == ('20261004_0086', 0)
    engine.dispose()


def test_migration_targets_compare_default_postgres_port_without_password():
    assert identity('postgresql://user:secret@db.example/team') == identity('postgresql://admin:different@db.example:5432/team')
    assert identity('postgresql://user:secret@db.example/team') != identity('postgresql://user:secret@db.example/other')


def test_launcher_preview_then_alembic_apply_is_idempotent(tmp_path, monkeypatch):
    url = f'sqlite:///{(tmp_path / "company-names.db").as_posix()}'
    engine = create_engine(url)
    with engine.begin() as connection:
        connection.execute(text('CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL PRIMARY KEY)'))
        connection.execute(text("INSERT INTO alembic_version VALUES ('20261004_0086')"))
        connection.execute(text('CREATE TABLE attendance_people (id INTEGER, report_company TEXT)'))
        connection.execute(text("INSERT INTO attendance_people VALUES (1, 'TSMG SAC'), (2, 'TSM SAC')"))
    monkeypatch.setenv('APP_ENV', 'test')
    monkeypatch.setenv('DATABASE_URL', url)
    monkeypatch.setenv('MIGRATIONS_DATABASE_URL', url)
    monkeypatch.setenv('AUTO_REPAIR_PRODUCTION_SCHEMA', 'False')
    assert main([]) == 0
    assert preview(engine) == ('20261004_0086', 1)
    assert main(['--apply']) == 0
    assert preview(engine) == ('20261004_0087', 0)
    assert main(['--apply']) == 0
    engine.dispose()
