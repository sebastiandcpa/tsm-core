"""Provider-neutral database configuration, ready for Azure PostgreSQL.

The runtime target is whatever DATABASE_URL names.  Nothing here may encode a
Neon host, an Azure host or localhost, and no credential may ever appear in a
description used for logs or CLI output.
"""

import pytest

from utils.database_settings import (
    apply_ssl_defaults,
    describe,
    engine_options,
    sanitized_target,
)


AZURE = 'postgresql://tsm:s3cr3t@tsm-prod.postgres.database.azure.com:5432/tsmcore'
NEON = 'postgresql://neon:s3cr3t@ep-x-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require'
LOCAL = 'postgresql://dev:s3cr3t@localhost:5432/tsm_lab'
SQLITE = 'sqlite:////tmp/tsm.sqlite'


def test_managed_postgres_gets_tls_by_default():
    """Azure Flexible Server enforces TLS; an unset sslmode must not ship."""
    assert 'sslmode=require' in apply_ssl_defaults(AZURE)


def test_an_explicit_sslmode_is_never_overridden():
    assert apply_ssl_defaults(NEON) == NEON
    disabled = 'postgresql://u:p@host.example/db?sslmode=disable'
    assert apply_ssl_defaults(disabled) == disabled


def test_local_development_is_not_forced_onto_tls():
    assert apply_ssl_defaults(LOCAL) == LOCAL


def test_sqlite_is_untouched():
    assert apply_ssl_defaults(SQLITE) == SQLITE


def test_sslmode_is_configurable_without_code_changes():
    result = apply_ssl_defaults(AZURE, environ={'DB_SSLMODE': 'verify-full'})
    assert 'sslmode=verify-full' in result


@pytest.mark.parametrize('url', [AZURE, NEON, LOCAL])
def test_pool_is_sized_for_a_small_operational_team(url):
    options = engine_options(url)
    assert options['pool_pre_ping'] is True
    # Comfortably covers 4-8 concurrent users per worker.
    assert 5 <= options['pool_size'] + options['max_overflow'] <= 40
    assert options['pool_timeout'] >= 1
    # Managed servers drop idle connections; recycle well inside that window.
    assert 30 <= options['pool_recycle'] <= 1800
    assert options['connect_args']['application_name']
    assert options['connect_args']['connect_timeout'] >= 1


def test_pool_sizing_is_environment_tunable():
    options = engine_options(AZURE, environ={})
    assert options['pool_size'] >= 1
    import os
    os.environ['DB_POOL_SIZE'] = '9'
    try:
        assert engine_options(AZURE)['pool_size'] == 9
    finally:
        del os.environ['DB_POOL_SIZE']


def test_sqlite_does_not_receive_server_pool_options():
    options = engine_options(SQLITE)
    assert 'pool_size' not in options
    assert 'connect_args' not in options


@pytest.mark.parametrize('url', [AZURE, NEON, LOCAL, SQLITE])
def test_descriptions_never_leak_the_password(url):
    rendered = describe(apply_ssl_defaults(url))
    assert 's3cr3t' not in rendered
    target = sanitized_target(url)
    assert 's3cr3t' not in repr(target)
    assert 'password' not in target


def test_sanitized_target_reports_what_an_operator_needs():
    target = sanitized_target(apply_ssl_defaults(AZURE))
    assert target['host'] == 'tsm-prod.postgres.database.azure.com'
    assert target['database'] == 'tsmcore'
    assert target['user'] == 'tsm'
    assert target['sslmode'] == 'require'
    assert target['valid'] is True


def test_an_invalid_url_is_reported_not_raised():
    target = sanitized_target('not a url at all')
    assert target['valid'] is False
    assert describe('not a url at all') == '<url inválida>'


def test_no_provider_hostname_is_hardcoded():
    """The module must stay provider neutral."""
    import pathlib
    source = (
        pathlib.Path(__file__).resolve().parents[1]
        / 'utils' / 'database_settings.py'
    ).read_text(encoding='utf-8')
    for provider_marker in ('neon.tech', 'postgres.database.azure.com', 'amazonaws'):
        assert provider_marker not in source


def test_the_postgres_session_works_in_utc():
    """PostgreSQL interpreta un instante sin zona en la zona de la SESIÓN.

    Varias columnas son ``timestamptz`` y el código escribe UTC sin zona. Con
    el servidor en America/Bogota —lo que se midió en el laboratorio— cada uno
    de esos instantes se guardaba desplazado cinco horas: al releerla, una
    parada abierta quedaba en el futuro y reportaba cero horas para siempre.

    Fijarlo en la conexión no depende de cómo esté configurado el servidor
    gestionado, que es justo lo que no controlamos.
    """
    options = engine_options('postgresql://user:pass@host/db')

    assert '-c timezone=UTC' in options['connect_args']['options']


def test_sqlite_receives_no_timezone_option():
    """SQLite no tiene zona de sesión; pasarle la opción sería un error."""
    options = engine_options('sqlite:///local.db')

    assert 'connect_args' not in options
