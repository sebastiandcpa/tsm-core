"""Review and close attendance timesheet periods.

Revision ID: 20260925_0064
Revises: 20260925_0063
"""

from alembic import op
import sqlalchemy as sa

revision = '20260925_0064'
down_revision = '20260925_0063'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'attendance_timesheet_periods',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('starts_on', sa.Date(), nullable=False),
        sa.Column('ends_on', sa.Date(), nullable=False),
        sa.Column('attendance_group', sa.String(20), nullable=False, server_default=''),
        sa.Column('status', sa.String(12), nullable=False, server_default='DRAFT'),
        sa.Column('snapshot_json', sa.Text(), nullable=True),
        sa.Column('report_snapshot_json', sa.Text(), nullable=True),
        sa.Column('updated_by', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.UniqueConstraint('starts_on', 'ends_on', 'attendance_group', name='uq_attendance_timesheet_period'),
    )


def downgrade():
    op.drop_table('attendance_timesheet_periods')
