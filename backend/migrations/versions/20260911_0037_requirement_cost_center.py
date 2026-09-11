"""Allow a requirement to be charged to a cost center instead of an OT.

Revision ID: 20260911_0037
Revises: 20260911_0036

Additive and non-destructive:

* nueva columna ``requerimientos.centro_costo`` (nullable) con su índice;
* CHECK que impide imputar a una OT y a un centro de costo a la vez.

No toca datos existentes: los requerimientos actuales conservan su ``ot_id`` y
quedan con ``centro_costo`` NULL, que es exactamente lo que significan. El
catálogo de códigos vive en ``utils/cost_centers.py`` y no se materializa en
una tabla, así que esta migración no siembra nada.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260911_0037'
down_revision = '20260911_0036'
branch_labels = None
depends_on = None


CHECK_NAME = 'ck_requerimientos_referencia_unica'
INDEX_NAME = 'ix_requerimientos_centro_costo'


def upgrade():
    op.add_column(
        'requerimientos',
        sa.Column('centro_costo', sa.String(length=20), nullable=True),
    )
    op.create_index(INDEX_NAME, 'requerimientos', ['centro_costo'])
    op.create_check_constraint(
        CHECK_NAME,
        'requerimientos',
        'ot_id IS NULL OR centro_costo IS NULL',
    )


def downgrade():
    op.drop_constraint(CHECK_NAME, 'requerimientos', type_='check')
    op.drop_index(INDEX_NAME, table_name='requerimientos')
    op.drop_column('requerimientos', 'centro_costo')
