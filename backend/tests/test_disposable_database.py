"""La suite se niega a borrar una base que no sea desechable con certeza."""

import tempfile
from pathlib import Path

import pytest
from sqlalchemy.engine import make_url

from utils.disposable_database import (
    UnsafeTestDatabase,
    assert_engine_is,
    resolve_test_database,
    validate_test_database_url,
)

NEON = 'postgresql://owner:secret@ep-ejemplo-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require'
LAB = 'postgresql://migrator:secret@localhost:5432/tsm_core_v5_migration_test'


def test_sin_variable_usa_sqlite_temporal_propio():
    url, path = resolve_test_database({}, ())
    assert url.startswith('sqlite:///')
    assert path is not None
    assert Path(tempfile.gettempdir()).resolve() in path.resolve().parents


@pytest.mark.parametrize('raw', [
    NEON,
    'postgresql://user:pw@tsm-core.postgres.database.azure.com:5432/tsm_test',
    'postgresql://user:pw@192.168.1.20:5432/tsm_test',
])
def test_rechaza_servidores_que_no_son_esta_maquina(raw):
    with pytest.raises(UnsafeTestDatabase, match='no es esta máquina'):
        validate_test_database_url(raw)


def test_rechaza_una_base_local_sin_test_en_el_nombre():
    with pytest.raises(UnsafeTestDatabase, match='«test»'):
        validate_test_database_url('postgresql://u:p@localhost/tsm_core')


@pytest.mark.parametrize('protected', [
    'postgresql://otro:pw@127.0.0.1:5432/tsm_test',
    'postgres://otro:pw@localhost/tsm_test',
])
def test_rechaza_la_misma_base_que_usa_la_aplicacion_aunque_se_escriba_distinto(protected):
    with pytest.raises(UnsafeTestDatabase, match='misma base'):
        validate_test_database_url(
            'postgresql://postgres:postgres@localhost:5432/tsm_test',
            protected=[make_url(protected.replace('postgres://', 'postgresql://'))],
        )


def test_rechaza_el_laboratorio_de_migraciones_leido_de_dotenv(tmp_path):
    dotenv = tmp_path / '.env'
    dotenv.write_text(f'DATABASE_URL={NEON}\nMIGRATIONS_DATABASE_URL={LAB}\n', encoding='utf-8')
    with pytest.raises(UnsafeTestDatabase, match='misma base'):
        resolve_test_database({'TEST_DATABASE_URL': LAB.replace('localhost', '127.0.0.1')}, (dotenv,))


def test_acepta_una_base_local_de_pruebas_propia(tmp_path):
    dotenv = tmp_path / '.env'
    dotenv.write_text(f'DATABASE_URL={NEON}\nMIGRATIONS_DATABASE_URL={LAB}\n', encoding='utf-8')
    environ = {
        'TEST_DATABASE_URL': 'postgresql://postgres:postgres@127.0.0.1:5432/tsm_test',
        'DATABASE_URL': 'postgresql://postgres:postgres@127.0.0.1:5432/tsm_migrations',
    }
    url, path = resolve_test_database(environ, (dotenv,))
    assert url == 'postgresql://postgres:postgres@127.0.0.1:5432/tsm_test'
    assert path is None


def test_sqlite_explicito_solo_en_memoria_o_temporal(tmp_path):
    assert validate_test_database_url('sqlite://')
    assert validate_test_database_url(f'sqlite:///{(Path(tempfile.gettempdir()) / "x.sqlite").as_posix()}')
    with pytest.raises(UnsafeTestDatabase, match='fuera del directorio temporal'):
        validate_test_database_url('sqlite:///C:/Users/alguien/tsm-core/instance/app.db')


def test_rechaza_otros_motores_y_urls_invalidas():
    with pytest.raises(UnsafeTestDatabase, match='Motor no admitido'):
        validate_test_database_url('mysql://u:p@localhost/tsm_test')
    with pytest.raises(UnsafeTestDatabase, match='no es una URL'):
        validate_test_database_url('no es una url')


def test_el_motor_creado_debe_ser_el_validado():
    assert_engine_is(make_url('postgresql://a:b@localhost:5432/tsm_test'), 'postgresql://a:b@127.0.0.1/tsm_test')
    with pytest.raises(UnsafeTestDatabase):
        assert_engine_is(make_url(NEON), 'postgresql://a:b@127.0.0.1/tsm_test')


def test_la_suite_corre_contra_la_base_validada(app):
    from conftest import TEST_DATABASE_URL
    from db_config import db

    with app.app_context():
        assert_engine_is(db.engine.url, TEST_DATABASE_URL)
