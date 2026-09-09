"""Add persistent authentication security state.

Revision ID: 20260908_0031
Revises: 20260908_0030

Only dedicated authentication tables are added. The frozen ``usuarios`` and
``catalogo_ot`` schemas are not modified.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260908_0031'
down_revision = '20260908_0030'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'auth_login_state',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=True),
        sa.Column('normalized_username', sa.String(length=50), nullable=False),
        sa.Column('failed_attempts', sa.Integer(), server_default='0', nullable=False),
        sa.Column('first_failed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_failed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('locked_until', sa.DateTime(timezone=True), nullable=True),
        sa.Column('must_change_password', sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('normalized_username', name='uq_auth_login_state_username'),
    )
    op.create_index('ix_auth_login_state_user_id', 'auth_login_state', ['user_id'])

    op.create_table(
        'auth_password_reset_requests',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=True),
        sa.Column('normalized_username', sa.String(length=50), nullable=False),
        sa.Column('status', sa.String(length=20), server_default='PENDING', nullable=False),
        sa.Column('requested_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('completed_by_user_id', sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(['completed_by_user_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['user_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_auth_password_reset_requests_status', 'auth_password_reset_requests', ['status'])
    op.create_index('ix_auth_password_reset_requests_requested_at', 'auth_password_reset_requests', ['requested_at'])
    op.create_index('ix_auth_password_reset_requests_username', 'auth_password_reset_requests', ['normalized_username'])
    op.create_index('ix_auth_password_reset_requests_user_id', 'auth_password_reset_requests', ['user_id'])

    op.create_table(
        'auth_security_events',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=True),
        sa.Column('normalized_username', sa.String(length=50), nullable=False),
        sa.Column('ip_address', sa.String(length=45), nullable=True),
        sa.Column('user_agent_summary', sa.String(length=255), nullable=True),
        sa.Column('event_type', sa.String(length=50), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_auth_security_events_created_at', 'auth_security_events', ['created_at'])
    op.create_index('ix_auth_security_events_event_type', 'auth_security_events', ['event_type'])
    op.create_index('ix_auth_security_events_username', 'auth_security_events', ['normalized_username'])
    op.create_index('ix_auth_security_events_user_id', 'auth_security_events', ['user_id'])


def downgrade():
    op.drop_index('ix_auth_security_events_user_id', table_name='auth_security_events')
    op.drop_index('ix_auth_security_events_username', table_name='auth_security_events')
    op.drop_index('ix_auth_security_events_event_type', table_name='auth_security_events')
    op.drop_index('ix_auth_security_events_created_at', table_name='auth_security_events')
    op.drop_table('auth_security_events')

    op.drop_index('ix_auth_password_reset_requests_user_id', table_name='auth_password_reset_requests')
    op.drop_index('ix_auth_password_reset_requests_username', table_name='auth_password_reset_requests')
    op.drop_index('ix_auth_password_reset_requests_requested_at', table_name='auth_password_reset_requests')
    op.drop_index('ix_auth_password_reset_requests_status', table_name='auth_password_reset_requests')
    op.drop_table('auth_password_reset_requests')

    op.drop_index('ix_auth_login_state_user_id', table_name='auth_login_state')
    op.drop_table('auth_login_state')
