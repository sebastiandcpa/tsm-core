"""Exercise current read endpoints against the isolated restored V4 schema."""

import os
from datetime import date
from pathlib import Path
import sys

from sqlalchemy import text
from sqlalchemy.engine import make_url


ALLOWED_DATABASE = 'tsm_core_v5_restore_test'


def main():
    raw = os.environ.get('V4_COMPAT_DATABASE_URL', '').strip()
    if not raw:
        print('V4_COMPAT_DATABASE_URL_MISSING')
        return 2
    target = make_url(raw)
    if (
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

    repo = Path(__file__).resolve().parents[1]
    if str(repo) not in sys.path:
        sys.path.insert(0, str(repo))

    from app import app
    from db_config import db
    from models.catalogo_ot import CatalogoOT
    from models.produccion import (
        ComponenteOT, ImportacionPackingList, PackingList,
    )
    from models.usuario import Usuario

    app.config.update(TESTING=True, SESSION_COOKIE_SECURE=False)
    with app.app_context():
        revision = db.session.execute(
            text('SELECT version_num FROM alembic_version')
        ).scalar_one()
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

    checks = {}
    with app.test_client() as client:
        with client.session_transaction() as session:
            session['_user_id'] = str(user_id)
            session['_fresh'] = True
        for path in (
            '/api/mes/dashboard/resumen',
            '/api/mes/dashboard/operacion',
            '/catalogo-ot',
        ):
            response = client.get(path)
            body = response.get_data(as_text=True)
            checks[path] = (
                response.status_code == 200
                and 'UndefinedColumn' not in body
                and ('2099-0001' in body if path == '/catalogo-ot' else True)
            )
            print(f'ENDPOINT={path} STATUS={response.status_code}')

    print(f'APP_DB_HOST={target.host}')
    print(f'APP_DB_NAME={target.database}')
    print(f'APP_DB_ALEMBIC_REVISION={revision}')
    passed = all(checks.values())
    print(f'V4_APPLICATION_COMPATIBILITY={"PASS" if passed else "FAIL"}')
    return 0 if passed else 1


if __name__ == '__main__':
    raise SystemExit(main())
