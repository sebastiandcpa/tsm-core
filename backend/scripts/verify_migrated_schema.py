"""Comprueba la aplicación sobre el esquema que produce Alembic.

La suite de pruebas construye sus tablas con ``db.create_all()``: prueba los
modelos, no las migraciones. Un modelo con una columna nueva y sin migración
pasa toda la suite y falla en producción al primer ``SELECT``. Este comando
corre contra una base PostgreSQL desechable ya migrada con ``flask db upgrade``
y comprueba:

1. la revisión de la base es la cabeza del código;
2. cada tabla y columna que mapea el ORM existe en la base migrada;
3. ``/health/ready`` la declara lista y en la cabeza;
4. si se sembró ``seed_upgrade_fixture.py`` en la revisión de producción antes
   de migrar, sus filas y relaciones siguen intactas;
5. cada lectura GET de ``/api`` sin parámetros responde sin error 500 a un
   administrador.

Escribe un usuario de humo, así que sólo acepta PostgreSQL local con «test» en
el nombre (``utils/disposable_database.py``).

Uso (desde backend/):

    SCHEMA_SMOKE_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/tsm_migrated_test \\
        python scripts/verify_migrated_schema.py

Exit codes: 0 compatible, 1 incompatibilidades, 2 destino inseguro o ausente.
"""

from __future__ import annotations

import logging
import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND.parent
for entry in (BACKEND, BACKEND / 'scripts'):
    if str(entry) not in sys.path:
        sys.path.insert(0, str(entry))

from utils.disposable_database import (  # noqa: E402
    UnsafeTestDatabase, assert_engine_is, protected_urls, validate_test_database_url,
)

SMOKE_USERNAME = 'schema.smoke'
SMOKE_ROLES = ('administrador_sistema',)

#: Lecturas GET que dependen de un servicio externo sin configurar en CI. Se
#: listan con el motivo; todo lo demás debe responder sin 500.
EXTERNAL_READS = {}


def _target():
    raw = os.environ.get('SCHEMA_SMOKE_DATABASE_URL', '').strip()
    if not raw:
        raise UnsafeTestDatabase('Falta SCHEMA_SMOKE_DATABASE_URL.')
    url = validate_test_database_url(
        raw, protected=protected_urls({}, (REPO_ROOT / '.env', REPO_ROOT / '.env.local')),
    )
    if not url.startswith('postgresql'):
        raise UnsafeTestDatabase('La verificación del esquema migrado necesita PostgreSQL.')
    return url


def _configure_environment(url):
    os.environ.update({
        'DATABASE_URL': url,
        'APP_ENV': 'test',
        'CHECK_DATABASE_ON_STARTUP': 'False',
        # La verificación mira el esquema de Alembic tal cual; reparar sería
        # esconder justamente lo que se busca.
        'AUTO_REPAIR_PRODUCTION_SCHEMA': 'False',
        'SECRET_KEY': os.environ.get('SECRET_KEY') or 'schema-smoke-only-secret-key-with-32-chars',
        'RATELIMIT_STORAGE_URI': 'memory://',
    })
    os.environ.pop('MIGRATIONS_DATABASE_URL', None)


def _missing_columns(db, inspect):
    problems = []
    inspector = inspect(db.engine)
    for table in db.metadata.sorted_tables:
        if not inspector.has_table(table.name):
            problems.append(f'falta la tabla {table.name}')
            continue
        existing = {column['name'] for column in inspector.get_columns(table.name)}
        for column in table.columns:
            if column.name not in existing:
                problems.append(f'falta la columna {table.name}.{column.name}')
    return problems


def _smoke_user(db):
    from werkzeug.security import generate_password_hash

    from models.usuario import RolSistema, Usuario

    user = Usuario.query.filter_by(username=SMOKE_USERNAME).one_or_none()
    if user is not None:
        return user.id
    roles = RolSistema.query.filter(RolSistema.clave.in_(SMOKE_ROLES)).all()
    if len(roles) != len(SMOKE_ROLES):
        raise RuntimeError('Las migraciones no sembraron el rol administrador_sistema.')
    user = Usuario(
        username=SMOKE_USERNAME,
        nombre='Verificación de esquema',
        rol='admin',
        activo=True,
        # Nadie conoce esta contraseña: la prueba entra con la sesión.
        password_hash=generate_password_hash(os.urandom(24).hex()),
        roles=roles,
    )
    db.session.add(user)
    db.session.commit()
    return user.id


def _get_routes(app):
    for rule in sorted(app.url_map.iter_rules(), key=lambda item: item.rule):
        if 'GET' in rule.methods and not rule.arguments and rule.rule.startswith('/api/'):
            yield rule.rule


def main():
    try:
        url = _target()
    except UnsafeTestDatabase as exc:
        print(f'DESTINO_RECHAZADO: {exc}')
        return 2
    _configure_environment(url)

    from sqlalchemy import inspect, text

    from app import app
    from db_config import db
    from seed_upgrade_fixture import check_fixture
    from utils.schema_capabilities import migration_graph, reset_schema_capabilities

    app.config.update(TESTING=True, SESSION_COOKIE_SECURE=False, WTF_CSRF_ENABLED=False)
    # Una línea por petición taparía el resultado; los errores siguen saliendo.
    app.logger.setLevel(logging.WARNING)
    failures = []
    with app.app_context():
        assert_engine_is(db.engine.url, url)
        reset_schema_capabilities()
        heads, _known = migration_graph()
        revision = db.session.execute(text('SELECT version_num FROM alembic_version')).scalar()
        if revision not in heads:
            failures.append(f'revisión {revision}, se esperaba la cabeza {sorted(heads)}')
        failures.extend(_missing_columns(db, inspect))
        seeded = db.session.execute(text(
            "SELECT count(*) FROM catalogo_ot WHERE ot = 'UPGFIX-0001'"
        )).scalar_one()
        if seeded:
            with db.engine.connect() as connection:
                failures.extend(f'datos sembrados: {item}' for item in check_fixture(connection))
        user_id = _smoke_user(db)

    client = app.test_client()
    ready = client.get('/health/ready')
    body = ready.get_json(silent=True) or {}
    if ready.status_code != 200 or body.get('schema') != 'current':
        failures.append(f'/health/ready respondió {ready.status_code} {body}')

    with client.session_transaction() as session:
        session['_user_id'] = str(user_id)
        session['_fresh'] = True
    checked = 0
    for path in _get_routes(app):
        if path in EXTERNAL_READS:
            continue
        response = client.get(path)
        checked += 1
        if response.status_code >= 500:
            failures.append(f'GET {path} respondió {response.status_code}')

    with app.app_context():
        db.session.remove()
        db.engine.dispose()

    if failures:
        print(f'ESQUEMA_INCOMPATIBLE revision={revision} lecturas={checked}')
        for failure in failures:
            print(f'  - {failure}')
        return 1
    print(
        f'ESQUEMA_OK revision={revision} tablas={len(db.metadata.sorted_tables)} '
        f'lecturas={checked} datos_sembrados={"si" if seeded else "no"}'
    )
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
