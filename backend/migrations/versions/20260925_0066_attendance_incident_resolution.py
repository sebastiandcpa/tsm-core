"""Review states for attendance anomalies.

Revision ID: 20260925_0066
Revises: 20260925_0065
"""

from alembic import op
import sqlalchemy as sa

revision = '20260925_0066'
down_revision = '20260925_0065'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'attendance_issue_resolutions',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('person_id', sa.Integer(), sa.ForeignKey('attendance_people.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('issue', sa.String(30), nullable=False),
        sa.Column('status', sa.String(12), nullable=False, server_default='PENDING'),
        sa.Column('note', sa.String(500), nullable=False, server_default=''),
        sa.Column('updated_by', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.UniqueConstraint('person_id', 'day', 'issue', name='uq_attendance_issue_resolution'),
    )


def downgrade():
    op.drop_table('attendance_issue_resolutions')
