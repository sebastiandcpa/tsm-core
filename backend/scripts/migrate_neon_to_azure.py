"""One-time controlled DATA migration: historical PostgreSQL -> Azure 0027.

The target schema is authoritative.  This tool copies **data only**: it never
creates, alters or drops a table, never runs Alembic, never stamps, and never
truncates.  The source is opened read-only, so a bug here cannot damage the
historical database.

Usage (from ``backend/``):

    SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... \\
        ../.venv/Scripts/python.exe scripts/migrate_neon_to_azure.py

    ...                                     # DRY RUN (default, zero writes)
    ... scripts/migrate_neon_to_azure.py --execute
    ... scripts/migrate_neon_to_azure.py --report-json report.json

``DATABASE_URL`` is deliberately ignored: the two endpoints must be named
explicitly so a migration can never be pointed at the running application's
database by accident.
"""

import argparse
import json
import os
import pathlib
import sys
from collections import defaultdict

from sqlalchemy import MetaData, Table, create_engine, inspect, text
from sqlalchemy.engine import make_url

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from utils.database_settings import apply_ssl_defaults, describe  # noqa: E402


REQUIRED_TARGET_REVISION = '20260905_0027'

#: Target rows that define the installation. Never copied from the source.
PRESERVE_ON_TARGET = frozenset({
    'alembic_version',
    'roles_sistema',
    'permisos_sistema',
    'rol_permisos',
    'system_installation',
    'system_modules',
    # Route configuration is seeded with the catalogs it joins; its ids are not
    # comparable across databases and nothing references them.
    'ruta_procesos',
})

#: Catalogs the target already seeds. Source rows referencing them are remapped
#: by natural key, because numeric ids are not comparable across databases.
SEMANTIC_LOOKUPS = {
    'procesos_produccion': 'codigo',
    'rutas_produccion': 'codigo',
}

#: Rebuilt semantically rather than copied: role ids differ between databases.
RECONSTRUCTED = frozenset({'usuario_roles'})

#: Present in 0027 with no historical source; must stay empty unless real
#: source data can be mapped without invention.
V6_TABLES = (
    'puestos_produccion', 'personal_puestos_produccion',
    'registros_tareo_produccion', 'ot_produccion_meta',
)

FROZEN_TABLES = {'catalogo_ot': 14, 'usuarios': 6}

#: Legacy process columns whose "-1 = sin registrar" sentinel revision
#: 20260824_0015 normalizes to NULL. Copying data straight into a 0027 schema
#: never runs that revision, so the SAME documented mapping is applied here.
#: This is not an invented transformation: it is the accepted 0014 -> 0015
#: semantics, and the dry run reports exactly how many rows it affects.
LEGACY_SENTINEL_COLUMNS = {
    'componentes_ot': tuple(
        f'{code}_real' for code in
        ('hab', 'arm', 'sol', 'lim', 'lib', 'gal', 'are', 'pin')
    ),
}

#: Rows the target may legitimately hold before a migration.
EXPECTED_TARGET_SEED = PRESERVE_ON_TARGET | set(SEMANTIC_LOOKUPS)

BATCH = 500


class MigrationAbort(RuntimeError):
    """A safety precondition failed; nothing was written."""


# ---------------------------------------------------------------------------
# Connections
# ---------------------------------------------------------------------------

def _require_url(name):
    raw = os.environ.get(name, '').strip()
    if not raw:
        raise MigrationAbort(
            f'{name} no está definida. Esta herramienta nunca deduce la '
            'conexión desde DATABASE_URL.'
        )
    return apply_ssl_defaults(raw)


def _identity(url):
    parsed = make_url(url)
    return ((parsed.host or '').lower(), (parsed.database or '').lower())


def _revision(connection):
    if not inspect(connection).has_table('alembic_version'):
        return None
    revisions = [
        row[0] for row in connection.execute(
            text('SELECT version_num FROM alembic_version')
        )
    ]
    return revisions[0] if len(revisions) == 1 else (revisions or None)


# ---------------------------------------------------------------------------
# Schema discovery
# ---------------------------------------------------------------------------

def _tables(connection):
    return sorted(inspect(connection).get_table_names())


def _columns(connection, table):
    return [column['name'] for column in inspect(connection).get_columns(table)]


def _counts(connection, tables):
    counts = {}
    for table in tables:
        counts[table] = connection.execute(
            text(f'SELECT count(*) FROM "{table}"')
        ).scalar_one()
    return counts


def _foreign_keys(connection, tables):
    """{table: [(local_columns, referred_table, referred_columns)]}"""
    inspector = inspect(connection)
    graph = {}
    for table in tables:
        entries = []
        for fk in inspector.get_foreign_keys(table):
            referred = fk.get('referred_table')
            if referred:
                entries.append((
                    list(fk['constrained_columns']),
                    referred,
                    list(fk['referred_columns']),
                ))
        graph[table] = entries
    return graph


def topological_order(tables, foreign_keys):
    """Parents before children, from real FK metadata - not a hardcoded list.

    Self-references are ignored (a row set is inserted in one statement batch),
    and a genuine cycle is reported rather than silently reordered.
    """
    pending = set(tables)
    dependencies = {
        table: {
            referred for _cols, referred, _ref in foreign_keys.get(table, [])
            if referred in pending and referred != table
        }
        for table in pending
    }
    ordered, remaining = [], dict(dependencies)
    while remaining:
        ready = sorted(
            table for table, deps in remaining.items()
            if not (deps - set(ordered))
        )
        if not ready:
            raise MigrationAbort(
                'Ciclo de claves foráneas detectado entre: '
                + ', '.join(sorted(remaining))
            )
        ordered.extend(ready)
        for table in ready:
            remaining.pop(table)
    return ordered


# ---------------------------------------------------------------------------
# RBAC and lookup remapping
# ---------------------------------------------------------------------------

def build_role_mapping(source, target):
    """Map source roles to target roles by key, never by numeric id."""
    source_roles = {
        row.clave: row.id
        for row in source.execute(text('SELECT id, clave FROM roles_sistema'))
    }
    target_roles = {
        row.clave: row.id
        for row in target.execute(text('SELECT id, clave FROM roles_sistema'))
    }
    mapped = {
        source_id: target_roles[clave]
        for clave, source_id in source_roles.items()
        if clave in target_roles
    }
    unmapped = sorted(set(source_roles) - set(target_roles))
    return mapped, unmapped, source_roles, target_roles


def build_lookup_mapping(source, target, table, key):
    """Remap a seeded catalog's ids by its natural key.

    A catalog absent on either side yields an empty mapping rather than an
    error: the tool must describe what it found, not assume a shape.
    """
    if not (inspect(source).has_table(table) and inspect(target).has_table(table)):
        return {}, []
    source_rows = {
        row[1]: row[0]
        for row in source.execute(text(f'SELECT id, {key} FROM "{table}"'))
    }
    target_rows = {
        row[1]: row[0]
        for row in target.execute(text(f'SELECT id, {key} FROM "{table}"'))
    }
    mapping = {
        source_id: target_rows[natural]
        for natural, source_id in source_rows.items()
        if natural in target_rows
    }
    missing = sorted(set(source_rows) - set(target_rows))
    return mapping, missing


def _remap_columns(foreign_keys, copied_tables, lookups):
    """{table: {column: lookup_table}} for FKs pointing at seeded catalogs."""
    remap = defaultdict(dict)
    for table in copied_tables:
        for local_columns, referred, _referred in foreign_keys.get(table, []):
            if referred in lookups and len(local_columns) == 1:
                remap[table][local_columns[0]] = referred
    return remap


# ---------------------------------------------------------------------------
# Planning
# ---------------------------------------------------------------------------

def build_plan(source, target):
    source_tables = _tables(source)
    target_tables = _tables(target)
    shared = [t for t in source_tables if t in target_tables]

    copy_tables = [
        table for table in shared
        if table not in PRESERVE_ON_TARGET
        and table not in SEMANTIC_LOOKUPS
        and table not in RECONSTRUCTED
    ]
    foreign_keys = _foreign_keys(target, target_tables)
    order = [t for t in topological_order(copy_tables, foreign_keys) if t in copy_tables]

    columns = {}
    for table in copy_tables:
        source_columns = _columns(source, table)
        target_columns = _columns(target, table)
        common = [c for c in source_columns if c in target_columns]
        columns[table] = {
            'copy': common,
            'source_only': [c for c in source_columns if c not in target_columns],
            'target_only': [c for c in target_columns if c not in source_columns],
        }

    return {
        'source_tables': source_tables,
        'target_tables': target_tables,
        'skipped_missing_on_target': [
            t for t in source_tables if t not in target_tables
        ],
        'copy_tables': copy_tables,
        'order': order,
        'columns': columns,
        'foreign_keys': foreign_keys,
        'preserved': sorted(
            t for t in target_tables
            if t in PRESERVE_ON_TARGET or t in SEMANTIC_LOOKUPS
        ),
    }


def audit_target_preexisting(target, plan):
    """Operational rows already on a supposedly clean target."""
    unexpected = {}
    for table in plan['copy_tables']:
        count = target.execute(
            text(f'SELECT count(*) FROM "{table}"')
        ).scalar_one()
        if count and table not in EXPECTED_TARGET_SEED:
            unexpected[table] = count
    return unexpected


def audit_legacy_sentinels(source, plan):
    """Count rows carrying the pre-0015 "-1" sentinel, per column."""
    findings = {}
    for table, columns in LEGACY_SENTINEL_COLUMNS.items():
        if table not in plan['copy_tables']:
            continue
        available = set(plan['columns'][table]['copy'])
        for column in columns:
            if column not in available:
                continue
            count = source.execute(
                text(f'SELECT count(*) FROM "{table}" WHERE "{column}" = -1')
            ).scalar_one()
            if count:
                findings[f'{table}.{column}'] = count
    return findings


def detect_collisions(source, target, plan):
    """Primary-key values that already exist on the target."""
    collisions = {}
    inspector = inspect(target)
    for table in plan['copy_tables']:
        pk = inspector.get_pk_constraint(table).get('constrained_columns') or []
        if len(pk) != 1:
            continue
        key = pk[0]
        if key not in plan['columns'][table]['copy']:
            continue
        source_ids = {
            row[0] for row in source.execute(text(f'SELECT "{key}" FROM "{table}"'))
        }
        if not source_ids:
            continue
        target_ids = {
            row[0] for row in target.execute(text(f'SELECT "{key}" FROM "{table}"'))
        }
        shared = source_ids & target_ids
        if shared:
            collisions[table] = sorted(shared)[:10]
    return collisions


# ---------------------------------------------------------------------------
# Execution
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Historical upgrade semantics (0014 -> 0027)
# ---------------------------------------------------------------------------
#
# Copying rows straight into an already-migrated schema skips the data steps
# the Alembic chain performs.  A column that exists only on the target then
# falls back to its server default, which for legacy rows can contradict a
# 0027 CHECK constraint.  Each function below reproduces EXACTLY the UPDATE the
# authoritative revision applies to pre-existing rows - no state value is
# guessed, and no business history is invented.


def _upgrade_packing_lists(payload, columns):
    """Revision 20260830_0021.

        UPDATE packing_lists
        SET estado = CASE WHEN archivado THEN 'ARCHIVADO' ELSE 'ACTIVO' END
        WHERE estado IS NULL

    The 'BORRADOR' server default applies to rows created AFTER the migration,
    never to migrated history.  0021 then reconciles fecha_archivado with the
    flag so ck_packing_lists_archivo_estado_v5 - (estado = 'ARCHIVADO') =
    (fecha_archivado IS NOT NULL) - holds.  archivado_por_id is preserved: the
    revision does not touch it and the archive decision is never reversed.
    """
    if 'estado' in columns and payload.get('estado') is None:
        payload['estado'] = 'ARCHIVADO' if payload.get('archivado') else 'ACTIVO'
    if 'fecha_archivado' in columns:
        archived = payload.get('estado') == 'ARCHIVADO'
        if archived and payload.get('fecha_archivado') is None:
            payload['fecha_archivado'] = payload.get('fecha_creacion')
        elif not archived and payload.get('fecha_archivado') is not None:
            payload['fecha_archivado'] = None
    return payload


def _upgrade_importaciones(payload, columns):
    """Revision 20260830_0021: inherited imports are already CONFIRMADA."""
    if 'estado' in columns and payload.get('estado') is None:
        payload['estado'] = 'CONFIRMADA'
    if 'fecha_resolucion' in columns and payload.get('estado') in {
        'RECHAZADA', 'CONFIRMADA', 'FALLIDA'
    } and payload.get('fecha_resolucion') is None:
        payload['fecha_resolucion'] = payload.get('fecha_creacion')
    return payload


def _upgrade_avance(payload, columns):
    """Revision 20260830_0024.

        UPDATE avance_elemento_proceso
        SET estado = CASE WHEN aplica THEN 'PENDIENTE' ELSE 'OMITIDO' END

    ck_avance_omitido_v5 requires "aplica OR estado = 'OMITIDO'", so a
    non-applicable row left on the 'PENDIENTE' default would be rejected.
    """
    if 'estado' in columns and payload.get('estado') is None:
        payload['estado'] = 'PENDIENTE' if payload.get('aplica') else 'OMITIDO'
    return payload


def _upgrade_asignaciones(payload, columns):
    """Revision 20260830_0024: vigencia opens at the assignment's creation."""
    if 'vigente_desde' in columns and payload.get('vigente_desde') is None:
        payload['vigente_desde'] = payload.get('fecha_creacion')
    return payload


#: table -> (callable, target-only columns the callable populates)
HISTORICAL_UPGRADES = {
    'packing_lists': (_upgrade_packing_lists, ('estado',)),
    'importaciones_packing_list': (
        _upgrade_importaciones, ('estado', 'fecha_resolucion'),
    ),
    'avance_elemento_proceso': (_upgrade_avance, ('estado',)),
    'asignaciones_personal_proceso': (_upgrade_asignaciones, ('vigente_desde',)),
}


def insert_columns(table, copy_columns, target_columns):
    """Copied columns plus the target-only columns a revision derives."""
    columns = list(copy_columns)
    _upgrade, derived = HISTORICAL_UPGRADES.get(table, (None, ()))
    for column in derived:
        if column in target_columns and column not in columns:
            columns.append(column)
    return columns


def apply_historical_upgrade(table, payload, columns):
    upgrade, _derived = HISTORICAL_UPGRADES.get(table, (None, ()))
    return upgrade(payload, columns) if upgrade else payload


def prepare_rows(source, table, columns, remap, mappings, target_columns):
    """Yield the exact payloads that will be inserted.

    The dry-run probe and --execute share this generator, so what the probe
    validates is byte-for-byte what the migration would write.
    """
    source_columns = [c for c in columns if c in target_columns]
    selected = [c for c in source_columns if c not in
                HISTORICAL_UPGRADES.get(table, (None, ()))[1]]
    quoted = ', '.join(f'"{c}"' for c in selected)
    for row in source.execute(text(f'SELECT {quoted} FROM "{table}"')).mappings():
        payload = {column: row[column] for column in selected}
        for column, lookup in remap.get(table, {}).items():
            value = payload.get(column)
            if value is not None:
                if value not in mappings[lookup]:
                    raise MigrationAbort(
                        f'{table}.{column}={value} referencia una fila de '
                        f'{lookup} que no existe en el destino; no se inventa '
                        'una equivalencia.'
                    )
                payload[column] = mappings[lookup][value]
        for column in LEGACY_SENTINEL_COLUMNS.get(table, ()):
            if payload.get(column) == -1:
                payload[column] = None
        payload = apply_historical_upgrade(table, payload, source_columns)
        yield payload


def copy_table(source, target, table, columns, remap, mappings, reflected):
    """Copy one table's rows using the TARGET column types.

    The insert is built from the reflected target table rather than raw SQL, so
    JSON/JSONB, arrays, numerics and timestamps are adapted by the target's own
    type definitions instead of being pushed through as opaque Python objects.
    """
    target_table = reflected[table]
    statement = target_table.insert()
    target_columns = set(target_table.columns.keys())
    insert_cols = insert_columns(table, columns, target_columns)
    copied, batch = 0, []
    for payload in prepare_rows(
        source, table, insert_cols, remap, mappings, target_columns
    ):
        batch.append(payload)
        if len(batch) >= BATCH:
            target.execute(statement, batch)
            copied += len(batch)
            batch = []
    if batch:
        target.execute(statement, batch)
        copied += len(batch)
    return copied


def probe_constraints(source, target, plan, remap, mappings, reflected):
    """Rehearse the real inserts on the target, then roll everything back.

    A dry run that only compares metadata cannot see a CHECK constraint the
    migrated VALUES would violate - which is exactly how a "Plan válido" was
    followed by a CheckViolation on --execute.  This rehearses the actual
    statements inside a transaction that is always rolled back, so every
    CHECK, NOT NULL, FK and type incompatibility surfaces before anything is
    committed.  Explicit ids are supplied, so no sequence is consumed.
    """
    failures = []
    try:
        for table in plan['order']:
            columns = plan['columns'][table]['copy']
            if not columns:
                continue
            target_table = reflected[table]
            target_columns = set(target_table.columns.keys())
            insert_cols = insert_columns(table, columns, target_columns)
            batch = []
            try:
                for payload in prepare_rows(
                    source, table, insert_cols, remap, mappings, target_columns
                ):
                    batch.append(payload)
                    if len(batch) >= BATCH:
                        target.execute(target_table.insert(), batch)
                        batch = []
                if batch:
                    target.execute(target_table.insert(), batch)
            except MigrationAbort:
                raise
            except Exception as error:
                original = getattr(error, 'orig', error)
                failures.append({
                    'table': table,
                    'error': type(original).__name__,
                    'detail': str(original).strip().splitlines()[0][:300],
                })
                break
    finally:
        target.rollback()
    return failures


def reconstruct_user_roles(source, target, role_mapping):
    """Rebuild usuario_roles by role key; ambiguity is never auto-resolved."""
    assigned, skipped = 0, []
    rows = source.execute(
        text('SELECT usuario_id, rol_id FROM usuario_roles')
    ).all()
    for usuario_id, rol_id in rows:
        target_role = role_mapping.get(rol_id)
        if target_role is None:
            skipped.append({'usuario_id': usuario_id, 'source_rol_id': rol_id})
            continue
        target.execute(
            text(
                'INSERT INTO usuario_roles (usuario_id, rol_id) '
                'VALUES (:u, :r) ON CONFLICT DO NOTHING'
            ),
            {'u': usuario_id, 'r': target_role},
        )
        assigned += 1
    return assigned, skipped


def reset_sequences(target, tables):
    """Realign every sequence-backed PK so future inserts cannot collide."""
    adjusted = {}
    if target.dialect.name != 'postgresql':
        return adjusted
    inspector = inspect(target)
    for table in tables:
        pk = inspector.get_pk_constraint(table).get('constrained_columns') or []
        if len(pk) != 1:
            continue
        key = pk[0]
        sequence = target.execute(
            text('SELECT pg_get_serial_sequence(:t, :c)'),
            {'t': table, 'c': key},
        ).scalar()
        if not sequence:
            continue
        next_value = target.execute(
            text(f'SELECT setval(:s, COALESCE((SELECT MAX("{key}") FROM "{table}"), 0) + 1, false)'),
            {'s': sequence},
        ).scalar()
        adjusted[table] = {'sequence': sequence, 'next_value': int(next_value)}
    return adjusted


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------

def validate(source, target, plan):
    results = {'tables': [], 'frozen': {}, 'v6_tables': {}, 'orphans': {},
               'duplicates': {}, 'revision': _revision(target)}
    for table in plan['copy_tables']:
        source_count = source.execute(
            text(f'SELECT count(*) FROM "{table}"')
        ).scalar_one()
        target_count = target.execute(
            text(f'SELECT count(*) FROM "{table}"')
        ).scalar_one()
        results['tables'].append({
            'table': table,
            'source_count': source_count,
            'target_count': target_count,
            'difference': target_count - source_count,
            'result': 'PASS' if target_count >= source_count else 'FAIL',
        })

    for table, expected in FROZEN_TABLES.items():
        actual = len(_columns(target, table)) if inspect(target).has_table(table) else 0
        results['frozen'][table] = {
            'expected': expected, 'actual': actual,
            'result': 'PASS' if actual == expected else 'FAIL',
        }

    for table in V6_TABLES:
        present = inspect(target).has_table(table)
        results['v6_tables'][table] = {
            'present': present,
            'rows': target.execute(
                text(f'SELECT count(*) FROM "{table}"')
            ).scalar_one() if present else None,
            'result': 'PASS' if present else 'FAIL',
        }

    for table in plan['copy_tables']:
        for local_columns, referred, referred_columns in plan['foreign_keys'].get(table, []):
            if len(local_columns) != 1 or len(referred_columns) != 1:
                continue
            column, referred_column = local_columns[0], referred_columns[0]
            if column not in plan['columns'][table]['copy']:
                continue
            orphans = target.execute(text(
                f'SELECT count(*) FROM "{table}" child '
                f'LEFT JOIN "{referred}" parent '
                f'  ON parent."{referred_column}" = child."{column}" '
                f'WHERE child."{column}" IS NOT NULL AND parent."{referred_column}" IS NULL'
            )).scalar_one()
            if orphans:
                results['orphans'][f'{table}.{column}->{referred}'] = orphans

    inspector = inspect(target)
    for table in plan['copy_tables']:
        pk = inspector.get_pk_constraint(table).get('constrained_columns') or []
        if len(pk) != 1:
            continue
        key = pk[0]
        duplicates = target.execute(text(
            f'SELECT count(*) FROM (SELECT "{key}" FROM "{table}" '
            f'GROUP BY "{key}" HAVING count(*) > 1) d'
        )).scalar_one()
        if duplicates:
            results['duplicates'][table] = duplicates

    results['orphan_total'] = sum(results['orphans'].values())
    results['duplicate_total'] = sum(results['duplicates'].values())
    return results


# ---------------------------------------------------------------------------
# Reporting
# ---------------------------------------------------------------------------

def _section(title):
    print(f'\n=== {title} ===')


def run(execute=False, report_path=None, probe=True):
    source_url = _require_url('SOURCE_DATABASE_URL')
    target_url = _require_url('TARGET_DATABASE_URL')

    if _identity(source_url) == _identity(target_url):
        raise MigrationAbort(
            'RECHAZADO: origen y destino son la misma base de datos.'
        )

    # Managed/serverless PostgreSQL (Neon, Azure Flexible Server) drops idle
    # connections; pre-ping replaces a stale one instead of failing the run.
    engine_kwargs = {'pool_pre_ping': True, 'pool_recycle': 300}
    source_engine = create_engine(source_url, **engine_kwargs)
    target_engine = create_engine(target_url, **engine_kwargs)
    report = {'mode': 'execute' if execute else 'dry-run'}

    with source_engine.connect() as source:
        # Hard guarantee: on PostgreSQL this connection cannot write to the
        # historical database at all, whatever the rest of the code does.
        if source.dialect.name == 'postgresql':
            source.execute(text('SET TRANSACTION READ ONLY'))
        with target_engine.connect() as target:
            source_revision = _revision(source)
            target_revision = _revision(target)
            print('TSM Core · migración de datos (destino = esquema autoritativo)\n')
            print(f'  SOURCE : {describe(source_url)}')
            print(f'           revision {source_revision}')
            print(f'  TARGET : {describe(target_url)}')
            print(f'           revision {target_revision}')
            report['source'] = {'target': describe(source_url), 'revision': source_revision}
            report['target'] = {'target': describe(target_url), 'revision': target_revision}

            if target_revision != REQUIRED_TARGET_REVISION:
                raise MigrationAbort(
                    f'RECHAZADO: el destino está en {target_revision}; se '
                    f'requiere exactamente {REQUIRED_TARGET_REVISION}.'
                )

            plan = build_plan(source, target)
            report['plan'] = {
                'order': plan['order'],
                'skipped_missing_on_target': plan['skipped_missing_on_target'],
                'preserved': plan['preserved'],
                'columns': plan['columns'],
            }

            _section('TABLAS')
            print(f"  origen  : {len(plan['source_tables'])}")
            print(f"  destino : {len(plan['target_tables'])}")
            print(f"  a copiar: {len(plan['copy_tables'])}")
            if plan['skipped_missing_on_target']:
                print(f"  sin equivalente en destino: {plan['skipped_missing_on_target']}")
            print(f"  preservadas en destino: {plan['preserved']}")

            _section('ORDEN DE MIGRACIÓN (derivado de claves foráneas reales)')
            for index, table in enumerate(plan['order'], 1):
                info = plan['columns'][table]
                print(f'  {index:2d}. {table:34s} columnas={len(info["copy"])}'
                      f' solo-origen={len(info["source_only"])}'
                      f' solo-destino={len(info["target_only"])}')
                if info['source_only']:
                    print(f'      omitidas (no existen en destino): {info["source_only"]}')

            role_mapping, unmapped_roles, source_roles, target_roles = build_role_mapping(
                source, target
            )
            _section('RBAC')
            print(f'  roles origen : {len(source_roles)} · destino: {len(target_roles)}')
            print(f'  mapeados por clave: {len(role_mapping)}')
            print(f'  SIN MAPEO (no se otorga ningún reemplazo): {unmapped_roles or "ninguno"}')
            report['rbac'] = {
                'mapped': len(role_mapping),
                'unmapped_source_roles': unmapped_roles,
                'source_roles': sorted(source_roles),
                'target_roles': sorted(target_roles),
            }

            mappings, lookup_missing = {}, {}
            for table, key in SEMANTIC_LOOKUPS.items():
                mapping, missing = build_lookup_mapping(source, target, table, key)
                mappings[table] = mapping
                if missing:
                    lookup_missing[table] = missing
            _section('CATÁLOGOS SEMÁNTICOS (id remapeado por clave natural)')
            for table, key in SEMANTIC_LOOKUPS.items():
                print(f'  {table:26s} clave={key} mapeados={len(mappings[table])}'
                      f' sin equivalente={lookup_missing.get(table, [])}')
            report['lookups'] = {
                table: {'mapped': len(mappings[table]),
                        'missing': lookup_missing.get(table, [])}
                for table in SEMANTIC_LOOKUPS
            }

            source_counts = _counts(source, plan['copy_tables'])
            target_pre = _counts(target, plan['copy_tables'])
            report['source_counts'] = source_counts
            report['target_pre_counts'] = target_pre

            _section('CONTEOS')
            for table in plan['order']:
                print(f'  {table:34s} origen={source_counts[table]:6d}'
                      f'  destino_previo={target_pre[table]:6d}')

            sentinels = audit_legacy_sentinels(source, plan)
            report['legacy_sentinels_normalized'] = sentinels
            unexpected = audit_target_preexisting(target, plan)
            collisions = detect_collisions(source, target, plan)
            report['target_preexisting_operational'] = unexpected
            report['collisions'] = collisions

            _section('SEGURIDAD PREVIA')
            print(f'  filas operativas ya presentes en destino: {unexpected or "ninguna"}')
            print(f'  colisiones de clave primaria: {collisions or "ninguna"}')
            if sentinels:
                print('  valores heredados "-1" que se normalizan a NULL '
                      '(regla de la revisión 20260824_0015):')
                for key, count in sorted(sentinels.items()):
                    print(f'      {key}: {count} fila(s)')
            else:
                print('  valores heredados "-1": ninguno')

            frozen = {
                table: len(_columns(target, table))
                for table in FROZEN_TABLES if inspect(target).has_table(table)
            }
            print(f'  columnas congeladas destino: {frozen}')
            report['frozen_before'] = frozen

            blocking = []
            if unexpected:
                blocking.append('el destino ya contiene filas operativas')
            if collisions:
                blocking.append('existen colisiones de clave primaria')
            for table, missing in lookup_missing.items():
                blocking.append(f'{table} tiene ids sin equivalente: {missing}')
            for table, expected in FROZEN_TABLES.items():
                if frozen.get(table) != expected:
                    blocking.append(
                        f'{table} tiene {frozen.get(table)} columnas, se esperan {expected}'
                    )

            remap = _remap_columns(
                plan['foreign_keys'], plan['copy_tables'], SEMANTIC_LOOKUPS
            )
            metadata = MetaData()
            reflected = {
                table: Table(table, metadata, autoload_with=target)
                for table in plan['copy_tables']
            }

            if not execute:
                if probe and not blocking:
                    _section('ENSAYO DE RESTRICCIONES (transacción revertida)')
                    print('  Se ejecutan los INSERT reales y se revierten: así'
                          ' se detecta cualquier CHECK/NOT NULL/FK que los')
                    print('  valores migrados violarían, antes de --execute.')
                    probe_failures = probe_constraints(
                        source, target, plan, remap, mappings, reflected
                    )
                    report['constraint_probe'] = probe_failures
                    if probe_failures:
                        for failure in probe_failures:
                            print(f"  RECHAZADO en {failure['table']}: "
                                  f"{failure['error']} · {failure['detail']}")
                            blocking.append(
                                f"{failure['table']} viola una restricción del "
                                f"destino: {failure['error']}"
                            )
                    else:
                        print('  Todas las filas son aceptadas por el destino.')
                        print('  Transacción revertida: el destino no cambió.')
                _section('RESULTADO DRY RUN')
                if blocking:
                    for item in blocking:
                        print(f'  BLOQUEANTE: {item}')
                else:
                    print('  Plan válido. No se escribió NADA en el destino.')
                print('\n  Ejecuta con --execute para aplicar la migración.')
                report['blocking'] = blocking
                report['result'] = 'BLOCKED' if blocking else 'READY'
                if report_path:
                    pathlib.Path(report_path).write_text(
                        json.dumps(report, indent=2, default=str), encoding='utf-8'
                    )
                return 1 if blocking else 0

            if blocking:
                raise MigrationAbort(
                    'No se ejecuta la migración: ' + '; '.join(blocking)
                )

            copied, assigned, skipped_assignments = {}, 0, []
            # SQLAlchemy autobegins on the first statement, so the writes below
            # already share one transaction with the reads above; commit or
            # roll back that transaction explicitly.
            try:
                for table in plan['order']:
                    columns = plan['columns'][table]['copy']
                    if not columns:
                        continue
                    copied[table] = copy_table(
                        source, target, table, columns, remap, mappings,
                        reflected,
                    )
                    print(f'  copiado {table:34s} {copied[table]} filas')
                if inspect(target).has_table('usuario_roles'):
                    assigned, skipped_assignments = reconstruct_user_roles(
                        source, target, role_mapping
                    )
                    print(f'  usuario_roles reconstruidos: {assigned}'
                          f' · omitidos por rol sin mapeo: {len(skipped_assignments)}')
                sequences = reset_sequences(target, plan['copy_tables'])
                target.commit()
            except Exception as error:
                target.rollback()
                report['result'] = 'FAILED'
                report['error'] = f'{type(error).__name__}: {error}'
                print(f'\n  ERROR: {type(error).__name__}: {error}')
                print('  La transacción se revirtió por completo; el destino no cambió.')
                if report_path:
                    pathlib.Path(report_path).write_text(
                        json.dumps(report, indent=2, default=str), encoding='utf-8'
                    )
                return 1

            report['copied'] = copied
            report['user_roles_assigned'] = assigned
            report['user_roles_skipped'] = skipped_assignments
            report['sequences'] = sequences

            validation = validate(source, target, plan)
            report['validation'] = validation

            _section('VALIDACIÓN')
            for row in validation['tables']:
                print(f"  {row['table']:34s} origen={row['source_count']:6d}"
                      f" destino={row['target_count']:6d}"
                      f" dif={row['difference']:+d}  {row['result']}")
            print(f"\n  huérfanos FK: {validation['orphan_total']}"
                  f" · PK duplicadas: {validation['duplicate_total']}")
            for table, info in validation['frozen'].items():
                print(f"  {table}: {info['actual']} columnas (esperadas "
                      f"{info['expected']}) {info['result']}")
            for table, info in validation['v6_tables'].items():
                print(f"  {table}: presente={info['present']} filas={info['rows']}")
            print(f"  alembic destino: {validation['revision']}")

            failed = (
                any(row['result'] == 'FAIL' for row in validation['tables'])
                or any(i['result'] == 'FAIL' for i in validation['frozen'].values())
                or any(i['result'] == 'FAIL' for i in validation['v6_tables'].values())
                or validation['orphan_total']
                or validation['duplicate_total']
                or validation['revision'] != REQUIRED_TARGET_REVISION
            )
            report['result'] = 'FAILED' if failed else 'PASS'
            if report_path:
                pathlib.Path(report_path).write_text(
                    json.dumps(report, indent=2, default=str), encoding='utf-8'
                )
            print(f"\n=== RESULTADO: {report['result']} ===")
            return 1 if failed else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true',
                        help='Aplica la migración. Sin esta bandera es dry run.')
    parser.add_argument('--report-json', dest='report_json', default=None)
    parser.add_argument('--no-probe', dest='probe', action='store_false',
                        help='Omite el ensayo de restricciones del dry run.')
    args = parser.parse_args()
    try:
        return run(execute=args.execute, report_path=args.report_json,
                   probe=args.probe)
    except MigrationAbort as error:
        print(f'\n{error}')
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
