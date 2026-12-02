"""Segundo factor TOTP para las cuentas (TSM-SEC-004).

Revision ID: 20261202_0107
Revises: 20261201_0106

Sólo crea la tabla ``auth_mfa_factors``; no toca usuarios ni datos. Nadie
queda obligado a usar el segundo factor hasta que se active
MFA_REQUIRED_FOR_ADMINS.
"""
from alembic import op
import sqlalchemy as sa

revision = '20261202_0107'
down_revision = '20261201_0106'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'auth_mfa_factors',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='CASCADE'), nullable=False),
        sa.Column('secret', sa.String(length=64), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('confirmed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_used_step', sa.BigInteger(), nullable=True),
        sa.Column('failed_attempts', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('locked_until', sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint('user_id', name='uq_auth_mfa_factors_user_id'),
    )


def downgrade():
    op.drop_table('auth_mfa_factors')
