"""Release migration order and preservation of existing operational rows."""
import importlib.util
import io
from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory

VERSIONS = Path(__file__).resolve().parents[1] / 'migrations/versions'


def load(name, operations):
    spec = importlib.util.spec_from_file_location('checked_' + name, VERSIONS / name)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.op = operations
    return module


def test_release_continues_existing_chain_without_an_ancestor_merge():
    scripts = ScriptDirectory(str(VERSIONS.parent))
    # Una sola cabeza, y la que venga después sigue la misma cadena: la prueba
    # no fija cuál es la última para no romperse con cada migración nueva.
    [head] = scripts.get_heads()
    chain = [row.revision for row in scripts.iterate_revisions(head, '20260930_0079')]
    assert chain[-3:] == ['20261001_0082', '20261001_0081', '20261001_0080']


def test_optional_start_changes_only_nullability_in_postgresql():
    output = io.StringIO()
    operations = Operations(MigrationContext.configure(dialect_name='postgresql', opts={'as_sql': True, 'output_buffer': output}))
    load('20261001_0080_optional_manufacturing_start.py', operations).upgrade()
    assert output.getvalue().strip() == 'ALTER TABLE catalogo_ot ALTER COLUMN fecha_iniciado DROP NOT NULL;'


def test_labor_links_preserve_hours_and_refuse_loss_of_existing_context(tmp_path):
    engine = sa.create_engine('sqlite:///' + (tmp_path / 'scope-migration.sqlite').as_posix())
    with engine.begin() as connection:
        for table in ('tramos_tareo_produccion', 'packing_lists', 'ot_estructuras'):
            connection.exec_driver_sql(f'CREATE TABLE {table} (id INTEGER PRIMARY KEY)')
            connection.exec_driver_sql(f'INSERT INTO {table} VALUES (1)')
        connection.exec_driver_sql('CREATE TABLE registros_tareo_produccion (id INTEGER PRIMARY KEY, horas NUMERIC)')
        connection.exec_driver_sql('INSERT INTO registros_tareo_produccion VALUES (1, 5)')
        operations = Operations(MigrationContext.configure(connection))
        lot = load('20261001_0081_labor_lot_links.py', operations)
        scope = load('20261001_0082_labor_scope_links.py', operations)
        lot.upgrade(); scope.upgrade()
        assert connection.exec_driver_sql('SELECT horas FROM registros_tareo_produccion').scalar() == 5
        connection.exec_driver_sql('INSERT INTO tramos_tareo_lotes VALUES (1, 1)')
        connection.exec_driver_sql("INSERT INTO tramos_tareo_estructuras VALUES (1, 1, '{}')")
        with pytest.raises(RuntimeError, match='horas vinculadas'):
            lot.downgrade()
        with pytest.raises(RuntimeError, match='horas relacionadas'):
            scope.downgrade()
        assert connection.exec_driver_sql('SELECT horas FROM registros_tareo_produccion').scalar() == 5
    engine.dispose()
