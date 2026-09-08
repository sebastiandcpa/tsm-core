"""Read-only runtime guard for tracking-publication storage.

Alembic is the sole schema authority. This guard only verifies that the
historical tracking tables and required legacy columns exist; it never creates
or alters database objects at application startup.
"""

from threading import Lock

from flask import current_app
from sqlalchemy import inspect

from db_config import db
from models.catalogo_ot import CatalogoOT  # noqa: F401 - resolves FK metadata
from models.documento_seguimiento import DocumentoSeguimiento
from models.produccion import FotoSeguimiento
from models.usuario import Usuario  # noqa: F401 - resolves FK metadata


TRACKING_TABLES = (
    FotoSeguimiento.__table__,
    DocumentoSeguimiento.__table__,
)

_schema_lock = Lock()
_ready_engine_id = None


class TrackingSchemaError(RuntimeError):
    """Raised when migration-owned tracking storage is unavailable."""


def _is_pending_additive(column):
    """Whether a column is only expected once a later revision is applied.

    An additive nullable column carries the revision that introduces it. Until
    that migration runs the column is genuinely absent, and the feature that
    reads it is gated behind its schema capability, so its absence is not a
    broken schema and must not take the whole tracking UI down.
    """
    return bool(column.info.get('pending_revision'))


def _validate_tracking_columns(connection):
    inspector = inspect(connection)
    available_tables = set(inspector.get_table_names())
    missing_tables = [
        table.name for table in TRACKING_TABLES
        if table.name not in available_tables
    ]
    if missing_tables:
        raise TrackingSchemaError(
            'El esquema de seguimiento requiere migraciones pendientes '
            f'({", ".join(sorted(missing_tables))}).'
        )
    missing = {}
    for table in TRACKING_TABLES:
        available = {
            column['name']
            for column in inspector.get_columns(table.name)
        }
        expected = {
            column.name for column in table.columns
            if not _is_pending_additive(column)
        }
        absent = sorted(expected - available)
        if absent:
            missing[table.name] = absent
    if missing:
        details = '; '.join(
            f'{table}: {", ".join(columns)}'
            for table, columns in missing.items()
        )
        raise TrackingSchemaError(
            f'El esquema de seguimiento tiene columnas pendientes ({details}).'
        )


def ensure_tracking_storage_schema():
    """Validate migration-owned tracking tables once per process/engine."""
    global _ready_engine_id

    engine = db.engine
    engine_id = id(engine)
    if _ready_engine_id == engine_id:
        return

    with _schema_lock:
        if _ready_engine_id == engine_id:
            return

        try:
            with engine.connect() as connection:
                _validate_tracking_columns(connection)
        except TrackingSchemaError:
            current_app.logger.exception('tracking_schema_validation_failed')
            raise
        except Exception as error:
            current_app.logger.exception(
                'tracking_schema_inspection_failed exception_type=%s',
                type(error).__name__,
            )
            raise TrackingSchemaError(
                'No fue posible preparar el almacenamiento de seguimiento.'
            ) from error

        _ready_engine_id = engine_id


def reset_tracking_schema_state():
    """Clear the process cache for migrations/tests that replace the schema."""
    global _ready_engine_id
    with _schema_lock:
        _ready_engine_id = None
