"""Provider-neutral database URL and engine configuration.

The runtime target is whatever ``DATABASE_URL`` points at - Neon today, Azure
Database for PostgreSQL Flexible Server tomorrow, SQLite in the test suite.
Nothing here is provider specific: no Neon host, no Azure host, no localhost.

Azure Flexible Server enforces TLS and closes idle connections, so a PostgreSQL
URL without an explicit ``sslmode`` gets ``require`` and the pool is recycled
well inside the server's idle window.  A local development host is exempt so
that a plain local PostgreSQL keeps working without certificates.
"""

import os

from sqlalchemy.engine import make_url


#: Hosts where TLS is not assumed, so local development keeps working.
LOCAL_HOSTS = frozenset({'localhost', '127.0.0.1', '::1', ''})

#: Default TLS mode applied to a managed PostgreSQL URL that does not set one.
DEFAULT_SSLMODE = 'require'


def _int_env(name, default, *, minimum=0, environ=None):
    environ = os.environ if environ is None else environ
    try:
        value = int(environ.get(name, default))
    except (TypeError, ValueError):
        value = int(default)
    return max(minimum, value)


def _is_postgres(url):
    return url.drivername.startswith('postgres')


def apply_ssl_defaults(database_url, *, environ=None):
    """Return the URL with an explicit ``sslmode`` for managed PostgreSQL.

    An operator who already pinned ``sslmode`` (including ``disable``) keeps
    their choice; only an unset value is filled in.
    """
    environ = os.environ if environ is None else environ
    url = make_url(database_url)
    if not _is_postgres(url):
        return database_url
    if 'sslmode' in url.query:
        return database_url
    host = (url.host or '').lower()
    if host in LOCAL_HOSTS:
        return database_url
    sslmode = (environ.get('DB_SSLMODE') or DEFAULT_SSLMODE).strip()
    if not sslmode:
        return database_url
    return url.update_query_dict({'sslmode': sslmode}).render_as_string(
        hide_password=False
    )


def engine_options(database_url, *, environ=None):
    """Conservative SQLAlchemy pool options per web process.

    Deployment capacity depends on workers, replica limits and the database
    budget: a handful of pooled connections per worker, pre-ping so a connection dropped by the managed
    server is replaced transparently, and recycling below the usual idle
    timeout.
    """
    environ = os.environ if environ is None else environ
    url = make_url(database_url)
    options = {
        'pool_pre_ping': True,
        'hide_parameters': True,
        'pool_recycle': _int_env('DB_POOL_RECYCLE', 300, minimum=30, environ=environ),
    }
    if url.drivername.startswith('sqlite'):
        # SQLite uses its own pooling; sizing options do not apply.
        return options
    options.update({
        'pool_size': _int_env('DB_POOL_SIZE', 5, minimum=1, environ=environ),
        'max_overflow': _int_env('DB_MAX_OVERFLOW', 5, minimum=0, environ=environ),
        'pool_timeout': _int_env('DB_POOL_TIMEOUT', 30, minimum=1, environ=environ),
    })
    if _is_postgres(url):
        options['connect_args'] = {
            'connect_timeout': _int_env('DB_CONNECT_TIMEOUT', 10, minimum=1, environ=environ),
            # Shows up in pg_stat_activity, which makes a noisy connection
            # traceable on a managed server.
            'application_name': (
                environ.get('DB_APPLICATION_NAME') or 'tsm-core'
            ),
            # La sesión trabaja en UTC, como el resto del proyecto.
            #
            # Varias columnas son ``timestamptz`` y el código escribe instantes
            # UTC sin zona (``utc_now()``). PostgreSQL interpreta un valor sin
            # zona en la zona de la SESIÓN, no en UTC: con el servidor en
            # America/Bogota —lo que se midió— cada uno de esos instantes se
            # guardaba desplazado cinco horas, y al releerlo una parada abierta
            # quedaba en el futuro y reportaba cero horas para siempre.
            #
            # Fijarlo en la conexión corrige de una vez todas esas columnas sin
            # tocar el esquema ni los modelos, y no depende de cómo esté
            # configurado el servidor gestionado. El día de planta se sigue
            # derivando explícitamente en ``utils.plant_time``.
            'options': ' '.join([
                '-c timezone=UTC',
                f"-c statement_timeout={_int_env('DB_STATEMENT_TIMEOUT_MS', 30000, environ=environ)}",
                f"-c lock_timeout={_int_env('DB_LOCK_TIMEOUT_MS', 10000, environ=environ)}",
                f"-c idle_in_transaction_session_timeout={_int_env('DB_IDLE_TRANSACTION_TIMEOUT_MS', 60000, environ=environ)}",
            ]),
        }
    return options


def sanitized_target(database_url):
    """Describe a database target without ever exposing the password."""
    try:
        url = make_url(database_url)
    except Exception:
        return {'host': None, 'database': None, 'user': None, 'driver': None,
                'sslmode': None, 'valid': False}
    return {
        'host': url.host,
        'port': url.port,
        'database': url.database,
        'user': url.username,
        'driver': url.drivername,
        'sslmode': url.query.get('sslmode'),
        'valid': True,
    }


def describe(database_url):
    """One-line, credential-free description for logs and CLI output."""
    target = sanitized_target(database_url)
    if not target['valid']:
        return '<url inválida>'
    if not target['host']:
        # File-backed engines (SQLite) have no host to report.
        return f"{target['driver']}:///{target['database']}"
    port = f":{target['port']}" if target['port'] else ''
    ssl = f" sslmode={target['sslmode']}" if target['sslmode'] else ''
    return f"{target['driver']}://{target['host']}{port}/{target['database']}{ssl}"
