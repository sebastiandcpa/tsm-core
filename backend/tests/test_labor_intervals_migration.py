"""Run revision operations on an independent, temporary SQLite database."""
import importlib.util
from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations


def test_upgrade_preserves_existing_hours_and_photos_and_downgrade_is_guarded(tmp_path):
    path = Path(__file__).resolve().parents[1] / 'migrations/versions/20260930_0076_production_labor_intervals.py'
    spec = importlib.util.spec_from_file_location('interval_revision', path)
    revision = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(revision)
    engine = sa.create_engine('sqlite:///' + (tmp_path / 'migration.sqlite').as_posix())
    with engine.begin() as connection:
        for name, primary in [('usuarios', 'id'), ('personal_produccion', 'id'),
                              ('catalogo_ot', 'item'), ('procesos_produccion', 'id')]:
            connection.execute(sa.text(f'CREATE TABLE {name} ({primary} INTEGER PRIMARY KEY)'))
        connection.execute(sa.text('CREATE TABLE registros_tareo_produccion (id INTEGER PRIMARY KEY, horas_trabajadas NUMERIC)'))
        connection.execute(sa.text('INSERT INTO registros_tareo_produccion VALUES (1, 6)'))
        connection.execute(sa.text('CREATE TABLE fotos_seguimiento (id INTEGER PRIMARY KEY, fecha_captura DATETIME)'))
        connection.execute(sa.text("INSERT INTO fotos_seguimiento VALUES (1, '2026-09-08 10:15:00')"))
        revision.op = Operations(MigrationContext.configure(connection))
        revision.upgrade()
        assert connection.execute(sa.text('SELECT horas_trabajadas FROM registros_tareo_produccion')).scalar() == 6
        assert connection.execute(sa.text('SELECT origen_captura FROM fotos_seguimiento')).scalar() is None
        assert connection.execute(sa.text('SELECT COUNT(*) FROM tramos_tareo_produccion')).scalar() == 0
        connection.execute(sa.text("UPDATE fotos_seguimiento SET origen_captura='exif_plant'"))
        with pytest.raises(RuntimeError, match='procedencia'):
            revision.downgrade()
        connection.execute(sa.text('UPDATE fotos_seguimiento SET origen_captura=NULL'))
        revision.downgrade()
        assert 'tramos_tareo_produccion' not in sa.inspect(connection).get_table_names()
        assert 'origen_captura' not in {col['name'] for col in sa.inspect(connection).get_columns('fotos_seguimiento')}
    engine.dispose()
