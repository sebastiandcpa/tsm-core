import os
from datetime import date
from pathlib import Path
from functools import lru_cache

import pytest
from werkzeug.security import generate_password_hash

from utils.disposable_database import UnsafeTestDatabase, assert_engine_is, resolve_test_database

_REPO_ROOT = Path(__file__).resolve().parents[2]
try:
    # Antes de importar la aplicación y de tocar DATABASE_URL: se compara contra
    # las bases que la aplicación y Alembic usarían fuera de las pruebas.
    TEST_DATABASE_URL, TEST_DATABASE_PATH = resolve_test_database(
        os.environ, (_REPO_ROOT / '.env', _REPO_ROOT / '.env.local'),
    )
except UnsafeTestDatabase as exc:
    raise pytest.UsageError(f'Base de pruebas rechazada: {exc}') from None
os.environ['DATABASE_URL'] = TEST_DATABASE_URL
os.environ['SECRET_KEY'] = 'test-only-secret-key'
os.environ['APP_ENV'] = 'test'
os.environ['CHECK_DATABASE_ON_STARTUP'] = 'False'
os.environ['RATELIMIT_STORAGE_URI'] = 'memory://'
# The suite builds its schema with db.create_all(), so it is the local
# provisioning case the opt-in guard exists for.  Production and staging leave
# AUTO_REPAIR_PRODUCTION_SCHEMA unset and let Alembic own the schema.
os.environ['AUTO_REPAIR_PRODUCTION_SCHEMA'] = 'True'

from app import app as flask_app
from db_config import db
from extensions import limiter
from models.catalogo_ot import CatalogoOT, PrioridadNivel
from models.produccion import ComponenteOT, PackingList
from models.usuario import Usuario
from utils.production_schema import reset_production_schema_state
from utils.schema_capabilities import reset_schema_capabilities


def _alembic_head():
    """Revisión cabeza leída de ``migrations/versions``.

    Escrita a mano se quedaría atrás en la primera migración nueva y el
    fixture ``migrated_schema`` empezaría a sellar una revisión antigua sin
    que nadie lo notara.
    """
    import re

    versions = Path(__file__).resolve().parent.parent / 'migrations' / 'versions'
    revisions = {}
    for path in versions.glob('*.py'):
        source = path.read_text(encoding='utf-8')
        current = re.search(r"^revision\s*=\s*['\"]([^'\"]+)", source, re.M)
        previous = re.search(r"^down_revision\s*=\s*['\"]([^'\"]+)", source, re.M)
        if current:
            revisions[current.group(1)] = previous.group(1) if previous else None
    parents = {value for value in revisions.values() if value}
    heads = sorted(key for key in revisions if key not in parents)
    return heads[-1] if heads else None


ALEMBIC_HEAD = _alembic_head()

#: Catálogo que siembra la migración 20260912_0040. ``create_all`` crea la
#: tabla vacía; SQLite no valida la clave foránea de ``ot_planificacion`` pero
#: PostgreSQL sí, y crear una OT fallaba sólo allí.
PRIORIDAD_NIVELES = (
    (10, 'Crítica', 'critical'),
    (20, 'Alta', 'high'),
    (30, 'Media', 'medium'),
    (40, 'Normal', 'normal'),
)


@pytest.fixture()
def app():
    flask_app.config.update(
        TESTING=True,
        WTF_CSRF_ENABLED=False,
        SESSION_COOKIE_SECURE=False,
    )
    limiter.reset()

    with flask_app.app_context():
        assert_engine_is(db.engine.url, TEST_DATABASE_URL)
        reset_production_schema_state()
        reset_schema_capabilities()
        db.drop_all()
        db.create_all()

        users = [
            Usuario(
                username=role,
                nombre=role.title(),
                rol=role,
                activo=True,
                password_hash=_fixture_password_hash(role),
            )
            for role in ('viewer', 'editor', 'admin')
        ]
        db.session.add_all(users)
        db.session.add_all([
            PrioridadNivel(nivel=nivel, etiqueta=etiqueta, tono=tono)
            for nivel, etiqueta, tono in PRIORIDAD_NIVELES
        ])

        work_order = CatalogoOT(
            ot='2026-TEST',
            cliente='Cliente de prueba',
            fecha_iniciado=date(2026, 7, 30),
            fecha_termino=date(2026, 9, 30),
            descripcion='OT para pruebas de seguridad',
            estado='En Proceso',
        )
        db.session.add(work_order)
        db.session.flush()

        packing_list = PackingList(
            ot_id=work_order.item,
            nombre='PL DE PRUEBA',
            orden=0,
        )
        db.session.add(packing_list)
        db.session.flush()

        component = ComponenteOT(
            pl_id=packing_list.id,
            marca='TEST-001',
            cantidad=10,
            descripcion='Componente de prueba',
            longitud='1000',
            tipo='fabricacion',
            estado_suministro='No requerido',
        )
        db.session.add(component)
        db.session.commit()

    yield flask_app

    with flask_app.app_context():
        db.session.remove()
        db.drop_all()
        reset_production_schema_state()
        reset_schema_capabilities()
    limiter.reset()


@lru_cache(maxsize=3)
def _fixture_password_hash(role):
    """Distinct real hashes per synthetic role, reused only across clean tests.

    Password verification and every actual password change still use Werkzeug
    normally. Rebuilding the same three salted fixture hashes 1,600 times was
    consuming minutes without exercising an additional business case.
    """
    return generate_password_hash('valid-password')


@pytest.fixture()
def client(app):
    return app.test_client()


@pytest.fixture()
def ids(app):
    with app.app_context():
        return {
            'ot': CatalogoOT.query.filter_by(ot='2026-TEST').one().item,
            'packing_list': PackingList.query.filter_by(nombre='PL DE PRUEBA').one().id,
            'component': ComponenteOT.query.filter_by(marca='TEST-001').one().id,
            'users': {
                role: Usuario.query.filter_by(username=role).one().id
                for role in ('viewer', 'editor', 'admin')
            },
        }


@pytest.fixture()
def migrated_schema(app):
    """Hace que el esquema de pruebas se declare migrado hasta la cabeza.

    La suite construye su esquema con ``create_all()``, así que no existe
    ``alembic_version`` y ``get_schema_capabilities()`` informa todas las
    capacidades en falso.  Las tablas están —``create_all()`` las crea todas—
    pero el código toma su rama degradada y nunca llega a usarlas.  Una prueba
    escrita sin esto no ejerce el camino que corre una base real.

    Se sella la revisión de verdad en lugar de parchear la función, para que la
    capacidad se lea por el mismo camino que en producción, y se retira al
    terminar: el archivo SQLite sobrevive entre pruebas y ``drop_all()`` no
    conoce ``alembic_version``, así que dejarla sellada contaminaría al resto
    de la suite.
    """
    from sqlalchemy import text

    with app.app_context():
        db.session.execute(text(
            'CREATE TABLE IF NOT EXISTS alembic_version '
            '(version_num VARCHAR(32) NOT NULL)'
        ))
        db.session.execute(text('DELETE FROM alembic_version'))
        db.session.execute(text(
            'INSERT INTO alembic_version (version_num) VALUES (:revision)'
        ), {'revision': ALEMBIC_HEAD})
        db.session.commit()
        reset_schema_capabilities()
    yield ALEMBIC_HEAD
    with app.app_context():
        db.session.execute(text('DROP TABLE IF EXISTS alembic_version'))
        db.session.commit()
        reset_schema_capabilities()


@pytest.fixture()
def login(client, ids):
    def login_as(role):
        with client.session_transaction() as session:
            session['_user_id'] = str(ids['users'][role])
            session['_fresh'] = True
        return client

    return login_as


def pytest_sessionfinish(session, exitstatus):
    if TEST_DATABASE_PATH and TEST_DATABASE_PATH.exists():
        with flask_app.app_context():
            db.session.remove()
            db.engine.dispose()
        try:
            TEST_DATABASE_PATH.unlink()
        except PermissionError:
            # Windows puede retener brevemente un descriptor de SQLite al
            # terminar; no debe convertir una suite correcta en fallo.
            pass
