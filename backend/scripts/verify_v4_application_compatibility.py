"""Verify a restored V4 copy, its upgrade and the current JSON endpoints.

V4 predates the minimum supported runtime schema. Upgrading requires the
explicit --upgrade-restored-v4 option and an isolated local test target.
"""

import argparse
import os
from datetime import date
from pathlib import Path
import subprocess
import sys

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError


ALLOWED_DATABASE = 'tsm_core_v5_restore_test'
BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from utils.disposable_database import (  # noqa: E402
    UnsafeTestDatabase, assert_engine_is, protected_urls, validate_test_database_url,
)

# Preserve existing identities, quantities, relationships and historical facts.
# Migration-owned backfills (new lifecycle fields, nullable legacy sentinel
# values and archive bookkeeping) are intentionally not compared as facts.
PRESERVED_FIELDS = {
    'catalogo_ot': ('item', 'ot', 'cliente', 'fecha_iniciado', 'fecha_termino',
                    'descripcion', 'estado', 'version', 'process_weights',
                    'active_processes', 'archivado', 'fecha_archivado',
                    'archivado_por_id', 'fecha_actualizacion'),
    'usuarios': ('id', 'username', 'password_hash', 'rol', 'activo', 'nombre'),
    'packing_lists': ('id', 'ot_id', 'nombre', 'orden', 'version', 'archivado', 'site'),
    'componentes_ot': ('id', 'pl_id', 'marca', 'cantidad', 'descripcion', 'tipo',
                       'categoria', 'unidad', 'ruta_id', 'importacion_id', 'des_real'),
    'avance_elemento_proceso': ('id', 'componente_id', 'proceso_id', 'orden',
                               'aplica', 'cantidad_completada', 'fecha_inicio',
                               'fecha_fin', 'actualizado_por_id'),
    'personal_produccion': ('id', 'nombre', 'nombre_clave', 'activo'),
    'asignaciones_personal_proceso': ('id', 'avance_id', 'personal_id', 'asignado_por_id'),
    'importaciones_packing_list': ('id', 'pl_id', 'archivo', 'cantidad_items', 'advertencias'),
}


def _snapshot(engine):
    with engine.connect() as connection:
        return {
            table: {
                row[0]: tuple(row)
                for row in connection.execute(text(
                    f'SELECT {", ".join(columns)} FROM {table} ORDER BY {columns[0]}'
                ))
            }
            for table, columns in PRESERVED_FIELDS.items()
        }


def _preserved(before, after):
    # V5 may add normalized progress rows. Every original row must survive
    # with all compared facts intact; never print personal or business values.
    for table, rows in before.items():
        if any(after[table].get(key) != values for key, values in rows.items()):
            print(f'V4_DATA_PRESERVATION=FAIL TABLE={table}')
            return False
    print(f'V4_DATA_PRESERVATION=PASS TABLES={len(before)} '
          f'ROWS={sum(len(rows) for rows in before.values())}')
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--upgrade-restored-v4', action='store_true')
    args = parser.parse_args()
    raw = os.environ.get('V4_COMPAT_DATABASE_URL', '').strip()
    if not raw:
        print('V4_COMPAT_DATABASE_URL_MISSING')
        return 2
    try:
        raw = validate_test_database_url(raw, protected=protected_urls(
            os.environ, (ROOT / '.env', ROOT / '.env.local'),
        ))
        target = make_url(raw)
    except (UnsafeTestDatabase, ArgumentError):
        print('UNSAFE_V4_COMPAT_TARGET')
        return 2
    if (
        target.get_backend_name() != 'postgresql'
        or
        target.host not in {'localhost', '127.0.0.1'}
        or target.database != ALLOWED_DATABASE
    ):
        print('UNSAFE_V4_COMPAT_TARGET')
        return 2

    os.environ['DATABASE_URL'] = raw
    os.environ.pop('MIGRATIONS_DATABASE_URL', None)
    os.environ['APP_ENV'] = 'test'
    os.environ['CHECK_DATABASE_ON_STARTUP'] = 'False'
    os.environ['AUTO_REPAIR_PRODUCTION_SCHEMA'] = 'False'
    os.environ['SECRET_KEY'] = 'v4-compatibility-test-only'
    os.environ['RATELIMIT_STORAGE_URI'] = 'memory://'

    from app import app
    from db_config import db
    from models.catalogo_ot import CatalogoOT
    from models.produccion import (
        ComponenteOT, ImportacionPackingList, PackingList,
    )
    from models.usuario import Usuario
    from utils.schema_capabilities import migration_graph, reset_schema_capabilities

    app.config.update(TESTING=True, SESSION_COOKIE_SECURE=False)
    with app.app_context():
        assert_engine_is(db.engine.url, raw)
        revision = db.session.execute(
            text('SELECT version_num FROM alembic_version')
        ).scalar_one()
        if args.upgrade_restored_v4 and revision not in {'20260824_0014', '20260828_0019'}:
            print('V4_RESTORE_REVISION_REQUIRED')
            return 1
        heads, _known = migration_graph()
        if not args.upgrade_restored_v4 and revision not in heads:
            print('V4_UPGRADE_REQUIRED')
            return 1
        before = _snapshot(db.engine)
        user = Usuario.query.filter_by(activo=True).order_by(Usuario.id).first()
        if user is None:
            print('V4_COMPAT_USER_MISSING')
            return 1
        user_id = user.id

        transaction = db.session.begin_nested()
        try:
            work_order = CatalogoOT(
                ot='2099-V4-COMPAT-PROBE',
                cliente='CLIENTE SINTÉTICO',
                fecha_iniciado=date(2099, 1, 1),
                fecha_termino=date(2099, 2, 1),
                estado='No Empezado',
            )
            db.session.add(work_order)
            db.session.flush()
            packing_list = PackingList(
                ot_id=work_order.item, nombre='V4 COMPAT PROBE', orden=0
            )
            db.session.add(packing_list)
            db.session.flush()
            import_record = ImportacionPackingList(
                pl_id=packing_list.id,
                archivo='compat-probe.xlsx',
                cantidad_items=1,
                advertencias=[],
            )
            db.session.add(import_record)
            db.session.flush()
            db.session.add(ComponenteOT(
                pl_id=packing_list.id,
                marca='COMPAT-PROBE',
                cantidad=1,
                descripcion='Componente sintético',
                categoria='FABRICACION',
                unidad='UND',
                tipo='fabricacion',
                estado_suministro='Pendiente',
                operario='',
                des_real=0,
                alerta=False,
                importacion_id=import_record.id,
            ))
            db.session.flush()
            print('V4_LEGACY_WRITE_PATH=PASS')
        finally:
            transaction.rollback()
            db.session.rollback()

        if args.upgrade_restored_v4:
            with app.test_client() as client:
                ready = client.get('/health/ready')
                if ready.status_code != 503 or ready.get_json().get('schema') != 'incompatible':
                    print('V4_RUNTIME_BOUNDARY=FAIL')
                    return 1
            print('V4_RUNTIME_BOUNDARY=PASS')
            db.session.remove()
            db.engine.dispose()
            environment = os.environ.copy()
            environment['MIGRATIONS_DATABASE_URL'] = raw
            environment['FLASK_APP'] = 'app.py'
            result = subprocess.run(
                [sys.executable, '-m', 'flask', 'db', 'upgrade'],
                cwd=BACKEND, env=environment, capture_output=True, text=True,
                timeout=240,
            )
            if result.returncode:
                print('V4_UPGRADE=FAIL')
                print((result.stdout + result.stderr)[-4000:])
                return 1
            reset_schema_capabilities()
            revision = db.session.execute(
                text('SELECT version_num FROM alembic_version')
            ).scalar_one()
            heads, _known = migration_graph()
            if revision not in heads:
                print('V4_UPGRADE_HEAD=FAIL')
                return 1
            print(f'V4_UPGRADE=PASS REVISION={revision}')
            if not _preserved(before, _snapshot(db.engine)):
                return 1

        expected_orders = {
            row.item for row in CatalogoOT.query.filter_by(archivado=False).all()
        }

    checks = {}
    with app.test_client() as client:
        ready = client.get('/health/ready')
        checks['/health/ready'] = (
            ready.status_code == 200 and ready.get_json().get('schema') == 'current'
        )
        with client.session_transaction() as session:
            session['_user_id'] = str(user_id)
            session['_fresh'] = True
        for path in (
            '/api/mes/dashboard/resumen',
            '/api/mes/dashboard/operacion',
            '/api/v1/orders?page_size=100',
        ):
            response = client.get(path)
            body = response.get_json(silent=True)
            checks[path] = (
                response.status_code == 200
                and isinstance(body, dict)
            )
            if checks[path] and path.startswith('/api/v1/orders'):
                visible_orders = {row['id'] for row in body['data']}
                for page in range(2, body['meta']['total_pages'] + 1):
                    next_page = client.get(f'/api/v1/orders?page_size=100&page={page}')
                    if next_page.status_code != 200:
                        checks[path] = False
                        break
                    visible_orders.update(row['id'] for row in next_page.get_json()['data'])
                checks[path] = checks[path] and expected_orders.issubset(visible_orders)
            elif checks[path]:
                checks[path] = body.get('success') is True
            print(f'ENDPOINT={path} STATUS={response.status_code}')

        if args.upgrade_restored_v4:
            with app.app_context():
                checks['preserved_after_reads'] = _preserved(before, _snapshot(db.engine))

    print(f'APP_DB_HOST={target.host}')
    print(f'APP_DB_NAME={target.database}')
    print(f'APP_DB_ALEMBIC_REVISION={revision}')
    passed = all(checks.values())
    print(f'V4_APPLICATION_COMPATIBILITY={"PASS" if passed else "FAIL"}')
    return 0 if passed else 1


if __name__ == '__main__':
    raise SystemExit(main())
