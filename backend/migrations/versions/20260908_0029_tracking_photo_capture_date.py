"""Record when a published tracking photograph was taken.

Revision ID: 20260908_0029
Revises: 20260907_0028

The workspace gallery groups photographs by the day they were taken, which is
Drive metadata rather than the moment somebody published them. The column is
additive and nullable: an already published photograph keeps ``NULL`` until it
is republished, and the gallery falls back to its publication date. Nothing is
backfilled, because a capture date that was never read cannot be invented.

``catalogo_ot`` and ``usuarios`` remain structurally frozen.
"""

from alembic import op
import sqlalchemy as sa

from utils.migration_introspection import has_column


revision = '20260908_0029'
down_revision = '20260907_0028'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()

    if not has_column(bind, 'fotos_seguimiento', 'fecha_captura'):
        op.add_column(
            'fotos_seguimiento',
            sa.Column('fecha_captura', sa.DateTime(), nullable=True),
        )


def downgrade():
    bind = op.get_bind()
    if has_column(bind, 'fotos_seguimiento', 'fecha_captura'):
        op.drop_column('fotos_seguimiento', 'fecha_captura')
