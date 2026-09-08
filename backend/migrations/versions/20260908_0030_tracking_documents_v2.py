"""Allow multiple tracking documents per OT and category.

Revision ID: 20260908_0030
Revises: 20260908_0029

Existing rows and metadata are preserved. Only the uniqueness identity changes:
the same Drive file cannot be linked twice inside one OT/category, while two
different files can coexist. ``catalogo_ot`` and ``usuarios`` remain frozen.
"""

from alembic import op
import sqlalchemy as sa

from utils.migration_introspection import (
    drop_constraint_if_exists,
    has_constraint,
    has_table,
)


revision = '20260908_0030'
down_revision = '20260908_0029'
branch_labels = None
depends_on = None

TABLE = 'documentos_seguimiento'
LEGACY_UNIQUE = 'uq_documentos_seguimiento_ot_categoria'
V2_UNIQUE = 'uq_documentos_seguimiento_ot_categoria_drive_file'


def upgrade():
    bind = op.get_bind()
    if not has_table(bind, TABLE):
        raise RuntimeError(
            'Falta documentos_seguimiento; aplica primero las migraciones históricas.'
        )

    drop_constraint_if_exists(bind, op, TABLE, LEGACY_UNIQUE, 'unique')
    if not has_constraint(bind, TABLE, V2_UNIQUE):
        op.create_unique_constraint(
            V2_UNIQUE,
            TABLE,
            ['ot_id', 'categoria', 'drive_file_id'],
        )


def downgrade():
    bind = op.get_bind()
    if not has_table(bind, TABLE):
        raise RuntimeError('Falta documentos_seguimiento; no se puede revertir 0030.')

    duplicate = bind.execute(sa.text(
        'SELECT ot_id, categoria FROM documentos_seguimiento '
        'GROUP BY ot_id, categoria HAVING COUNT(*) > 1 LIMIT 1'
    )).first()
    if duplicate:
        raise RuntimeError(
            'No se puede revertir 0030 mientras una categoría tenga varios documentos.'
        )

    drop_constraint_if_exists(bind, op, TABLE, V2_UNIQUE, 'unique')
    if not has_constraint(bind, TABLE, LEGACY_UNIQUE):
        op.create_unique_constraint(
            LEGACY_UNIQUE,
            TABLE,
            ['ot_id', 'categoria'],
        )
