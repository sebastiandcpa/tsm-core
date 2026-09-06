"""Report what a migration would target, before anyone runs one.

The runtime database and the migration database are configured independently
(``DATABASE_URL`` vs ``MIGRATIONS_DATABASE_URL``).  When they drift apart, a
migration can land on a laboratory while the application keeps serving an
un-migrated database - which is exactly how "revision 0027 is missing" survived
a successful local upgrade.

This command only reads.  It never migrates, never stamps, never repairs, and
never prints a password.

Usage (from ``backend/``):

    ../.venv/Scripts/python.exe scripts/migration_preflight.py

Exit codes: 0 aligned, 1 drift or a target behind head.
"""

import os
import pathlib
import sys

from sqlalchemy import create_engine, inspect, text

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from utils.database_settings import apply_ssl_defaults, describe, sanitized_target  # noqa: E402


REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
MIGRATIONS = pathlib.Path(__file__).resolve().parents[1] / 'migrations' / 'versions'

#: Objects introduced by 20260905_0027, used as a schema-level cross-check so a
#: stale alembic_version cannot be mistaken for a missing schema (or vice versa).
V6_OBJECTS = (
    'puestos_produccion',
    'personal_puestos_produccion',
    'registros_tareo_produccion',
    'ot_produccion_meta',
)
V6_PERSONNEL_COLUMNS = (
    'puesto_principal_id', 'jornal_actual', 'horas_base_jornal',
)


def _load_env():
    values = dict(os.environ)
    env_file = REPO_ROOT / '.env'
    if env_file.exists():
        for line in env_file.read_text(encoding='utf-8').splitlines():
            if '=' in line and not line.strip().startswith('#'):
                key, value = line.split('=', 1)
                values.setdefault(key.strip(), value.strip())
    local = REPO_ROOT / '.env.local'
    if local.exists():
        for line in local.read_text(encoding='utf-8').splitlines():
            if '=' in line and not line.strip().startswith('#'):
                key, value = line.split('=', 1)
                values[key.strip()] = value.strip()
    return values


def head_revision():
    """Highest revision on disk, derived from the migration files themselves."""
    revisions, down = set(), set()
    for path in MIGRATIONS.glob('2026*.py'):
        source = path.read_text(encoding='utf-8')
        for line in source.splitlines():
            stripped = line.strip()
            if stripped.startswith('revision =') and '=' in stripped:
                revisions.add(stripped.split('=', 1)[1].strip().strip('\'"'))
            elif stripped.startswith('down_revision =') and '=' in stripped:
                value = stripped.split('=', 1)[1].strip().strip('\'"')
                if value != 'None':
                    down.add(value)
    heads = revisions - down
    return sorted(heads)[-1] if heads else None


def probe(label, raw_url):
    report = {'label': label, 'configured': bool(raw_url)}
    if not raw_url:
        return report
    url = apply_ssl_defaults(raw_url)
    report.update(sanitized_target(url))
    report['description'] = describe(url)
    try:
        engine = create_engine(url)
        with engine.connect() as connection:
            connection.execute(text('SET TRANSACTION READ ONLY'))
            inspector = inspect(connection)
            if inspector.has_table('alembic_version'):
                report['revision'] = [
                    row[0] for row in connection.execute(
                        text('SELECT version_num FROM alembic_version')
                    )
                ]
            else:
                report['revision'] = []
            report['objects'] = {
                name: inspector.has_table(name) for name in V6_OBJECTS
            }
            personnel = set()
            if inspector.has_table('personal_produccion'):
                personnel = {
                    column['name']
                    for column in inspector.get_columns('personal_produccion')
                }
            report['columns'] = {
                name: name in personnel for name in V6_PERSONNEL_COLUMNS
            }
            report['reachable'] = True
    except Exception as error:  # pragma: no cover - depends on the environment
        report['reachable'] = False
        report['error'] = type(error).__name__
    return report


def render(report):
    print(f"--- {report['label']} ---")
    if not report['configured']:
        print('  no configurado')
        return
    print(f"  target    : {report.get('description')}")
    print(f"  host      : {report.get('host')}")
    print(f"  database  : {report.get('database')}")
    print(f"  user      : {report.get('user')}  (contraseña nunca se imprime)")
    if not report.get('reachable'):
        print(f"  estado    : INALCANZABLE ({report.get('error')})")
        return
    revision = report.get('revision') or []
    print(f"  revision  : {revision[0] if len(revision) == 1 else revision or 'sin alembic_version'}")
    missing_objects = [n for n, present in report['objects'].items() if not present]
    missing_columns = [n for n, present in report['columns'].items() if not present]
    print(f"  0027      : {'COMPLETO' if not missing_objects and not missing_columns else 'INCOMPLETO'}")
    if missing_objects:
        print(f"    tablas faltantes  : {', '.join(missing_objects)}")
    if missing_columns:
        print(f"    columnas faltantes: {', '.join(missing_columns)}")


def main():
    environment = _load_env()
    target = head_revision()

    runtime = probe('RUNTIME  (DATABASE_URL)', environment.get('DATABASE_URL'))
    migration = probe(
        'MIGRACIÓN (MIGRATIONS_DATABASE_URL)',
        environment.get('MIGRATIONS_DATABASE_URL'),
    )

    print('TSM Core · preflight de migración (solo lectura)\n')
    render(runtime)
    print()
    render(migration)
    print(f"\n  revisión objetivo (head en disco): {target}")

    warnings = []
    if runtime.get('configured') and migration.get('configured'):
        same_target = (
            runtime.get('host') == migration.get('host')
            and runtime.get('database') == migration.get('database')
        )
        if not same_target:
            warnings.append(
                'DERIVA DE CONFIGURACIÓN: la base de datos de ejecución y la de '
                'migración NO son la misma. Migrar con MIGRATIONS_DATABASE_URL '
                'no cambiará la base que sirve la aplicación.'
            )
    if not migration.get('configured'):
        warnings.append(
            'MIGRATIONS_DATABASE_URL no está definida: `flask db upgrade` usará '
            'DATABASE_URL, es decir la base de ejecución.'
        )
    runtime_revision = (runtime.get('revision') or [None])[0]
    if runtime.get('reachable') and runtime_revision != target:
        warnings.append(
            f'La base de EJECUCIÓN está en {runtime_revision} y el objetivo es '
            f'{target}: las funciones que dependen de revisiones posteriores '
            'seguirán respondiendo SCHEMA_REQUIRED.'
        )

    print('\n=== RESULTADO ===')
    if warnings:
        for warning in warnings:
            print(f'  AVISO: {warning}')
        print('\n  Esta herramienta NO migra nada. Alembic sigue siendo la única')
        print('  autoridad del esquema y AUTO_REPAIR_PRODUCTION_SCHEMA sigue apagado.')
        return 1
    print('  Ejecución y migración apuntan a la misma base y está en el objetivo.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
