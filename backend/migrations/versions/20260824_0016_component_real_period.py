"""Store a real start and end date for every production element.

Revision ID: 20260824_0016
Revises: 20260824_0015

Reconciled: the retired runtime auto-repair added both date columns in some
databases without the accompanying check constraint or index, so every object
is created only when it is actually missing.
"""

from alembic import op
import sqlalchemy as sa

from utils.migration_introspection import (
    has_column,
    has_constraint,
    has_index,
)


revision = '20260824_0016'
down_revision = '20260824_0015'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()

    for column in ('fecha_inicio_real', 'fecha_termino_real'):
        if not has_column(bind, 'componentes_ot', column):
            op.add_column(
                'componentes_ot',
                sa.Column(column, sa.Date(), nullable=True),
            )

    # Only fills gaps: a real end date already captured by the application is
    # authoritative and must not be overwritten by the legacy field.
    op.execute(sa.text(
        'UPDATE componentes_ot SET fecha_termino_real = fecha_realizacion '
        'WHERE fecha_realizacion IS NOT NULL AND fecha_termino_real IS NULL'
    ))

    if not has_constraint(
        bind, 'componentes_ot', 'ck_componentes_ot_periodo_real'
    ):
        op.create_check_constraint(
            'ck_componentes_ot_periodo_real',
            'componentes_ot',
            'fecha_inicio_real IS NULL OR fecha_termino_real IS NULL OR '
            'fecha_termino_real >= fecha_inicio_real',
        )
    if not has_index(
        bind, 'componentes_ot', 'ix_componentes_ot_periodo_real'
    ):
        op.create_index(
            'ix_componentes_ot_periodo_real',
            'componentes_ot',
            ['fecha_inicio_real', 'fecha_termino_real'],
        )


def downgrade():
    bind = op.get_bind()
    if has_index(bind, 'componentes_ot', 'ix_componentes_ot_periodo_real'):
        op.drop_index(
            'ix_componentes_ot_periodo_real',
            table_name='componentes_ot',
        )
    if has_constraint(
        bind, 'componentes_ot', 'ck_componentes_ot_periodo_real'
    ):
        op.drop_constraint(
            'ck_componentes_ot_periodo_real',
            'componentes_ot',
            type_='check',
        )
    for column in ('fecha_termino_real', 'fecha_inicio_real'):
        if has_column(bind, 'componentes_ot', column):
            op.drop_column('componentes_ot', column)
