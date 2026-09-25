"""Keep effective dated attendance schedule rules.

Revision ID: 20260925_0065
Revises: 20260925_0064
"""

from alembic import op
import sqlalchemy as sa

revision = '20260925_0065'
down_revision = '20260925_0064'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'attendance_schedule_versions',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('schedule_id', sa.Integer(), sa.ForeignKey('attendance_schedules.id', ondelete='CASCADE'), nullable=False),
        sa.Column('effective_on', sa.Date(), nullable=False),
        sa.Column('payload_json', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.UniqueConstraint('schedule_id', 'effective_on', name='uq_attendance_schedule_version_day'),
    )


def downgrade():
    op.drop_table('attendance_schedule_versions')
