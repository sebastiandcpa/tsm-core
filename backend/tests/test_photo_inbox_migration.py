import importlib.util
from pathlib import Path
import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations


def test_manual_destination_migration_preserves_photos_and_guards_assignments(tmp_path):
    path = Path(__file__).resolve().parents[1] / 'migrations/versions/20261019_0097_photo_manual_destinations.py'
    spec = importlib.util.spec_from_file_location('manual_photo_revision', path)
    revision = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(revision)
    engine = sa.create_engine('sqlite:///' + (tmp_path / 'manual-photo-migration.sqlite').as_posix())
    with engine.begin() as connection:
        for name, key in [('bandeja_fotografias', 'id'), ('catalogo_ot', 'item'), ('procesos_produccion', 'id')]:
            connection.execute(sa.text(f'CREATE TABLE {name} ({key} INTEGER PRIMARY KEY)'))
            connection.execute(sa.text(f'INSERT INTO {name} VALUES (7)'))
        revision.op = Operations(MigrationContext.configure(connection))
        revision.upgrade()
        revision.upgrade()
        assert connection.execute(sa.text('SELECT id FROM bandeja_fotografias')).scalar() == 7
        connection.execute(sa.text('INSERT INTO destino_manual_fotografia_bandeja VALUES (7, 7, 7)'))
        with pytest.raises(RuntimeError, match='asignaciones'):
            revision.downgrade()
        connection.execute(sa.text('DELETE FROM destino_manual_fotografia_bandeja'))
        revision.downgrade()
        assert connection.execute(sa.text('SELECT id FROM bandeja_fotografias')).scalar() == 7
    engine.dispose()


def test_photo_migration_is_additive_and_guarded(tmp_path):
    path = Path(__file__).resolve().parents[1] / 'migrations/versions/20260930_0077_photo_inbox.py'
    spec = importlib.util.spec_from_file_location('photo_revision', path)
    revision = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(revision)
    engine = sa.create_engine('sqlite:///' + (tmp_path / 'photo-migration.sqlite').as_posix())
    with engine.begin() as connection:
        for name, key in [('usuarios', 'id'), ('personal_produccion', 'id'), ('catalogo_ot', 'item'), ('procesos_produccion', 'id'), ('fotos_seguimiento', 'id')]:
            connection.execute(sa.text(f'CREATE TABLE {name} ({key} INTEGER PRIMARY KEY)'))
        connection.execute(sa.text('INSERT INTO fotos_seguimiento VALUES (77)'))
        revision.op = Operations(MigrationContext.configure(connection))
        revision.upgrade()
        assert connection.execute(sa.text('SELECT COUNT(*) FROM bandeja_fotografias')).scalar() == 0
        assert connection.execute(sa.text('SELECT id FROM fotos_seguimiento')).scalar() == 77
        connection.execute(sa.text("INSERT INTO bandeja_fotografias (token,sha256,nombre,mime_type,origen_captura,estado,tramos,fecha_creacion,fecha_actualizacion) VALUES ('token','hash','demo.png','image/png','unknown','REVISAR','[]',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"))
        with pytest.raises(RuntimeError, match='historial'):
            revision.downgrade()
        connection.execute(sa.text('DELETE FROM bandeja_fotografias'))
        revision.downgrade()
        assert 'bandeja_fotografias' not in sa.inspect(connection).get_table_names()
    engine.dispose()


def test_daily_batches_preserve_old_authorizations_and_guard_daily_history(tmp_path):
    base = Path(__file__).resolve().parents[1] / 'migrations/versions'
    modules = []
    for name in ('20260930_0077_photo_inbox.py', '20260930_0079_photo_daily_batches.py'):
        spec = importlib.util.spec_from_file_location(name, base / name)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        modules.append(module)
    engine = sa.create_engine('sqlite:///' + (tmp_path / 'daily-migration.sqlite').as_posix())
    with engine.begin() as connection:
        for name, key in [('usuarios', 'id'), ('personal_produccion', 'id'), ('catalogo_ot', 'item'), ('procesos_produccion', 'id'), ('fotos_seguimiento', 'id')]:
            connection.execute(sa.text(f'CREATE TABLE {name} ({key} INTEGER PRIMARY KEY)'))
        for module in modules:
            module.op = Operations(MigrationContext.configure(connection))
        modules[0].upgrade()
        connection.execute(sa.text("INSERT INTO bandeja_fotografias (token,sha256,nombre,mime_type,origen_captura,estado,tramos,fecha_creacion,fecha_actualizacion) VALUES ('token','hash','demo.png','image/png','unknown','REVISAR','[]',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"))
        modules[1].upgrade()
        assert connection.execute(sa.text('SELECT envio_autorizado, dia_carpeta FROM bandeja_fotografias')).one() == (1, None)
        connection.execute(sa.text("UPDATE bandeja_fotografias SET dia_carpeta = '2026-09-21', envio_autorizado = false"))
        with pytest.raises(RuntimeError, match='historial'):
            modules[1].downgrade()
        connection.execute(sa.text('UPDATE bandeja_fotografias SET dia_carpeta = NULL, envio_autorizado = true'))
        modules[1].downgrade()
        assert 'dia_carpeta' not in {row['name'] for row in sa.inspect(connection).get_columns('bandeja_fotografias')}
    engine.dispose()


def test_drive_copy_revision_retains_original_rows_and_guards_history(tmp_path):
    path = Path(__file__).resolve().parents[1] / 'migrations/versions/20261005_0088_photo_drive_sources.py'
    spec = importlib.util.spec_from_file_location('drive_sources_revision', path)
    revision = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(revision)
    engine = sa.create_engine('sqlite:///' + (tmp_path / 'drive-migration.sqlite').as_posix())
    with engine.begin() as connection:
        connection.execute(sa.text('CREATE TABLE bandeja_fotografias (id INTEGER PRIMARY KEY)'))
        connection.execute(sa.text('INSERT INTO bandeja_fotografias VALUES (7)'))
        revision.op = Operations(MigrationContext.configure(connection))
        revision.upgrade()
        revision.upgrade()
        assert connection.execute(sa.text('SELECT id FROM bandeja_fotografias')).scalar() == 7
        connection.execute(sa.text("INSERT INTO origen_drive_fotografia_bandeja (foto_id, copia_drive_id) VALUES (7, 'reserved')"))
        with pytest.raises(RuntimeError, match='historial'):
            revision.downgrade()
        connection.execute(sa.text('DELETE FROM origen_drive_fotografia_bandeja'))
        revision.downgrade()
        assert connection.execute(sa.text('SELECT id FROM bandeja_fotografias')).scalar() == 7
    engine.dispose()


def test_movement_migration_preserves_old_delivery_and_guards_recorded_backups(tmp_path):
    path = Path(__file__).resolve().parents[1] / 'migrations/versions/20261006_0091_photo_movement.py'
    spec = importlib.util.spec_from_file_location('movement_revision', path)
    revision = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(revision)
    engine = sa.create_engine('sqlite:///' + (tmp_path / 'movement-migration.sqlite').as_posix())
    with engine.begin() as connection:
        connection.execute(sa.text('CREATE TABLE bandeja_fotografias (id INTEGER PRIMARY KEY)'))
        connection.execute(sa.text('INSERT INTO bandeja_fotografias VALUES (7)'))
        revision.op = Operations(MigrationContext.configure(connection))
        revision.upgrade(); revision.upgrade()
        assert connection.execute(sa.text('SELECT COUNT(*) FROM envio_fotografia_bandeja')).scalar() == 0
        connection.execute(sa.text("INSERT INTO envio_fotografia_bandeja VALUES (7,'movimiento')"))
        with pytest.raises(RuntimeError, match='movimientos'):
            revision.downgrade()
        connection.execute(sa.text('DELETE FROM envio_fotografia_bandeja'))
        connection.execute(sa.text("INSERT INTO respaldo_diario_fotografia VALUES ('backup-id',7,'day-id','checksum')"))
        with pytest.raises(RuntimeError, match='respaldos'):
            revision.downgrade()
        assert connection.execute(sa.text('SELECT id FROM bandeja_fotografias')).scalar() == 7
    engine.dispose()


def test_material_migration_preserves_existing_photos_and_blocks_loss_of_assignments(tmp_path):
    path = Path(__file__).resolve().parents[1] / 'migrations/versions/20261005_0089_photo_material_destinations.py'
    spec = importlib.util.spec_from_file_location('material_revision', path)
    revision = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(revision)
    engine = sa.create_engine('sqlite:///' + (tmp_path / 'material.sqlite').as_posix())
    with engine.begin() as connection:
        connection.execute(sa.text('CREATE TABLE bandeja_fotografias (id INTEGER PRIMARY KEY)'))
        connection.execute(sa.text('CREATE TABLE catalogo_ot (item INTEGER PRIMARY KEY)'))
        connection.execute(sa.text('INSERT INTO bandeja_fotografias VALUES (7)'))
        revision.op = Operations(MigrationContext.configure(connection))
        revision.upgrade()
        revision.upgrade()
        connection.execute(sa.text('INSERT INTO destino_material_fotografia_bandeja VALUES (7, 42)'))
        with pytest.raises(RuntimeError, match='asignación'):
            revision.downgrade()
        assert connection.execute(sa.text('SELECT id FROM bandeja_fotografias')).scalar() == 7
        connection.execute(sa.text('DELETE FROM destino_material_fotografia_bandeja'))
        revision.downgrade()
    engine.dispose()
