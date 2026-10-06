"""El catálogo llega al tareo sin alterar rutas ni imputaciones anteriores."""

import importlib.util
from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

from models.produccion import ProcesoProduccion, RutaProceso
from services.production_labor_service import ProductionLaborService
from utils.production_schema import ensure_production_storage_schema


def test_agujereado_migration_is_additive_and_preserves_existing_identity(tmp_path):
    path = Path(__file__).resolve().parents[1] / 'migrations/versions/20261005_0090_proceso_agujereado.py'
    spec = importlib.util.spec_from_file_location('agujereado_migration', path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = sa.create_engine('sqlite:///' + (tmp_path / 'agujereado.sqlite').as_posix())
    with engine.begin() as connection:
        connection.exec_driver_sql(
            'CREATE TABLE procesos_produccion (id INTEGER PRIMARY KEY, '
            'codigo TEXT UNIQUE, nombre TEXT, orden INTEGER, peso_default NUMERIC, '
            'controla_cantidad BOOLEAN, activo BOOLEAN, '
            'fecha_creacion TIMESTAMP, fecha_actualizacion TIMESTAMP)'
        )
        connection.exec_driver_sql(
            "INSERT INTO procesos_produccion VALUES (21, 'arm', 'Armado', 1, 24, 1, 1, NULL, NULL)"
        )
        migration.op = Operations(MigrationContext.configure(connection))
        migration.upgrade()
        process = connection.execute(sa.text(
            "SELECT id, nombre, peso_default, activo FROM procesos_produccion WHERE codigo='agj'"
        )).one()
        assert tuple(process)[1:] == ('Agujereado', 0, 1)
        migration.upgrade()
        assert connection.exec_driver_sql('SELECT COUNT(*) FROM procesos_produccion').scalar() == 2
        assert connection.exec_driver_sql("SELECT peso_default FROM procesos_produccion WHERE id=21").scalar() == 24
        assert connection.exec_driver_sql("SELECT id FROM procesos_produccion WHERE codigo='agj'").scalar() == process.id
        with pytest.raises(RuntimeError, match='conservar'):
            migration.downgrade()
        assert connection.exec_driver_sql('SELECT COUNT(*) FROM procesos_produccion').scalar() == 2
    engine.dispose()


def test_agujereado_available_without_becoming_a_default_route_step(app, client, login):
    with app.app_context():
        ensure_production_storage_schema()
        process = ProcesoProduccion.query.filter_by(codigo='agj').one()
        assert process.activo and process.nombre == 'Agujereado'
        assert ProductionLaborService._process(process.id).id == process.id
        assert RutaProceso.query.filter_by(proceso_id=process.id).count() == 0
    login('admin')
    response = client.get('/api/v1/production/labor/roster')
    assert response.status_code == 200
    assert any(row['codigo'] == 'agj' and row['nombre'] == 'Agujereado'
               for row in response.get_json()['data']['procesos'])
