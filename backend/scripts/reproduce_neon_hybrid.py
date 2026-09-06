"""Rebuild the confirmed Neon hybrid state locally and validate the upgrade.

The production database reports ``alembic_version = 20260824_0014`` while the
retired runtime auto-repair had already created part of the objects described by
revisions 0015..0018.  Validating against a clean 0025 lab therefore proves
nothing: this script reproduces the real hybrid and then runs the *normal*
``flask db upgrade`` path over it, with no stamp and no manual DDL in between.

Usage (from ``backend/``):

    ../.venv/Scripts/python.exe scripts/reproduce_neon_hybrid.py

The target is taken from ``NEON_HYBRID_DATABASE_URL`` or defaults to the local
disposable lab.  It refuses to run against anything that is not an explicitly
allow-listed local test database.
"""

import os
import pathlib
import subprocess
import sys

from sqlalchemy import create_engine, inspect, text


REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
BACKEND = REPO_ROOT / 'backend'
DEFAULT_DATABASE = 'tsm_core_v5_restore_test'
ALLOWED_DATABASES = {'tsm_core_v5_restore_test', 'tsm_core_neon_hybrid_test'}
ALLOWED_HOSTS = {'localhost', '127.0.0.1'}

PROCESS_COLUMNS = ('hab', 'arm', 'sol', 'lim', 'lib', 'gal', 'are', 'pin')

FROZEN_CATALOGO_OT = (
    'item', 'ot', 'cliente', 'fecha_iniciado', 'descripcion', 'estado',
    'fecha_termino', 'version', 'process_weights', 'active_processes',
    'archivado', 'fecha_archivado', 'archivado_por_id', 'fecha_actualizacion',
)
FROZEN_USUARIOS = ('id', 'username', 'password_hash', 'rol', 'activo', 'nombre')


def _env():
    values = {}
    env_file = REPO_ROOT / '.env'
    if env_file.exists():
        for line in env_file.read_text(encoding='utf-8').splitlines():
            if '=' in line and not line.strip().startswith('#'):
                key, value = line.split('=', 1)
                values[key.strip()] = value.strip()
    return values


def _target_url():
    url = os.environ.get('NEON_HYBRID_DATABASE_URL')
    if not url:
        base = _env().get('MIGRATIONS_DATABASE_URL', '')
        if not base:
            raise SystemExit('Define NEON_HYBRID_DATABASE_URL o MIGRATIONS_DATABASE_URL.')
        url = base.rsplit('/', 1)[0] + '/' + DEFAULT_DATABASE
    from sqlalchemy.engine import make_url
    parsed = make_url(url)
    host = (parsed.host or '').lower()
    database = parsed.database or ''
    # Hard refusal: this script drops and rebuilds the whole schema.
    if host not in ALLOWED_HOSTS:
        raise SystemExit(f'RECHAZADO: host no local ({host}).')
    if 'neon' in url.lower():
        raise SystemExit('RECHAZADO: la URL menciona Neon.')
    if database not in ALLOWED_DATABASES:
        raise SystemExit(
            f'RECHAZADO: {database!r} no es un laboratorio permitido '
            f'({sorted(ALLOWED_DATABASES)}).'
        )
    return url


def _alembic(url, revision):
    """Run the real deployment command; never a stamp, never manual DDL."""
    environment = {
        **os.environ,
        'DATABASE_URL': url,
        'MIGRATIONS_DATABASE_URL': url,
        'APP_ENV': 'test',
        'SECRET_KEY': 'neon-hybrid-reproduction',
        'CHECK_DATABASE_ON_STARTUP': 'False',
        'RATELIMIT_STORAGE_URI': 'memory://',
        'AUTO_REPAIR_PRODUCTION_SCHEMA': 'False',
        'FLASK_APP': 'app.py',
    }
    result = subprocess.run(
        [sys.executable, '-m', 'flask', 'db', 'upgrade', revision],
        cwd=str(BACKEND), env=environment,
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        print(result.stdout)
        print(result.stderr, file=sys.stderr)
        raise SystemExit(f'flask db upgrade {revision} falló.')
    return result.stdout + result.stderr


def _reset_schema(connection):
    connection.execute(text('DROP SCHEMA IF EXISTS public CASCADE'))
    connection.execute(text('CREATE SCHEMA public'))


def _apply_runtime_drift(connection):
    """Reproduce exactly what the retired auto-repair left in Neon."""
    # 1. Range checks and the progress check are ABSENT in the real database.
    for code in PROCESS_COLUMNS:
        connection.execute(text(
            f'ALTER TABLE componentes_ot '
            f'DROP CONSTRAINT IF EXISTS ck_componentes_ot_{code}_range'
        ))
    connection.execute(text(
        'ALTER TABLE avance_elemento_proceso '
        'DROP CONSTRAINT IF EXISTS ck_avance_elemento_cantidad'
    ))

    # 2. Nullability was relaxed outside Alembic.
    for code in PROCESS_COLUMNS:
        connection.execute(text(
            f'ALTER TABLE componentes_ot ALTER COLUMN {code}_real DROP NOT NULL'
        ))
        connection.execute(text(
            f'ALTER TABLE componentes_ot ALTER COLUMN {code}_real DROP DEFAULT'
        ))
    connection.execute(text(
        'ALTER TABLE avance_elemento_proceso '
        'ALTER COLUMN cantidad_completada DROP NOT NULL'
    ))
    connection.execute(text(
        'ALTER TABLE avance_elemento_proceso '
        'ALTER COLUMN cantidad_completada DROP DEFAULT'
    ))

    # 3. 0016 columns exist, but neither its index nor its check constraint.
    for column in ('fecha_inicio_real', 'fecha_termino_real'):
        connection.execute(text(
            f'ALTER TABLE componentes_ot ADD COLUMN IF NOT EXISTS {column} DATE'
        ))
        connection.execute(text(
            f'ALTER TABLE packing_lists ADD COLUMN IF NOT EXISTS {column} DATE'
        ))
    connection.execute(text(
        'ALTER TABLE packing_lists ADD COLUMN IF NOT EXISTS site VARCHAR(150)'
    ))
    connection.execute(text(
        'ALTER TABLE componentes_ot '
        'DROP CONSTRAINT IF EXISTS ck_componentes_ot_periodo_real'
    ))
    connection.execute(text('DROP INDEX IF EXISTS ix_componentes_ot_periodo_real'))
    connection.execute(text('DROP INDEX IF EXISTS ix_componentes_ot_categoria_estado'))

    # 4. movimientos_almacen (0017) exists, created from model metadata: it
    #    carries the model indexes but nothing else the migration would add.
    connection.execute(text("""
        CREATE TABLE IF NOT EXISTS movimientos_almacen (
            id SERIAL PRIMARY KEY,
            componente_id INTEGER REFERENCES componentes_ot(id) ON DELETE SET NULL,
            packing_list_id INTEGER REFERENCES packing_lists(id) ON DELETE SET NULL,
            ot_id INTEGER NOT NULL REFERENCES catalogo_ot(item) ON DELETE CASCADE,
            codigo VARCHAR(100) NOT NULL,
            descripcion TEXT,
            cantidad NUMERIC(14,3) NOT NULL,
            unidad VARCHAR(20) NOT NULL,
            estado_anterior VARCHAR(30) NOT NULL,
            estado_nuevo VARCHAR(30) NOT NULL,
            usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
            usuario_nombre VARCHAR(100),
            fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    """))
    connection.execute(text(
        'CREATE INDEX IF NOT EXISTS ix_movimientos_almacen_ot_fecha '
        'ON movimientos_almacen (ot_id, fecha_creacion)'
    ))
    connection.execute(text(
        'CREATE INDEX IF NOT EXISTS ix_movimientos_almacen_componente_fecha '
        'ON movimientos_almacen (componente_id, fecha_creacion)'
    ))

    # 5. asignaciones_personal_proceso (0018) exists AND, per the diagnostic,
    #    so does uq_asignacion_personal_avance.
    connection.execute(text("""
        CREATE TABLE IF NOT EXISTS asignaciones_personal_proceso (
            id SERIAL PRIMARY KEY,
            avance_id INTEGER NOT NULL
                REFERENCES avance_elemento_proceso(id) ON DELETE CASCADE,
            personal_id INTEGER NOT NULL
                REFERENCES personal_produccion(id) ON DELETE RESTRICT,
            asignado_por_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
            fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT uq_asignacion_personal_avance UNIQUE (avance_id, personal_id)
        )
    """))
    connection.execute(text(
        'CREATE INDEX IF NOT EXISTS ix_asignaciones_personal_avance '
        'ON asignaciones_personal_proceso (avance_id)'
    ))
    connection.execute(text(
        'CREATE INDEX IF NOT EXISTS ix_asignaciones_personal_personal_avance '
        'ON asignaciones_personal_proceso (personal_id, avance_id)'
    ))

    # 6. Neither reporting view was ever created.
    connection.execute(text('DROP VIEW IF EXISTS vw_ot_personal_produccion'))
    connection.execute(text('DROP VIEW IF EXISTS vw_ot_avances'))

    # 7. catalogo_ot must stay exactly as 0014 left it.
    connection.execute(text(
        'ALTER TABLE catalogo_ot '
        'DROP CONSTRAINT IF EXISTS ck_catalogo_ot_periodo_programado'
    ))
    connection.execute(text(
        'ALTER TABLE catalogo_ot ALTER COLUMN fecha_termino DROP NOT NULL'
    ))


OLD_RBAC = {
    'administrador_sistema': (
        'ot.view', 'ot.create', 'ot.edit', 'ot.archive', 'ot.close',
        'production.complete', 'users.manage', 'roles.manage',
        'permissions.manage', 'settings.manage', 'audit.view',
    ),
    'produccion_oficina': (
        'ot.view', 'ot.create', 'ot.edit', 'ot.archive', 'production.view',
        'production.summary.view', 'production.edit', 'production.process.edit',
        'production.personnel.assign', 'production.incident.create',
        'production.progress.view', 'messages.view', 'messages.write',
        'warehouse.view', 'documents.view', 'documents.upload',
        'documents.publish', 'photos.view', 'photos.upload', 'photos.publish',
        'reports.view', 'reports.generate', 'reports.export',
    ),
    'almacen': (
        'ot.view', 'production.summary.view', 'warehouse.view', 'messages.view',
        'messages.write', 'warehouse.movements.create', 'warehouse.kardex.view',
        'warehouse.adjust', 'reports.view', 'reports.export',
    ),
    'comercial': (
        'ot.view', 'production.summary.view', 'documents.view', 'photos.view',
        'messages.view', 'reports.view', 'reports.export',
    ),
    'gerencia': (
        'ot.view', 'production.summary.view', 'planning.view',
        'production.progress.view', 'messages.view', 'warehouse.view',
        'logistics.view', 'quality.view', 'documents.view', 'photos.view',
        'reports.view', 'reports.export',
    ),
    'administracion': (
        'ot.view', 'production.summary.view', 'planning.view', 'messages.view',
        'warehouse.view', 'logistics.view', 'documents.view', 'reports.view',
        'reports.export',
    ),
}


def _seed_old_rbac(connection):
    """The pre-reconciliation matrix the diagnostic actually reported."""
    keys = sorted({key for grants in OLD_RBAC.values() for key in grants})
    for key in keys:
        connection.execute(text(
            'INSERT INTO permisos_sistema (clave, nombre) VALUES (:k, :k) '
            'ON CONFLICT (clave) DO NOTHING'
        ), {'k': key})
    for role, grants in OLD_RBAC.items():
        connection.execute(text(
            'INSERT INTO roles_sistema (clave, nombre, activo) '
            'VALUES (:k, :k, true) ON CONFLICT (clave) DO NOTHING'
        ), {'k': role})
        for key in grants:
            connection.execute(text(
                'INSERT INTO rol_permisos (rol_id, permiso_id) '
                'SELECT r.id, p.id FROM roles_sistema r '
                'CROSS JOIN permisos_sistema p '
                'WHERE r.clave = :role AND p.clave = :key '
                'ON CONFLICT DO NOTHING'
            ), {'role': role, 'key': key})


def _seed_business_data(connection):
    """Representative operational data, synthetic but structurally real."""
    connection.execute(text("""
        INSERT INTO usuarios (username, password_hash, rol, activo, nombre)
        VALUES ('lab.admin', 'x', 'admin', true, 'Laboratorio Admin'),
               ('lab.office', 'x', 'editor', true, 'Laboratorio Oficina')
        ON CONFLICT (username) DO NOTHING
    """))
    connection.execute(text("""
        INSERT INTO catalogo_ot
            (ot, cliente, fecha_iniciado, fecha_termino, descripcion, estado,
             version, process_weights, active_processes, archivado,
             fecha_actualizacion)
        VALUES
            ('LAB-2026-001', 'Cliente laboratorio', DATE '2026-07-01',
             DATE '2026-09-01', 'OT sintética de laboratorio', 'En Proceso',
             1, '{}', '{}', false, CURRENT_TIMESTAMP),
            ('LAB-2026-002', 'Cliente laboratorio', DATE '2026-07-15',
             NULL, 'OT sin fecha de término programada', 'En Proceso',
             1, '{}', '{}', false, CURRENT_TIMESTAMP)
        ON CONFLICT (ot) DO NOTHING
    """))
    connection.execute(text("""
        INSERT INTO packing_lists
            (ot_id, nombre, orden, fecha_creacion, version, fecha_actualizacion, archivado)
        SELECT item, 'PL LAB ' || ot, 0, CURRENT_TIMESTAMP, 1, CURRENT_TIMESTAMP, false
        FROM catalogo_ot WHERE ot LIKE 'LAB-%'
    """))
    # An archived packing list without fecha_archivado is exactly the legacy
    # bookkeeping that 0021's archive check must reconcile rather than abort on.
    connection.execute(text("""
        INSERT INTO packing_lists
            (ot_id, nombre, orden, fecha_creacion, version, fecha_actualizacion,
             archivado, fecha_archivado)
        SELECT item, 'PL LAB ARCHIVADO', 1, CURRENT_TIMESTAMP, 1, CURRENT_TIMESTAMP,
               true, NULL
        FROM catalogo_ot WHERE ot = 'LAB-2026-001'
    """))
    connection.execute(text("""
        INSERT INTO componentes_ot
            (pl_id, marca, cantidad, descripcion, tipo, categoria, unidad,
             estado_suministro, operario, alerta, hab_real, arm_real,
             sol_real, lim_real, lib_real, gal_real, are_real, pin_real,
             des_real)
        SELECT pl.id, 'LAB-' || pl.id || '-' || g.n, 10,
               'Elemento sintético', 'fabricacion', 'FABRICACION', 'UND',
               'No requerido',
               -- One element carries a legacy operator name that matches real
               -- personnel, so 0025's conservative matching has a candidate.
               CASE WHEN g.n = 1 THEN 'Operario Laboratorio' ELSE '' END,
               false,
               CASE WHEN g.n = 1 THEN NULL ELSE 5 END,
               -- A -1 sentinel is exactly what reconciled 0015 must normalize.
               CASE WHEN g.n = 2 THEN -1 ELSE 0 END,
               0, 0, 0, 0, 0, 0, 0
        FROM packing_lists pl CROSS JOIN generate_series(1, 3) AS g(n)
    """))
    connection.execute(text("""
        INSERT INTO personal_produccion (nombre, nombre_clave, activo, fecha_creacion, fecha_actualizacion)
        VALUES ('Operario Laboratorio', 'operario laboratorio', true,
                CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        ON CONFLICT (nombre_clave) DO NOTHING
    """))
    connection.execute(text("""
        INSERT INTO avance_elemento_proceso
            (componente_id, proceso_id, orden, aplica, cantidad_completada, fecha_actualizacion)
        SELECT c.id, p.id, p.orden, true,
               CASE WHEN p.codigo = 'hab' THEN 5 ELSE NULL END,
               CURRENT_TIMESTAMP
        FROM componentes_ot c
        CROSS JOIN procesos_produccion p
        WHERE p.codigo IN ('hab', 'arm')
        ON CONFLICT DO NOTHING
    """))
    connection.execute(text("""
        INSERT INTO asignaciones_personal_proceso (avance_id, personal_id)
        SELECT a.id, per.id
        FROM avance_elemento_proceso a
        CROSS JOIN personal_produccion per
        WHERE per.nombre_clave = 'operario laboratorio'
        LIMIT 5
        ON CONFLICT DO NOTHING
    """))
    connection.execute(text("""
        INSERT INTO movimientos_almacen
            (ot_id, codigo, cantidad, unidad, estado_anterior, estado_nuevo, usuario_nombre)
        SELECT item, 'MOV-LAB', 1, 'UND', 'Pendiente', 'En almacén', 'Laboratorio'
        FROM catalogo_ot WHERE ot = 'LAB-2026-001'
    """))


def _snapshot(connection):
    def columns(table):
        return [
            (c['name'], str(c['type']), bool(c['nullable']))
            for c in inspect(connection).get_columns(table)
        ]

    counts = {}
    for table in (
        'catalogo_ot', 'usuarios', 'packing_lists', 'componentes_ot',
        'avance_elemento_proceso', 'asignaciones_personal_proceso',
        'personal_produccion', 'movimientos_almacen',
    ):
        counts[table] = connection.execute(
            text(f'SELECT count(*) FROM {table}')
        ).scalar()
    grants = {}
    for role, keys in connection.execute(text(
        'SELECT r.clave, string_agg(p.clave, \',\' ORDER BY p.clave) '
        'FROM roles_sistema r '
        'JOIN rol_permisos rp ON rp.rol_id = r.id '
        'JOIN permisos_sistema p ON p.id = rp.permiso_id '
        'GROUP BY r.clave'
    )).all():
        grants[role] = set(keys.split(','))
    return {
        'catalogo_ot': columns('catalogo_ot'),
        'usuarios': columns('usuarios'),
        'counts': counts,
        'grants': grants,
    }


#: The approved final matrix, asserted after 20260905_0027 rewrites RBAC.
FINAL_RBAC = {
    'administrador_sistema': {
        'ot.view', 'ot.create', 'ot.edit', 'ot.archive', 'users.manage',
        'roles.manage', 'permissions.manage', 'settings.manage', 'audit.view',
        'production.personnel.rate.manage',
    },
    'produccion_oficina': {
        'ot.view', 'ot.close', 'production.complete', 'production.view',
        'production.summary.view', 'production.edit', 'production.process.edit',
        'production.personnel.assign', 'production.labor.view',
        'production.labor.manage', 'production.incident.create',
        'production.progress.view', 'messages.view', 'messages.write',
        'documents.view', 'documents.upload', 'documents.publish',
        'photos.view', 'photos.upload', 'photos.publish',
    },
    'almacen': {
        'warehouse.view', 'warehouse.movements.create',
        'warehouse.kardex.view', 'warehouse.adjust',
    },
    'comercial': {
        'ot.view', 'documents.view', 'photos.view', 'messages.view',
        'reports.view', 'reports.generate', 'reports.export',
    },
    'gerencia': {
        'ot.view', 'production.summary.view', 'documents.view', 'photos.view',
        'production.labor.view', 'production.labor_cost.view',
    },
    'administracion': {
        'ot.view', 'production.summary.view', 'documents.view', 'photos.view',
    },
}


def _check_rbac(after):
    failures = []
    for role, expected in FINAL_RBAC.items():
        actual = after['grants'].get(role, set())
        if actual != expected:
            failures.append(
                f'RBAC {role}: sobra {sorted(actual - expected)} '
                f'falta {sorted(expected - actual)}'
            )
    # Confidential labor cost is Gerencia-only; the rate capability is not.
    for role, keys in after['grants'].items():
        if role != 'gerencia' and 'production.labor_cost.view' in keys:
            failures.append(f'RBAC {role} no debe ver costos de mano de obra.')
    if 'production.labor_cost.view' in after['grants'].get('administrador_sistema', set()):
        failures.append('RBAC: el Administrador no debe ver costos.')
    if 'production.personnel.rate.manage' not in after['grants'].get('administrador_sistema', set()):
        failures.append('RBAC: el Administrador debe configurar jornal/horas base.')
    generators = {
        role for role, keys in after['grants'].items()
        if 'reports.generate' in keys
    }
    if generators != {'comercial'}:
        failures.append(f'RBAC: solo Comercial genera reportes, no {sorted(generators)}.')
    return failures


def _report(title, rows):
    print(f'\n--- {title} ---')
    for row in rows:
        print(f'  {row}')


def main():
    url = _target_url()
    print(f'Laboratorio local: {url.rsplit("@", 1)[-1]}')

    engine = create_engine(url, isolation_level='AUTOCOMMIT')
    with engine.connect() as connection:
        _reset_schema(connection)
    print('Esquema reiniciado.')

    _alembic(url, '20260824_0014')
    print('Alembic en 20260824_0014 (estado real reportado por Neon).')

    with engine.connect() as connection:
        _apply_runtime_drift(connection)
        _seed_old_rbac(connection)
        _seed_business_data(connection)
    print('Deriva de auto-reparación, RBAC antiguo y datos representativos aplicados.')

    with engine.connect() as connection:
        before = _snapshot(connection)
        revision_before = connection.execute(
            text('SELECT version_num FROM alembic_version')
        ).scalar()

    _report('catalogo_ot ANTES', before['catalogo_ot'])
    _report('usuarios ANTES', before['usuarios'])
    _report('filas ANTES', sorted(before['counts'].items()))
    print(f'\nalembic_version ANTES = {revision_before}')

    print('\n=== flask db upgrade head (ruta normal, sin stamp) ===')
    print(_alembic(url, 'head').strip()[-2000:])

    with engine.connect() as connection:
        after = _snapshot(connection)
        revision_after = connection.execute(
            text('SELECT version_num FROM alembic_version')
        ).scalar()
        tables = sorted(inspect(connection).get_table_names())

    _report('catalogo_ot DESPUÉS', after['catalogo_ot'])
    _report('usuarios DESPUÉS', after['usuarios'])
    _report('filas DESPUÉS', sorted(after['counts'].items()))
    print(f'\nalembic_version DESPUÉS = {revision_after}')

    failures = []
    if [c[0] for c in after['catalogo_ot']] != list(FROZEN_CATALOGO_OT):
        failures.append('catalogo_ot cambió de estructura.')
    if before['catalogo_ot'] != after['catalogo_ot']:
        failures.append('catalogo_ot cambió tipos o nulabilidad.')
    if [c[0] for c in after['usuarios']] != list(FROZEN_USUARIOS):
        failures.append('usuarios cambió de estructura.')
    if before['usuarios'] != after['usuarios']:
        failures.append('usuarios cambió tipos o nulabilidad.')
    for table, count in before['counts'].items():
        if after['counts'][table] < count:
            failures.append(
                f'{table} perdió filas: {count} -> {after["counts"][table]}'
            )
    if revision_after != '20260905_0027':
        failures.append(f'head inesperado: {revision_after}')
    for expected in (
        'ot_ciclo_vida', 'ot_produccion_meta', 'puestos_produccion',
        'registros_tareo_produccion', 'personal_puestos_produccion',
        'system_installation', 'eventos_produccion', 'ruta_versiones',
    ):
        if expected not in tables:
            failures.append(f'falta la tabla {expected}')
    failures.extend(_check_rbac(after))

    _report('RBAC ANTES (matriz antigua)', sorted(
        (role, len(keys)) for role, keys in before['grants'].items()
    ))
    _report('RBAC DESPUÉS (matriz final)', sorted(
        (role, len(keys)) for role, keys in after['grants'].items()
    ))

    print('\n=== RESULTADO ===')
    if failures:
        for failure in failures:
            print(f'  FALLO: {failure}')
        raise SystemExit(1)
    print('  OK: 0014 -> 20260905_0027 por la ruta normal de Alembic.')
    print('  OK: catalogo_ot y usuarios estructuralmente congelados.')
    print('  OK: sin pérdida de filas en las tablas operativas.')
    print('  OK: RBAC convergió a la matriz final aprobada.')


if __name__ == '__main__':
    main()
