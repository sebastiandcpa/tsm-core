"""Keep the inactive-at-receipt alert on each original attendance mark.

Revision ID: 20260925_0068
Revises: 20260925_0067
"""

from alembic import op
import sqlalchemy as sa

revision = '20260925_0068'
down_revision = '20260925_0067'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('attendance_events') as batch:
        batch.add_column(sa.Column('inactive_at_ingest', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade():
    with op.batch_alter_table('attendance_events') as batch:
        batch.drop_column('inactive_at_ingest')
