"""Allow creating an OT before its manufacturing start is known."""
from alembic import op
import sqlalchemy as sa

revision = '20261001_0080'
down_revision = '20260930_0079'
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column('catalogo_ot', 'fecha_iniciado', existing_type=sa.Date(), nullable=True)


def downgrade():
    if op.get_bind().execute(sa.text('SELECT COUNT(*) FROM catalogo_ot WHERE fecha_iniciado IS NULL')).scalar():
        raise RuntimeError('Hay OT sin inicio de fabricación; no se inventan fechas para revertir.')
    op.alter_column('catalogo_ot', 'fecha_iniciado', existing_type=sa.Date(), nullable=False)
