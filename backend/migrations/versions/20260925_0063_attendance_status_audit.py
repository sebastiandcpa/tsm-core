"""Manual attendance status and timesheet adjustment audit.

Revision ID: 20260925_0063
Revises: 20260924_0062
"""

from alembic import op
import sqlalchemy as sa

revision = '20260925_0063'
down_revision = '20260924_0062'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('attendance_people') as batch:
        batch.add_column(sa.Column('inactive_since', sa.Date(), nullable=True))
        batch.add_column(sa.Column('inactive_reason', sa.String(500), nullable=True))
    op.create_table(
        'attendance_person_status_changes',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('person_id', sa.Integer(), sa.ForeignKey('attendance_people.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('active', sa.Boolean(), nullable=False),
        sa.Column('effective_on', sa.Date(), nullable=False),
        sa.Column('reason', sa.String(500), nullable=False, server_default=''),
        sa.Column('changed_by', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
    )
    op.create_index('ix_attendance_status_person_day', 'attendance_person_status_changes', ['person_id', 'effective_on'])
    op.create_table(
        'attendance_timesheet_adjustment_changes',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('person_id', sa.Integer(), sa.ForeignKey('attendance_people.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('jornal_minutes', sa.Integer(), nullable=True),
        sa.Column('overtime_minutes', sa.Integer(), nullable=True),
        sa.Column('note', sa.String(500), nullable=False, server_default=''),
        sa.Column('action', sa.String(10), nullable=False),
        sa.Column('changed_by', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
    )
    op.create_index('ix_attendance_adjustment_changes_person_day', 'attendance_timesheet_adjustment_changes', ['person_id', 'day'])


def downgrade():
    op.drop_index('ix_attendance_adjustment_changes_person_day', table_name='attendance_timesheet_adjustment_changes')
    op.drop_table('attendance_timesheet_adjustment_changes')
    op.drop_index('ix_attendance_status_person_day', table_name='attendance_person_status_changes')
    op.drop_table('attendance_person_status_changes')
    with op.batch_alter_table('attendance_people') as batch:
        batch.drop_column('inactive_reason')
        batch.drop_column('inactive_since')
