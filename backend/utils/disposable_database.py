"""Qué base aceptan las pruebas y verificaciones que escriben en ella.

Cada prueba reconstruye su esquema con ``db.drop_all()`` / ``db.create_all()``,
y ``scripts/verify_migrated_schema.py`` crea un usuario de humo. Contra la base
equivocada eso borra o altera datos reales, y una variable llamada
``TEST_DATABASE_URL`` no garantiza nada por su nombre: basta copiar la de
``.env`` para apuntar a Neon o a Azure. Por eso el destino se valida antes de
importar la aplicación, y otra vez contra el motor ya creado antes de borrar.

Política:

- Sin ``TEST_DATABASE_URL``: SQLite temporal propio de la ejecución.
- SQLite explícito: sólo en memoria o dentro del directorio temporal del
  sistema. Un archivo en el repositorio puede ser una base local con datos.
- PostgreSQL: sólo en esta máquina (``localhost``, ``127.0.0.1``, ``::1`` o
  socket local), con ``test`` en el nombre de la base y distinto de toda base
  que la aplicación o Alembic tengan configurada (``DATABASE_URL`` y
  ``MIGRATIONS_DATABASE_URL`` del entorno y de ``.env``/``.env.local``). La
  base de migraciones tampoco sirve: ``create_all`` y Alembic no conviven.
- Cualquier otro motor se rechaza.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

LOOPBACK_HOSTS = {'', 'localhost', '127.0.0.1', '::1', '[::1]'}
PROTECTED_VARIABLES = ('DATABASE_URL', 'MIGRATIONS_DATABASE_URL')


class UnsafeTestDatabase(RuntimeError):
    """El destino de la suite no es desechable con certeza."""


def _parse(raw):
    value = (raw or '').strip().strip('"\'')
    if value.startswith('postgres://'):
        value = value.replace('postgres://', 'postgresql://', 1)
    try:
        return make_url(value)
    except ArgumentError:
        return None


def _identity(url):
    """(motor, host, puerto, base) comparable entre dos formas de escribirla."""
    if url.get_backend_name() == 'sqlite':
        database = url.database or ':memory:'
        if database != ':memory:':
            database = str(Path(database).resolve()).lower()
        return ('sqlite', database)
    host = (url.host or '').lower()
    if host in LOOPBACK_HOSTS:
        host = 'loopback'
    return (url.get_backend_name(), host, url.port or 5432, url.database or '')


def _read_dotenv(path):
    try:
        from dotenv import dotenv_values
    except ImportError:  # pragma: no cover - python-dotenv es dependencia directa
        return {}
    return dotenv_values(path) if path.exists() else {}


def protected_urls(environ, dotenv_files):
    """Las bases que la aplicación o Alembic usarían fuera de las pruebas."""
    sources = [environ, *(_read_dotenv(path) for path in dotenv_files)]
    urls = []
    for source in sources:
        for name in PROTECTED_VARIABLES:
            parsed = _parse(source.get(name))
            if parsed is not None and parsed.get_backend_name() != 'sqlite':
                urls.append(parsed)
    return urls


def _inside_tempdir(database):
    if not database or database == ':memory:':
        return True
    try:
        Path(database).resolve().relative_to(Path(tempfile.gettempdir()).resolve())
    except ValueError:
        return False
    return True


def validate_test_database_url(raw, *, protected=()):
    """Devuelve la URL normalizada o lanza :class:`UnsafeTestDatabase`."""
    url = _parse(raw)
    if url is None:
        raise UnsafeTestDatabase('TEST_DATABASE_URL no es una URL de base de datos válida.')

    backend = url.get_backend_name()
    if backend == 'sqlite':
        if not _inside_tempdir(url.database):
            raise UnsafeTestDatabase(
                'TEST_DATABASE_URL apunta a un archivo SQLite fuera del directorio '
                'temporal; podría ser una base local con datos. Quita la variable '
                'para usar el SQLite temporal de la suite.'
            )
        return url.render_as_string(hide_password=False)

    if backend != 'postgresql':
        raise UnsafeTestDatabase(f'Motor no admitido para pruebas: {backend}.')

    if (url.host or '').lower() not in LOOPBACK_HOSTS:
        raise UnsafeTestDatabase(
            'TEST_DATABASE_URL apunta a un servidor que no es esta máquina. La suite '
            'borra y recrea todas las tablas: sólo se admite PostgreSQL local.'
        )
    if 'test' not in (url.database or '').lower():
        raise UnsafeTestDatabase(
            'La base de pruebas debe llevar «test» en su nombre para distinguirla '
            'de una base con datos.'
        )
    identity = _identity(url)
    for other in protected:
        if _identity(other) == identity:
            raise UnsafeTestDatabase(
                'TEST_DATABASE_URL es la misma base que DATABASE_URL o '
                'MIGRATIONS_DATABASE_URL. Usa una base de pruebas propia.'
            )
    return url.render_as_string(hide_password=False)


def resolve_test_database(environ=None, dotenv_files=()):
    """URL que usará la suite y, si es el SQLite temporal propio, su archivo."""
    environ = os.environ if environ is None else environ
    raw = environ.get('TEST_DATABASE_URL')
    if not raw:
        path = Path(tempfile.gettempdir()) / f'tsm-core-tests-{os.getpid()}.sqlite'
        return f'sqlite:///{path.as_posix()}', path
    return validate_test_database_url(
        raw, protected=protected_urls(environ, dotenv_files),
    ), None


def assert_engine_is(engine_url, expected):
    """Segunda comprobación, sobre el motor ya creado, antes de borrar tablas."""
    actual = _parse(str(engine_url.render_as_string(hide_password=False)))
    wanted = _parse(expected)
    if actual is None or wanted is None or _identity(actual) != _identity(wanted):
        raise UnsafeTestDatabase(
            'El motor de la aplicación no apunta a la base de pruebas validada; '
            'no se borra nada.'
        )
