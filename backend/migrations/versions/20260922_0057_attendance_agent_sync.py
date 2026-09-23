"""Diagnóstico del agente y solicitud de sincronización de personal."""
from alembic import op
import sqlalchemy as sa

revision = '20260922_0057'
down_revision = '20260922_0056'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('attendance_devices') as batch:
        batch.add_column(sa.Column('sync_requested_at', sa.DateTime(), nullable=True))
        batch.add_column(sa.Column('sync_completed_at', sa.DateTime(), nullable=True))
        batch.add_column(sa.Column('agent_status', sa.String(30), nullable=True))
        batch.add_column(sa.Column('agent_reported_at', sa.DateTime(), nullable=True))


def downgrade():
    with op.batch_alter_table('attendance_devices') as batch:
        for name in ('agent_reported_at', 'agent_status', 'sync_completed_at', 'sync_requested_at'):
            batch.drop_column(name)
