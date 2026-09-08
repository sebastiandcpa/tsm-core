"""Own one manual production route per work order.

Revision ID: 20260907_0028
Revises: 20260905_0027

The change is deliberately additive. Existing reusable routes remain legacy
rows with ``ot_id IS NULL``; no route or weight is inferred for an OT.
``catalogo_ot`` remains structurally frozen.
"""

from alembic import op
import sqlalchemy as sa

from utils.migration_introspection import (
    has_column,
    has_constraint,
    has_index,
)


revision = '20260907_0028'
down_revision = '20260905_0027'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()

    if not has_column(bind, 'rutas_produccion', 'ot_id'):
        op.add_column(
            'rutas_produccion',
            sa.Column('ot_id', sa.Integer(), nullable=True),
        )
    if not has_constraint(
        bind, 'rutas_produccion', 'fk_rutas_produccion_ot'
    ):
        op.create_foreign_key(
            'fk_rutas_produccion_ot',
            'rutas_produccion',
            'catalogo_ot',
            ['ot_id'],
            ['item'],
            ondelete='RESTRICT',
        )
    if not has_index(bind, 'rutas_produccion', 'uq_rutas_produccion_ot'):
        op.create_index(
            'uq_rutas_produccion_ot',
            'rutas_produccion',
            ['ot_id'],
            unique=True,
        )


def downgrade():
    bind = op.get_bind()
    if has_index(bind, 'rutas_produccion', 'uq_rutas_produccion_ot'):
        op.drop_index(
            'uq_rutas_produccion_ot', table_name='rutas_produccion'
        )
    if has_constraint(bind, 'rutas_produccion', 'fk_rutas_produccion_ot'):
        op.drop_constraint(
            'fk_rutas_produccion_ot',
            'rutas_produccion',
            type_='foreignkey',
        )
    if has_column(bind, 'rutas_produccion', 'ot_id'):
        op.drop_column('rutas_produccion', 'ot_id')
