import pytest
from sqlalchemy import inspect

from db_config import db
from models.documento_seguimiento import DocumentoSeguimiento
from models.produccion import FotoSeguimiento
from utils.tracking_schema import (
    ensure_tracking_storage_schema,
    reset_tracking_schema_state,
    TrackingSchemaError,
)


def test_runtime_guard_reports_missing_tracking_tables_without_repairing_them(
    app,
    client,
    login,
    ids,
):
    with app.app_context():
        db.session.remove()
        if db.engine.dialect.name == 'postgresql':
            # PostgreSQL no borra una tabla referenciada (ot_origen apunta a
            # documentos_seguimiento); CASCADE quita sólo esas claves foráneas.
            with db.engine.begin() as connection:
                for table in ('documentos_seguimiento', 'fotos_seguimiento'):
                    connection.execute(db.text(f'DROP TABLE IF EXISTS {table} CASCADE'))
        else:
            DocumentoSeguimiento.__table__.drop(bind=db.engine, checkfirst=True)
            FotoSeguimiento.__table__.drop(bind=db.engine, checkfirst=True)
        reset_tracking_schema_state()

    login('admin')
    assert client.get(
        f'/api/seguimiento/{ids["ot"]}/documentos'
    ).status_code == 503

    with app.app_context():
        with pytest.raises(TrackingSchemaError):
            ensure_tracking_storage_schema()
        table_names = set(inspect(db.engine).get_table_names())
        assert 'documentos_seguimiento' not in table_names
        assert 'fotos_seguimiento' not in table_names
