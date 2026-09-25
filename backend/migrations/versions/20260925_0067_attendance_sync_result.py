"""Persist the outcome of terminal roster synchronization.

Revision ID: 20260925_0067
Revises: 20260925_0066
"""

from alembic import op
import sqlalchemy as sa

revision = '20260925_0067'
down_revision = '20260925_0066'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('attendance_devices') as batch:
        batch.add_column(sa.Column('sync_created_count', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('sync_updated_count', sa.Integer(), nullable=True))


def downgrade():
    with op.batch_alter_table('attendance_devices') as batch:
        batch.drop_column('sync_updated_count')
        batch.drop_column('sync_created_count')
