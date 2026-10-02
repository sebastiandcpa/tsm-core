"""Alembic must stay the schema authority; runtime repair is opt-in only.

The production database drifted to a hybrid state because
``ensure_production_storage_schema()`` ran by default on every worker process,
created tables and rewrote the whole RBAC matrix without touching
``alembic_version``.  These tests pin the behaviour that prevents a recurrence.
"""

import os

from db_config import db
from models.catalogo_ot import CatalogoOT, CatalogoOTV5
from models.usuario import PermisoSistema, RolSistema, Usuario
from utils.production_schema import (
    ensure_production_storage_schema,
    reset_production_schema_state,
)


FROZEN_CATALOGO_OT = (
    'item', 'ot', 'cliente', 'fecha_iniciado', 'fecha_termino', 'descripcion',
    'estado', 'version', 'process_weights', 'active_processes', 'archivado',
    'fecha_archivado', 'archivado_por_id', 'fecha_actualizacion',
)
FROZEN_USUARIOS = (
    'id', 'username', 'password_hash', 'rol', 'activo', 'nombre',
)


def test_auto_repair_is_opt_in_and_off_by_default(app, monkeypatch):
    """An unset AUTO_REPAIR_PRODUCTION_SCHEMA must not mutate anything."""
    with app.app_context():
        reset_production_schema_state()
        monkeypatch.delenv('AUTO_REPAIR_PRODUCTION_SCHEMA', raising=False)
        db.session.execute(db.text('DELETE FROM rol_permisos'))
        db.session.execute(db.text('DELETE FROM usuario_roles'))
        db.session.execute(db.text('DELETE FROM roles_sistema'))
        db.session.commit()

        ensure_production_storage_schema()

        # Nothing was provisioned: the guard returned without touching the DB.
        assert RolSistema.query.count() == 0
        reset_production_schema_state()


def test_enabled_guard_never_deletes_existing_role_permissions(app, monkeypatch):
    """RBAC is migration-controlled: grants are provisioned, never rewritten."""
    with app.app_context():
        monkeypatch.setenv('AUTO_REPAIR_PRODUCTION_SCHEMA', 'True')
        reset_production_schema_state()
        ensure_production_storage_schema()

        role = RolSistema.query.filter_by(clave='gerencia').one()
        seeded = {permission.clave for permission in role.permisos}
        assert seeded, 'a freshly provisioned role should receive its grants'

        # Simulate a migration-owned decision the runtime must not undo.
        marker = PermisoSistema.query.filter_by(clave='audit.view').one()
        role.permisos = [marker]
        db.session.commit()

        reset_production_schema_state()
        ensure_production_storage_schema()

        role = RolSistema.query.filter_by(clave='gerencia').one()
        assert {permission.clave for permission in role.permisos} == {'audit.view'}


def test_catalogo_ot_and_usuarios_are_structurally_frozen(app):
    """The V5 lifecycle must never return as columns on the frozen tables."""
    with app.app_context():
        assert tuple(CatalogoOT.__table__.columns.keys()) == FROZEN_CATALOGO_OT
        assert tuple(Usuario.__table__.columns.keys()) == FROZEN_USUARIOS
        for forbidden in (
            'estado_operacional', 'motivo_cancelacion', 'cancelada_por_id',
            'cancelada_por_nombre', 'fecha_cancelacion',
        ):
            assert forbidden not in CatalogoOT.__table__.columns
            assert forbidden in CatalogoOTV5.__table__.columns
        assert CatalogoOTV5.__table__.name == 'ot_ciclo_vida'
        # catalogo_ot never received ck_catalogo_ot_periodo_programado, so the
        # model must not declare it either.
        names = {
            constraint.name
            for constraint in CatalogoOT.__table__.constraints
            if constraint.name
        }
        assert 'ck_catalogo_ot_periodo_programado' not in names
        assert 'ck_catalogo_ot_estado_operacional_v5' not in names
        assert 'ck_catalogo_ot_cancelacion_v5' not in names


def test_lifecycle_state_is_none_without_v5_foundations(app, ids):
    """Below 20260830_0020 the lifecycle table is absent and never queried."""
    from services.production_lifecycle import lifecycle_state

    with app.app_context():
        assert lifecycle_state(ids['ot']) is None


def test_lifecycle_row_is_created_on_demand(app, ids):
    from services.production_lifecycle import lifecycle_row, lifecycle_state
    from utils.schema_capabilities import reset_schema_capabilities

    with app.app_context():
        db.session.execute(db.text(
            'CREATE TABLE IF NOT EXISTS alembic_version '
            '(version_num VARCHAR(32) NOT NULL)'
        ))
        db.session.execute(db.text('DELETE FROM alembic_version'))
        db.session.execute(db.text(
            "INSERT INTO alembic_version VALUES ('20260905_0027')"
        ))
        db.session.commit()
        reset_schema_capabilities()

        # A missing row faithfully means "no V5 lifecycle recorded".
        assert db.session.get(CatalogoOTV5, ids['ot']) is None
        assert lifecycle_state(ids['ot']) is None

        row = lifecycle_row(ids['ot'], create=True)
        row.estado_operacional = 'EN_EJECUCION'
        db.session.commit()

        assert lifecycle_state(ids['ot']) == 'EN_EJECUCION'
        assert db.session.get(CatalogoOT, ids['ot']) is not None

        # alembic_version lives outside db.metadata, so drop_all() would leave
        # it behind and leak V5 capabilities into unrelated tests.
        db.session.execute(db.text('DROP TABLE IF EXISTS alembic_version'))
        db.session.commit()
        reset_schema_capabilities()


def test_migrations_do_not_touch_the_frozen_tables(app):
    """No pending revision may add, drop or alter a frozen-table column."""
    import pathlib
    import re

    versions = pathlib.Path(__file__).resolve().parents[1] / 'migrations' / 'versions'
    # Excepciones revisadas, una por sentencia. 0080 (3f1eee2) sólo quita el
    # NOT NULL de catalogo_ot.fecha_iniciado para crear una OT sin inicio de
    # fabricación; su bajada se niega a inventar fechas.
    # test_optional_start_changes_only_nullability_in_postgresql fija que no
    # haga nada más.
    reviewed = {
        '20261001_0080_optional_manufacturing_start.py: alter_column on catalogo_ot',
    }
    offenders = []
    for path in sorted(versions.glob('2026*.py')):
        if path.name[9:13] < '0015':
            continue  # Already applied in production; history is not rewritten.
        source = path.read_text(encoding='utf-8')
        for statement in re.findall(
            r"op\.(add_column|drop_column|alter_column)\(\s*'(catalogo_ot|usuarios)'",
            source,
        ):
            offenders.append(f'{path.name}: {statement[0]} on {statement[1]}')
        for table in ('catalogo_ot', 'usuarios'):
            if re.search(
                rf"op\.create_(check_constraint|index|foreign_key)\(\s*'[^']+',\s*'{table}'",
                source,
            ):
                offenders.append(f'{path.name}: new constraint/index on {table}')
    assert [item for item in offenders if item not in reviewed] == []


def test_capabilities_are_read_from_the_runtime_engine(app):
    """The readiness guard must inspect the database the app actually serves.

    Runtime and migration targets are configured independently, so a guard that
    read anything other than ``db.engine`` could report a laboratory's revision
    while the application served an un-migrated database.
    """
    from utils.schema_capabilities import (
        get_schema_capabilities, reset_schema_capabilities,
    )

    with app.app_context():
        reset_schema_capabilities()
        db.session.execute(db.text('DROP TABLE IF EXISTS alembic_version'))
        db.session.commit()
        # No alembic_version on the runtime engine => nothing is supported.
        assert get_schema_capabilities().alembic_revision is None
        assert get_schema_capabilities().supports_v5_foundations is False
        reset_schema_capabilities()


def test_incomplete_capabilities_are_rechecked_so_a_migration_is_noticed(app, monkeypatch):
    """A migration applied while workers run must not stay invisible forever.

    A complete snapshot is cached for the life of the engine because the
    revision only moves forward; an incomplete one is re-read after a short
    TTL, so a fresh migration is picked up without a restart.
    """
    from utils import schema_capabilities as capabilities_module

    with app.app_context():
        monkeypatch.setenv('SCHEMA_CAPABILITY_TTL_SECONDS', '0')
        capabilities_module.reset_schema_capabilities()
        db.session.execute(db.text('DROP TABLE IF EXISTS alembic_version'))
        db.session.commit()
        assert capabilities_module.get_schema_capabilities().supports_v5_foundations is False

        # Simulate the migration landing underneath a running worker.
        db.session.execute(db.text(
            'CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)'
        ))
        db.session.execute(db.text(
            "INSERT INTO alembic_version VALUES ('20260905_0027')"
        ))
        db.session.commit()

        refreshed = capabilities_module.get_schema_capabilities()
        assert refreshed.alembic_revision == '20260905_0027'
        assert refreshed.supports_v5_foundations is True

        db.session.execute(db.text('DROP TABLE IF EXISTS alembic_version'))
        db.session.commit()
        capabilities_module.reset_schema_capabilities()


def test_schema_required_message_names_the_runtime_database(app):
    """The operator must never have to guess which database is behind."""
    from controllers.production_labor_controller import _schema_required_message

    with app.app_context():
        message = _schema_required_message()
        assert '20260905_0027' in message
        assert 'Base de datos en uso' in message
        # Sanitized: a password can never reach the client.
        assert 'password' not in message.lower()


def test_a_snapshot_missing_any_capability_is_reread(app, monkeypatch):
    """A migration applied while workers run must show up without a restart."""
    from dataclasses import replace
    from utils import schema_capabilities as module

    full = module.SchemaCapabilities(alembic_revision='20260925_0069', **{
        name: True for name in module.SchemaCapabilities.__dataclass_fields__
        if name.startswith('supports_')
    })
    assert module._is_complete(full)
    assert not module._is_complete(replace(full, supports_attendance=False))
    assert not module._is_complete(replace(full, supports_ot_documento_origen=False))
