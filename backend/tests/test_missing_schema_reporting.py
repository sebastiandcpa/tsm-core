"""A pending migration must never be reported as a business conflict.

The production database is still at 20260824_0014, so revision 20260905_0027
(puestos_produccion, personal_puestos_produccion, registros_tareo_produccion,
ot_produccion_meta and the personal_produccion rate columns) does not exist.
The ORM legitimately selects those columns and joins that table, so the database
raises UndefinedTable/UndefinedColumn.  A broad ``except Exception`` used to
swallow that into ``LABOR_PERSONNEL_CONFLICT`` - telling the operator that the
person was already registered, which is false and unactionable.
"""

import pytest
from sqlalchemy import text

from db_config import db
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema


V6_TABLES = (
    'registros_tareo_produccion',
    'personal_puestos_produccion',
    'ot_produccion_meta',
    'puestos_produccion',
)
V6_PERSONNEL_COLUMNS = (
    'puesto_principal_id', 'jornal_actual', 'horas_base_jornal',
)


@pytest.fixture()
def schema_without_0027(app):
    """Reproduce the real database: everything except revision 0027."""
    with app.app_context():
        ensure_production_storage_schema()
        admin = Usuario.query.filter_by(username='admin').one()
        admin.roles = [RolSistema.query.filter_by(
            clave='administrador_sistema'
        ).one()]
        db.session.commit()
        postgres = db.engine.dialect.name == 'postgresql'
        # PostgreSQL no borra una tabla de la que otras dependen; CASCADE quita
        # sólo esas claves foráneas, que es lo que tampoco existía antes de 0027.
        cascade = ' CASCADE' if postgres else ''
        for table in V6_TABLES:
            db.session.execute(text(f'DROP TABLE IF EXISTS {table}{cascade}'))
        # SQLite cannot drop a column referenced by a foreign key, so rebuild
        # personal_produccion with exactly its pre-0027 shape.
        db.session.execute(text(f'DROP TABLE IF EXISTS asignaciones_personal_proceso{cascade}'))
        db.session.execute(text(f'DROP TABLE IF EXISTS personal_produccion{cascade}'))
        identity, true, stamp = (
            ('SERIAL PRIMARY KEY', 'true', 'TIMESTAMP') if postgres
            else ('INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT', '1', 'DATETIME')
        )
        db.session.execute(text(f"""
            CREATE TABLE personal_produccion (
                id {identity},
                nombre VARCHAR(120) NOT NULL,
                nombre_clave VARCHAR(160) NOT NULL,
                activo BOOLEAN NOT NULL DEFAULT {true},
                fecha_creacion {stamp} NOT NULL DEFAULT CURRENT_TIMESTAMP,
                fecha_actualizacion {stamp} NOT NULL DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT uq_personal_produccion_nombre_clave UNIQUE (nombre_clave)
            )
        """))
        db.session.commit()
    return app


def _assert_schema_required(response):
    assert response.status_code == 409
    payload = response.get_json()
    error = payload.get('error', payload)
    code = error.get('code') if isinstance(error, dict) else None
    assert code == 'SCHEMA_REQUIRED', payload
    message = (error.get('message') or '') if isinstance(error, dict) else ''
    assert '20260905_0027' in message, payload
    # The operator must never be told the person already exists.
    assert 'ya está registrado' not in message


def test_creating_personnel_reports_missing_schema_not_duplicate(
    schema_without_0027, client, login
):
    login('admin')
    response = client.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Persona totalmente nueva',
    })
    _assert_schema_required(response)


def test_listing_personnel_reports_missing_schema(schema_without_0027, client, login):
    login('admin')
    _assert_schema_required(client.get('/api/v1/production/labor/personnel'))


def test_listing_positions_reports_missing_schema(schema_without_0027, client, login):
    login('admin')
    _assert_schema_required(client.get('/api/v1/production/labor/positions'))


def test_creating_position_reports_missing_schema(schema_without_0027, client, login):
    login('admin')
    _assert_schema_required(client.post(
        '/api/v1/production/labor/positions',
        json={'codigo': 'HAB', 'nombre': 'Habilitador'},
    ))


def test_genuine_duplicate_still_reports_personnel_exists(app, client, login):
    """With the schema present, a real duplicate keeps its own error code."""
    with app.app_context():
        ensure_production_storage_schema()
        admin = Usuario.query.filter_by(username='admin').one()
        admin.roles = [RolSistema.query.filter_by(
            clave='administrador_sistema'
        ).one()]
        db.session.commit()

    session = login('admin')
    first = session.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Persona duplicada',
    })
    assert first.status_code in (200, 201)
    second = session.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Persona duplicada',
    })
    assert second.status_code == 409
    payload = second.get_json()
    error = payload.get('error', payload)
    assert error.get('code') == 'PERSONNEL_EXISTS', payload
