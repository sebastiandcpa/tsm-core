"""La sonda de listo distingue una base conectable de una base compatible.

``SELECT 1`` lo responde cualquier PostgreSQL, también uno sin migrar. Una
revisión nueva de la aplicación no debe recibir tráfico sobre una base en la
que no puede leer una OT; sí debe recibirlo sobre una base que va detrás pero
dentro de lo que el código soporta, porque ése es el estado normal mientras
una migración espera su turno.
"""

import pytest
from sqlalchemy import text

from db_config import db
from utils.schema_capabilities import (
    MINIMUM_SUPPORTED_REVISION,
    migration_graph,
    reset_schema_capabilities,
)


@pytest.fixture()
def stamp(app):
    def stamp_revision(revision):
        with app.app_context():
            db.session.execute(text(
                'CREATE TABLE IF NOT EXISTS alembic_version (version_num VARCHAR(32) NOT NULL)'
            ))
            db.session.execute(text('DELETE FROM alembic_version'))
            if revision:
                db.session.execute(
                    text('INSERT INTO alembic_version (version_num) VALUES (:revision)'),
                    {'revision': revision},
                )
            db.session.commit()
            reset_schema_capabilities()

    yield stamp_revision
    with app.app_context():
        db.session.execute(text('DROP TABLE IF EXISTS alembic_version'))
        db.session.commit()
        reset_schema_capabilities()


def test_base_sin_migraciones_no_esta_lista(client):
    response = client.get('/health/ready')

    assert response.status_code == 503
    assert response.get_json() == {
        'status': 'unhealthy', 'database': 'available', 'schema': 'incompatible',
    }


def test_base_anterior_al_minimo_no_esta_lista(client, stamp):
    stamp('20260830_0025')

    response = client.get('/health')

    assert response.status_code == 503
    assert response.get_json()['schema'] == 'incompatible'


@pytest.mark.parametrize('revision, status', [
    (MINIMUM_SUPPORTED_REVISION,
     'current' if MINIMUM_SUPPORTED_REVISION in migration_graph()[0] else 'behind'),
    # Una imagen anterior sobre una base ya migrada por una más nueva.
    ('20991231_9999', 'ahead'),
])
def test_base_detras_o_adelante_sigue_lista(client, stamp, revision, status):
    stamp(revision)

    response = client.get('/health/ready')

    assert response.status_code == 200
    assert response.get_json() == {'status': 'ok', 'database': 'available', 'schema': status}


@pytest.mark.parametrize('revision', sorted(migration_graph()[0]))
def test_base_en_la_cabeza_actual_esta_lista(client, stamp, revision):
    stamp(revision)
    response = client.get('/health/ready')
    assert response.status_code == 200
    assert response.get_json() == {'status': 'ok', 'database': 'available', 'schema': 'current'}


def test_schema_without_revocable_sessions_is_not_ready(client, stamp):
    stamp('20261009_0093')
    response = client.get('/health/ready')
    assert response.status_code == 503
    assert response.get_json()['schema'] == 'incompatible'


def test_schema_without_order_progress_access_is_not_ready(client, stamp):
    stamp('20261127_0100')
    response = client.get('/health/ready')
    assert response.status_code == 503
    assert response.get_json()['schema'] == 'incompatible'


def test_la_cabeza_se_lee_de_las_migraciones():
    heads, known = migration_graph()

    assert len(heads) == 1
    assert MINIMUM_SUPPORTED_REVISION in known
    assert '20260930_0078' in known


def test_la_sonda_de_vida_no_mira_el_esquema(client):
    response = client.get('/health/live')

    assert response.status_code == 200
