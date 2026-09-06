"""Separate unregistered progress from non-applicable processes.

Revision ID: 20260824_0015
Revises: 20260824_0014

Reconciled: the retired runtime auto-repair already dropped NOT NULL/DEFAULT on
these columns in some databases without rewriting the range checks.  Every step
is therefore convergent - it inspects the live schema instead of assuming the
physical shape of 20260824_0014.
"""

from alembic import op
import sqlalchemy as sa

from utils.migration_introspection import (
    column_is_nullable,
    has_constraint,
    has_table,
)


revision = '20260824_0015'
down_revision = '20260824_0014'
branch_labels = None
depends_on = None


PROCESS_COLUMNS = ('hab', 'arm', 'sol', 'lim', 'lib', 'gal', 'are', 'pin')


def upgrade():
    bind = op.get_bind()

    for code in PROCESS_COLUMNS:
        constraint = f'ck_componentes_ot_{code}_range'
        # The obsolete "-1 means unregistered" range check may be absent when
        # the runtime guard relaxed nullability without touching constraints.
        if has_constraint(bind, 'componentes_ot', constraint):
            op.drop_constraint(constraint, 'componentes_ot', type_='check')
        if not column_is_nullable(bind, 'componentes_ot', f'{code}_real'):
            op.alter_column(
                'componentes_ot',
                f'{code}_real',
                existing_type=sa.Integer(),
                nullable=True,
                server_default=None,
            )
        # Idempotent: -1 sentinels are normalized whichever path relaxed the
        # column, and rows already migrated to NULL are untouched.
        op.execute(sa.text(
            f'UPDATE componentes_ot SET {code}_real = NULL '
            f'WHERE {code}_real = -1'
        ))
        op.create_check_constraint(
            constraint,
            'componentes_ot',
            f'{code}_real IS NULL OR '
            f'({code}_real >= 0 AND {code}_real <= cantidad)',
        )

    if has_table(bind, 'avance_elemento_proceso'):
        if has_constraint(
            bind, 'avance_elemento_proceso', 'ck_avance_elemento_cantidad'
        ):
            op.drop_constraint(
                'ck_avance_elemento_cantidad',
                'avance_elemento_proceso',
                type_='check',
            )
        if not column_is_nullable(
            bind, 'avance_elemento_proceso', 'cantidad_completada'
        ):
            op.alter_column(
                'avance_elemento_proceso',
                'cantidad_completada',
                existing_type=sa.Integer(),
                nullable=True,
                server_default=None,
            )
        op.execute(sa.text(
            'UPDATE avance_elemento_proceso SET cantidad_completada = NULL '
            'WHERE aplica = false'
        ))
        op.create_check_constraint(
            'ck_avance_elemento_cantidad',
            'avance_elemento_proceso',
            'cantidad_completada IS NULL OR cantidad_completada >= 0',
        )


def downgrade():
    bind = op.get_bind()

    if has_table(bind, 'avance_elemento_proceso'):
        if has_constraint(
            bind, 'avance_elemento_proceso', 'ck_avance_elemento_cantidad'
        ):
            op.drop_constraint(
                'ck_avance_elemento_cantidad',
                'avance_elemento_proceso',
                type_='check',
            )
        op.execute(sa.text(
            'UPDATE avance_elemento_proceso SET cantidad_completada = 0 '
            'WHERE cantidad_completada IS NULL'
        ))
        op.alter_column(
            'avance_elemento_proceso',
            'cantidad_completada',
            existing_type=sa.Integer(),
            nullable=False,
            server_default='0',
        )
        op.create_check_constraint(
            'ck_avance_elemento_cantidad',
            'avance_elemento_proceso',
            'cantidad_completada >= 0',
        )

    for code in PROCESS_COLUMNS:
        constraint = f'ck_componentes_ot_{code}_range'
        if has_constraint(bind, 'componentes_ot', constraint):
            op.drop_constraint(constraint, 'componentes_ot', type_='check')
        op.execute(sa.text(
            f'UPDATE componentes_ot SET {code}_real = -1 '
            f'WHERE {code}_real IS NULL'
        ))
        op.alter_column(
            'componentes_ot',
            f'{code}_real',
            existing_type=sa.Integer(),
            nullable=False,
            server_default='-1',
        )
        op.create_check_constraint(
            constraint,
            'componentes_ot',
            f'{code}_real >= -1 AND {code}_real <= cantidad',
        )
