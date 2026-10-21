"""Safeguards and mapping logic of the one-time data migration tool.

The tool copies data into an authoritative 0027 schema.  These tests pin the
behaviour that makes that safe: it refuses obviously wrong endpoints, a dry run
writes nothing, ids are never assumed comparable across databases, and a failure
mid-copy leaves the target untouched.
"""

import importlib.util
import pathlib

import pytest
from sqlalchemy import create_engine, inspect, text

SCRIPT = (
    pathlib.Path(__file__).resolve().parents[1]
    / 'scripts' / 'migrate_neon_to_azure.py'
)
_spec = importlib.util.spec_from_file_location('migrate_tool', SCRIPT)
tool = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(tool)


# ---------------------------------------------------------------------------
# Endpoint safeguards
# ---------------------------------------------------------------------------

def test_the_tool_never_falls_back_to_database_url(monkeypatch):
    monkeypatch.setenv('DATABASE_URL', 'postgresql://u:p@prod/appdb')
    monkeypatch.delenv('SOURCE_DATABASE_URL', raising=False)
    monkeypatch.delenv('TARGET_DATABASE_URL', raising=False)
    with pytest.raises(tool.MigrationAbort) as failure:
        tool.run()
    assert 'SOURCE_DATABASE_URL' in str(failure.value)


def test_source_equal_to_target_is_refused(monkeypatch):
    url = 'postgresql://u:p@example.internal/tsm_core'
    monkeypatch.setenv('SOURCE_DATABASE_URL', url)
    monkeypatch.setenv('TARGET_DATABASE_URL', url)
    with pytest.raises(tool.MigrationAbort) as failure:
        tool.run()
    assert 'misma base de datos' in str(failure.value)


def test_identity_ignores_credentials_and_case():
    same_a = 'postgresql://alice:one@Host.Example/TSM_Core'
    same_b = 'postgresql://bob:two@host.example/tsm_core'
    assert tool._identity(same_a) == tool._identity(same_b)
    other = 'postgresql://alice:one@host.example/other'
    assert tool._identity(same_a) != tool._identity(other)


# ---------------------------------------------------------------------------
# SQLite doubles for the schema-driven logic
# ---------------------------------------------------------------------------

def _database(tmp_path, name):
    return create_engine(f'sqlite:///{(tmp_path / name).as_posix()}')


def _build_source(engine, *, revision='20260824_0014'):
    with engine.begin() as c:
        c.execute(text('CREATE TABLE alembic_version (version_num VARCHAR(32))'))
        c.execute(text('INSERT INTO alembic_version VALUES (:r)'), {'r': revision})
        c.execute(text('CREATE TABLE roles_sistema (id INTEGER PRIMARY KEY, clave VARCHAR(50))'))
        c.execute(text('CREATE TABLE usuarios (id INTEGER PRIMARY KEY, username VARCHAR(50), '
                       'password_hash VARCHAR(255), rol VARCHAR(20), activo BOOLEAN, nombre VARCHAR(100))'))
        c.execute(text('CREATE TABLE usuario_roles (usuario_id INTEGER, rol_id INTEGER)'))
        c.execute(text('CREATE TABLE procesos_produccion (id INTEGER PRIMARY KEY, codigo VARCHAR(10))'))
        c.execute(text('CREATE TABLE catalogo_ot (item INTEGER PRIMARY KEY, ot VARCHAR(50), '
                       'cliente VARCHAR(100), fecha_iniciado TEXT, descripcion TEXT, estado VARCHAR(30), '
                       'fecha_termino TEXT, version INTEGER, process_weights TEXT, active_processes TEXT, '
                       'archivado BOOLEAN, fecha_archivado TEXT, archivado_por_id INTEGER, '
                       'fecha_actualizacion TEXT, columna_retirada TEXT)'))
        c.execute(text('CREATE TABLE avance_elemento_proceso (id INTEGER PRIMARY KEY, '
                       'proceso_id INTEGER REFERENCES procesos_produccion(id), aplica BOOLEAN)'))
        # Legacy packing lists: no estado column at all before 0021.
        c.execute(text('CREATE TABLE packing_lists (id INTEGER PRIMARY KEY, nombre TEXT, '
                       'archivado BOOLEAN, fecha_archivado TEXT, archivado_por_id INTEGER, '
                       'fecha_creacion TEXT)'))
        # Roles use ids that deliberately differ from the target's.
        c.execute(text("INSERT INTO roles_sistema VALUES (7,'administrador_sistema'),"
                       "(8,'produccion_oficina'),(9,'rol_legado')"))
        c.execute(text("INSERT INTO usuarios VALUES (1,'sebastian','h','editor',1,'Sebastian'),"
                       "(2,'ana','h','viewer',1,'Ana')"))
        c.execute(text('INSERT INTO usuario_roles VALUES (1,7),(1,8),(2,9)'))
        c.execute(text("INSERT INTO procesos_produccion VALUES (3,'hab'),(4,'arm')"))
        c.execute(text("INSERT INTO catalogo_ot VALUES (11,'2026-1','C','2026-01-01','d','En Proceso',"
                       "'2026-02-01',1,'{}','{}',0,NULL,NULL,'2026-01-01','descartada')"))
        c.execute(text('INSERT INTO avance_elemento_proceso VALUES (21,3,1),(22,4,0)'))
        # The four real shapes: archived with date + user, and three active.
        c.execute(text("INSERT INTO packing_lists VALUES "
                       "(1,'PL ARCHIVADO',1,'2026-02-01',1,'2026-01-01'),"
                       "(2,'PL ACTIVO',0,NULL,NULL,'2026-01-02'),"
                       "(3,'PL ACTIVO 2',0,NULL,NULL,'2026-01-03'),"
                       "(4,'PL ACTIVO 3',0,NULL,NULL,'2026-01-04')"))


#: The Alembic revision the Neon→Azure target is pinned at.
MIGRATION_TARGET_REVISION = '20260905_0027'


def _build_target(engine, *, revision=MIGRATION_TARGET_REVISION):
    with engine.begin() as c:
        c.execute(text('CREATE TABLE alembic_version (version_num VARCHAR(32))'))
        c.execute(text('INSERT INTO alembic_version VALUES (:r)'), {'r': revision})
        c.execute(text('CREATE TABLE roles_sistema (id INTEGER PRIMARY KEY, clave VARCHAR(50))'))
        c.execute(text('CREATE TABLE usuarios (id INTEGER PRIMARY KEY, username VARCHAR(50), '
                       'password_hash VARCHAR(255), rol VARCHAR(20), activo BOOLEAN, nombre VARCHAR(100))'))
        c.execute(text('CREATE TABLE usuario_roles (usuario_id INTEGER, rol_id INTEGER)'))
        c.execute(text('CREATE TABLE procesos_produccion (id INTEGER PRIMARY KEY, codigo VARCHAR(10))'))
        c.execute(text('CREATE TABLE catalogo_ot (item INTEGER PRIMARY KEY, ot VARCHAR(50), '
                       'cliente VARCHAR(100), fecha_iniciado TEXT, descripcion TEXT, estado VARCHAR(30), '
                       'fecha_termino TEXT, version INTEGER, process_weights TEXT, active_processes TEXT, '
                       'archivado BOOLEAN, fecha_archivado TEXT, archivado_por_id INTEGER, '
                       'fecha_actualizacion TEXT)'))
        c.execute(text('CREATE TABLE avance_elemento_proceso (id INTEGER PRIMARY KEY, '
                       'proceso_id INTEGER REFERENCES procesos_produccion(id), aplica BOOLEAN, '
                       "estado VARCHAR(16) NOT NULL DEFAULT 'PENDIENTE', "
                       "CONSTRAINT ck_avance_omitido_v5 CHECK (aplica OR estado = 'OMITIDO'))"))
        # The exact 0027 packing-list invariants, verbatim from 20260830_0021.
        c.execute(text('CREATE TABLE packing_lists (id INTEGER PRIMARY KEY, nombre TEXT, '
                       'archivado BOOLEAN, fecha_archivado TEXT, archivado_por_id INTEGER, '
                       "fecha_creacion TEXT, estado VARCHAR(15) NOT NULL DEFAULT 'BORRADOR', "
                       "CONSTRAINT ck_packing_lists_estado_v5 "
                       "CHECK (estado IN ('BORRADOR','ACTIVO','ARCHIVADO')), "
                       "CONSTRAINT ck_packing_lists_archivo_estado_v5 "
                       "CHECK ((estado = 'ARCHIVADO') = (fecha_archivado IS NOT NULL)))"))
        # All four 0027 tables must exist on the target; the tool fails if any
        # is missing, so the double provides the complete set.
        c.execute(text('CREATE TABLE puestos_produccion (id INTEGER PRIMARY KEY)'))
        c.execute(text('CREATE TABLE personal_puestos_produccion (personal_id INTEGER, puesto_id INTEGER)'))
        c.execute(text('CREATE TABLE registros_tareo_produccion (id INTEGER PRIMARY KEY)'))
        c.execute(text('CREATE TABLE ot_produccion_meta (id INTEGER PRIMARY KEY)'))
        # Target ids for the same natural keys are different on purpose.
        c.execute(text("INSERT INTO roles_sistema VALUES (1,'administrador_sistema'),"
                       "(2,'produccion_oficina'),(3,'gerencia')"))
        c.execute(text("INSERT INTO procesos_produccion VALUES (55,'hab'),(66,'arm')"))


@pytest.fixture()
def pair(tmp_path):
    source = _database(tmp_path, 'source.sqlite')
    target = _database(tmp_path, 'target.sqlite')
    _build_source(source)
    _build_target(target)
    return source, target


def _connections(pair):
    source, target = pair
    return source.connect(), target.connect()


# ---------------------------------------------------------------------------
# Revision safeguard and dry run
# ---------------------------------------------------------------------------

def test_target_must_be_exactly_the_required_revision(tmp_path, monkeypatch):
    source = _database(tmp_path, 's.sqlite')
    target = _database(tmp_path, 't.sqlite')
    _build_source(source)
    _build_target(target, revision='20260830_0025')
    monkeypatch.setenv('SOURCE_DATABASE_URL', str(source.url))
    monkeypatch.setenv('TARGET_DATABASE_URL', str(target.url))
    with pytest.raises(tool.MigrationAbort) as failure:
        tool.run()
    assert tool.REQUIRED_TARGET_REVISION in str(failure.value)


def test_dry_run_writes_nothing(pair, monkeypatch, capsys):
    source, target = pair
    monkeypatch.setenv('SOURCE_DATABASE_URL', str(source.url))
    monkeypatch.setenv('TARGET_DATABASE_URL', str(target.url))
    assert tool.run() == 0
    with target.connect() as c:
        for table in ('usuarios', 'catalogo_ot', 'usuario_roles',
                      'avance_elemento_proceso'):
            assert c.execute(text(f'SELECT count(*) FROM {table}')).scalar() == 0
    assert 'No se escribió NADA' in capsys.readouterr().out


# ---------------------------------------------------------------------------
# Column intersection, ordering, mapping
# ---------------------------------------------------------------------------

def test_only_columns_present_on_both_sides_are_copied(pair):
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        plan = tool.build_plan(source_conn, target_conn)
    catalogo = plan['columns']['catalogo_ot']
    assert 'columna_retirada' in catalogo['source_only']
    assert 'columna_retirada' not in catalogo['copy']
    assert len(catalogo['copy']) == 14
    # A target-only column is left to its own default.
    assert 'estado' in plan['columns']['avance_elemento_proceso']['target_only']


def test_rbac_tables_are_preserved_and_never_copied(pair):
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        plan = tool.build_plan(source_conn, target_conn)
    for table in ('roles_sistema', 'alembic_version', 'procesos_produccion'):
        assert table not in plan['copy_tables']
        assert table in plan['preserved']
    # usuario_roles is rebuilt semantically, not copied.
    assert 'usuario_roles' not in plan['copy_tables']
    assert 'usuarios' in plan['copy_tables']


def test_migration_order_places_parents_before_children():
    foreign_keys = {
        'componentes_ot': [(['pl_id'], 'packing_lists', ['id'])],
        'packing_lists': [(['ot_id'], 'catalogo_ot', ['item'])],
        'catalogo_ot': [],
    }
    order = tool.topological_order(
        ['componentes_ot', 'packing_lists', 'catalogo_ot'], foreign_keys
    )
    assert order.index('catalogo_ot') < order.index('packing_lists')
    assert order.index('packing_lists') < order.index('componentes_ot')


def test_a_foreign_key_cycle_is_reported_not_reordered():
    with pytest.raises(tool.MigrationAbort) as failure:
        tool.topological_order(['a', 'b'], {
            'a': [(['b_id'], 'b', ['id'])],
            'b': [(['a_id'], 'a', ['id'])],
        })
    assert 'Ciclo' in str(failure.value)


def test_roles_map_by_key_never_by_numeric_id(pair):
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        mapping, unmapped, source_roles, target_roles = tool.build_role_mapping(
            source_conn, target_conn
        )
    # Source id 7 is administrador_sistema; on the target that key is id 1.
    assert mapping[7] == 1
    assert mapping[8] == 2
    assert source_roles['administrador_sistema'] == 7
    assert target_roles['administrador_sistema'] == 1


def test_unmapped_legacy_roles_are_reported_and_never_substituted(pair):
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        mapping, unmapped, _source, _target = tool.build_role_mapping(
            source_conn, target_conn
        )
    assert unmapped == ['rol_legado']
    # No replacement is invented for the unmapped role.
    assert 9 not in mapping


def test_seeded_catalog_ids_are_remapped_by_natural_key(pair):
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        mapping, missing = tool.build_lookup_mapping(
            source_conn, target_conn, 'procesos_produccion', 'codigo'
        )
    assert mapping == {3: 55, 4: 66}
    assert missing == []


def test_a_lookup_value_without_an_equivalent_aborts(pair):
    source, target = pair
    with target.begin() as c:
        c.execute(text('DELETE FROM procesos_produccion WHERE codigo = :c'), {'c': 'arm'})
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        mapping, missing = tool.build_lookup_mapping(
            source_conn, target_conn, 'procesos_produccion', 'codigo'
        )
        # `missing` reports the natural keys a human can act on.
        assert missing == ['arm']
        plan = tool.build_plan(source_conn, target_conn)
        remap = tool._remap_columns(
            plan['foreign_keys'], plan['copy_tables'], tool.SEMANTIC_LOOKUPS
        )
        from sqlalchemy import MetaData, Table
        metadata = MetaData()
        reflected = {
            'avance_elemento_proceso': Table(
                'avance_elemento_proceso', metadata, autoload_with=target_conn
            )
        }
        with pytest.raises(tool.MigrationAbort) as failure:
            tool.copy_table(
                source_conn, target_conn, 'avance_elemento_proceso',
                plan['columns']['avance_elemento_proceso']['copy'],
                remap, {'procesos_produccion': mapping,
                        'rutas_produccion': {}}, reflected,
            )
    assert 'no se inventa' in str(failure.value)


# ---------------------------------------------------------------------------
# Reconstruction, validation and rollback
# ---------------------------------------------------------------------------

def test_user_roles_are_rebuilt_semantically_and_skip_the_unmapped(pair):
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        mapping, _unmapped, _s, _t = tool.build_role_mapping(source_conn, target_conn)
        assigned, skipped = tool.reconstruct_user_roles(
            source_conn, target_conn, mapping
        )
        target_conn.commit()
        rows = sorted(
            tuple(row) for row in
            target_conn.execute(text('SELECT usuario_id, rol_id FROM usuario_roles'))
        )
    assert assigned == 2
    assert rows == [(1, 1), (1, 2)]          # remapped to target ids
    assert skipped == [{'usuario_id': 2, 'source_rol_id': 9}]


def test_frozen_column_counts_are_validated_not_repaired(pair):
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        plan = tool.build_plan(source_conn, target_conn)
        results = tool.validate(source_conn, target_conn, plan)
    assert results['frozen']['catalogo_ot'] == {
        'expected': 14, 'actual': 14, 'result': 'PASS'
    }
    assert results['frozen']['usuarios'] == {
        'expected': 6, 'actual': 6, 'result': 'PASS'
    }


def test_a_frozen_table_with_extra_columns_fails_validation(pair):
    source, target = pair
    with target.begin() as c:
        c.execute(text('ALTER TABLE catalogo_ot ADD COLUMN estado_operacional VARCHAR(25)'))
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        plan = tool.build_plan(source_conn, target_conn)
        results = tool.validate(source_conn, target_conn, plan)
    assert results['frozen']['catalogo_ot']['result'] == 'FAIL'
    assert results['frozen']['catalogo_ot']['actual'] == 15
    # The tool reports; it never alters a frozen table to make itself pass.
    with target.connect() as c:
        assert len(tool._columns(c, 'catalogo_ot')) == 15


def test_validation_compares_counts_and_detects_orphans(pair):
    source, target = pair
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        plan = tool.build_plan(source_conn, target_conn)
        # Insert a child row pointing at a process id that does not exist.
        target_conn.execute(text(
            'INSERT INTO avance_elemento_proceso (id, proceso_id) VALUES (99, 4242)'
        ))
        target_conn.commit()
        results = tool.validate(source_conn, target_conn, plan)
    assert results['orphan_total'] == 1
    counts = {row['table']: row for row in results['tables']}
    assert counts['catalogo_ot']['source_count'] == 1
    assert counts['catalogo_ot']['target_count'] == 0
    assert counts['catalogo_ot']['result'] == 'FAIL'


def test_target_preexisting_operational_rows_are_detected(pair):
    source, target = pair
    with target.begin() as c:
        c.execute(text("INSERT INTO usuarios VALUES (500,'previo','h','admin',1,'Previo')"))
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        plan = tool.build_plan(source_conn, target_conn)
        unexpected = tool.audit_target_preexisting(target_conn, plan)
    assert unexpected == {'usuarios': 1}


def test_primary_key_collisions_are_detected_before_writing(pair):
    source, target = pair
    with target.begin() as c:
        # Same id the source already uses for a different OT.
        c.execute(text("INSERT INTO catalogo_ot (item, ot, cliente, fecha_iniciado, "
                       "estado, version, process_weights, active_processes, archivado, "
                       "fecha_actualizacion) VALUES (11,'OTRA','C','2026-01-01','En Proceso',"
                       "1,'{}','{}',0,'2026-01-01')"))
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        plan = tool.build_plan(source_conn, target_conn)
        collisions = tool.detect_collisions(source_conn, target_conn, plan)
    assert collisions['catalogo_ot'] == [11]


def test_legacy_minus_one_sentinels_are_audited(pair):
    """The 0015 rule is applied explicitly and counted, never applied silently."""
    source, target = pair
    with source.begin() as c:
        c.execute(text('CREATE TABLE componentes_ot (id INTEGER PRIMARY KEY, '
                       'hab_real INTEGER, arm_real INTEGER)'))
        c.execute(text('INSERT INTO componentes_ot VALUES (1,-1,0),(2,-1,5)'))
    with target.begin() as c:
        c.execute(text('CREATE TABLE componentes_ot (id INTEGER PRIMARY KEY, '
                       'hab_real INTEGER, arm_real INTEGER)'))
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        plan = tool.build_plan(source_conn, target_conn)
        findings = tool.audit_legacy_sentinels(source_conn, plan)
    assert findings == {'componentes_ot.hab_real': 2}


def test_a_failure_mid_copy_rolls_the_whole_target_back(pair, monkeypatch):
    source, target = pair
    monkeypatch.setenv('SOURCE_DATABASE_URL', str(source.url))
    monkeypatch.setenv('TARGET_DATABASE_URL', str(target.url))

    original = tool.copy_table

    def explode(src, tgt, table, *args, **kwargs):
        if table == 'catalogo_ot':
            raise RuntimeError('fallo simulado a mitad de la copia')
        return original(src, tgt, table, *args, **kwargs)

    monkeypatch.setattr(tool, 'copy_table', explode)
    assert tool.run(execute=True) == 1

    with target.connect() as c:
        # usuarios is copied before catalogo_ot; the rollback must undo it too.
        assert c.execute(text('SELECT count(*) FROM usuarios')).scalar() == 0
        assert c.execute(text('SELECT count(*) FROM catalogo_ot')).scalar() == 0


def test_sequence_reset_is_skipped_where_there_is_no_sequence(pair):
    """SQLite has no sequences; the helper must degrade, not raise."""
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        plan = tool.build_plan(source_conn, target_conn)
        adjusted = tool.reset_sequences(target_conn, plan['copy_tables'])
    assert adjusted == {}


def test_execute_copies_remaps_and_validates(pair, monkeypatch, capsys):
    source, target = pair
    monkeypatch.setenv('SOURCE_DATABASE_URL', str(source.url))
    monkeypatch.setenv('TARGET_DATABASE_URL', str(target.url))
    assert tool.run(execute=True) == 0

    with target.connect() as c:
        assert c.execute(text('SELECT count(*) FROM usuarios')).scalar() == 2
        assert c.execute(text('SELECT count(*) FROM catalogo_ot')).scalar() == 1
        # Process ids were remapped to the target catalog.
        assert sorted(
            row[0] for row in
            c.execute(text('SELECT proceso_id FROM avance_elemento_proceso'))
        ) == [55, 66]
        # RBAC definitions were preserved, not overwritten from the source.
        assert sorted(
            row[0] for row in c.execute(text('SELECT clave FROM roles_sistema'))
        ) == ['administrador_sistema', 'gerencia', 'produccion_oficina']
    assert 'RESULTADO: PASS' in capsys.readouterr().out


# ---------------------------------------------------------------------------
# Historical 0014 -> 0027 upgrade semantics for legacy rows
# ---------------------------------------------------------------------------

def _prepared(source_conn, target_conn, table, mappings=None):
    plan = tool.build_plan(source_conn, target_conn)
    target_columns = set(tool._columns(target_conn, table))
    columns = tool.insert_columns(
        table, plan['columns'][table]['copy'], target_columns
    )
    remap = tool._remap_columns(
        plan['foreign_keys'], plan['copy_tables'], tool.SEMANTIC_LOOKUPS
    )
    return list(tool.prepare_rows(
        source_conn, table, columns, remap,
        mappings or {'procesos_produccion': {3: 55, 4: 66},
                     'rutas_produccion': {}},
        target_columns,
    ))


def test_archived_legacy_packing_list_becomes_archivado(pair):
    """20260830_0021: archivado -> 'ARCHIVADO', never the BORRADOR default."""
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        rows = _prepared(source_conn, target_conn, 'packing_lists')
    archived = next(row for row in rows if row['id'] == 1)
    assert archived['estado'] == 'ARCHIVADO'
    # Real history is preserved, not reset.
    assert archived['fecha_archivado'] == '2026-02-01'
    assert archived['archivado_por_id'] == 1


def test_active_legacy_packing_list_becomes_activo(pair):
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        rows = _prepared(source_conn, target_conn, 'packing_lists')
    active = [row for row in rows if row['id'] != 1]
    assert len(active) == 3
    assert {row['estado'] for row in active} == {'ACTIVO'}
    assert all(row['fecha_archivado'] is None for row in active)


def test_all_four_real_packing_list_shapes_satisfy_the_invariant(pair):
    """ck_packing_lists_archivo_estado_v5:

        (estado = 'ARCHIVADO') = (fecha_archivado IS NOT NULL)
    """
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        rows = _prepared(source_conn, target_conn, 'packing_lists')
    assert len(rows) == 4
    for row in rows:
        assert (row['estado'] == 'ARCHIVADO') == (row['fecha_archivado'] is not None)
        assert row['estado'] in ('BORRADOR', 'ACTIVO', 'ARCHIVADO')


def test_non_applicable_progress_becomes_omitido(pair):
    """20260830_0024: ck_avance_omitido_v5 rejects a PENDIENTE non-applicable row."""
    source_conn, target_conn = _connections(pair)
    with source_conn, target_conn:
        rows = {
            row['id']: row for row in
            _prepared(source_conn, target_conn, 'avance_elemento_proceso')
        }
    assert rows[21]['estado'] == 'PENDIENTE'   # aplica = true
    assert rows[22]['estado'] == 'OMITIDO'     # aplica = false
    for row in rows.values():
        assert row['aplica'] or row['estado'] == 'OMITIDO'


def test_dry_run_probe_detects_a_target_constraint_violation(pair, monkeypatch, capsys):
    """Closes the gap that let "Plan válido" precede a CheckViolation."""
    source, target = pair
    monkeypatch.setenv('SOURCE_DATABASE_URL', str(source.url))
    monkeypatch.setenv('TARGET_DATABASE_URL', str(target.url))

    # Remove the documented derivation so legacy rows fall back to BORRADOR -
    # exactly the shape that failed the real --execute.
    broken = dict(tool.HISTORICAL_UPGRADES)
    broken.pop('packing_lists')
    monkeypatch.setattr(tool, 'HISTORICAL_UPGRADES', broken)

    assert tool.run() == 1
    output = capsys.readouterr().out
    assert 'RECHAZADO en packing_lists' in output
    assert 'BLOQUEANTE' in output
    with target.connect() as c:
        assert c.execute(text('SELECT count(*) FROM packing_lists')).scalar() == 0


def test_dry_run_probe_passes_and_writes_nothing(pair, monkeypatch, capsys):
    source, target = pair
    monkeypatch.setenv('SOURCE_DATABASE_URL', str(source.url))
    monkeypatch.setenv('TARGET_DATABASE_URL', str(target.url))
    assert tool.run() == 0
    output = capsys.readouterr().out
    assert 'Todas las filas son aceptadas por el destino' in output
    assert 'No se escribió NADA' in output
    with target.connect() as c:
        for table in ('packing_lists', 'avance_elemento_proceso', 'catalogo_ot'):
            assert c.execute(text('SELECT count(*) FROM ' + table)).scalar() == 0


def test_execute_migrates_legacy_packing_lists_into_valid_0027_state(pair, monkeypatch):
    source, target = pair
    monkeypatch.setenv('SOURCE_DATABASE_URL', str(source.url))
    monkeypatch.setenv('TARGET_DATABASE_URL', str(target.url))
    assert tool.run(execute=True) == 0
    with target.connect() as c:
        rows = {
            row.id: row for row in
            c.execute(text('SELECT id, estado, archivado, fecha_archivado, '
                           'archivado_por_id FROM packing_lists'))
        }
        assert rows[1].estado == 'ARCHIVADO'
        assert rows[1].fecha_archivado == '2026-02-01'
        assert rows[1].archivado_por_id == 1
        assert {rows[index].estado for index in (2, 3, 4)} == {'ACTIVO'}
        progress = {
            row.id: row.estado for row in
            c.execute(text('SELECT id, estado FROM avance_elemento_proceso'))
        }
        assert progress == {21: 'PENDIENTE', 22: 'OMITIDO'}


def test_rollback_still_leaves_the_target_untouched_after_the_fix(pair, monkeypatch):
    source, target = pair
    monkeypatch.setenv('SOURCE_DATABASE_URL', str(source.url))
    monkeypatch.setenv('TARGET_DATABASE_URL', str(target.url))
    original = tool.copy_table

    def explode(src, tgt, table, *args, **kwargs):
        if table == 'catalogo_ot':
            raise RuntimeError('fallo simulado después de packing_lists')
        return original(src, tgt, table, *args, **kwargs)

    monkeypatch.setattr(tool, 'copy_table', explode)
    assert tool.run(execute=True) == 1
    with target.connect() as c:
        for table in ('packing_lists', 'usuarios', 'catalogo_ot',
                      'avance_elemento_proceso'):
            assert c.execute(text('SELECT count(*) FROM ' + table)).scalar() == 0


def test_the_repair_touched_no_schema():
    """The fix lives in the migration tool, never in the Alembic chain.

    The historical normalization this tool applies must stay a property of the
    tool: the moment it needs an edit to the chain the target already runs,
    the constraint that the target is at 20260905_0027 has been broken.

    This assertion originally also forbade any frontend change, which was a
    scope boundary for that one task rather than a property of the migration.
    A later task legitimately changed the SPA, so that half was dropped. For
    the same reason it no longer forbids a brand-new revision above the pinned
    target: the tool still meets Azure at 0027, and forbidding every future
    migration was never the invariant. Editing or deleting a revision at or
    below 0027 still is.
    """
    import subprocess
    repo = pathlib.Path(__file__).resolve().parents[2]
    changed = subprocess.run(
        ['git', 'status', '--short'], cwd=repo, capture_output=True, text=True,
    ).stdout
    for line in changed.splitlines():
        status, path = line[:2].strip(), line[3:].strip()
        if not path or 'migrations/versions/' not in path:
            continue
        assert status in {'??', 'A'}, 'Revisión existente tocada: ' + path
        revision = pathlib.PurePosixPath(path).name
        assert revision > MIGRATION_TARGET_REVISION, (
            'Revisión nueva por debajo del objetivo de la herramienta: ' + path
        )


def test_a_value_already_present_on_the_source_is_never_overwritten():
    payload = {'archivado': True, 'estado': 'ACTIVO',
               'fecha_archivado': None, 'fecha_creacion': '2026-01-01'}
    result = tool.apply_historical_upgrade(
        'packing_lists', dict(payload),
        {'archivado', 'estado', 'fecha_archivado', 'fecha_creacion'},
    )
    # estado was already set, so the derivation leaves it alone...
    assert result['estado'] == 'ACTIVO'
    # ...and the reconciliation keeps the invariant consistent with it.
    assert result['fecha_archivado'] is None
