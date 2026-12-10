"""Correo de la cuenta y códigos para recuperar la contraseña.

Revision ID: 20261210_0109
Revises: 20261203_0108

Sólo agrega dos tablas de autenticación; no toca ``usuarios`` ni datos.
Mientras no haya cuenta de correo configurada (CORREO_USUARIO/CORREO_CLAVE),
el ingreso sigue ofreciendo la solicitud al administrador.
"""
from alembic import op
import sqlalchemy as sa

revision = '20261210_0109'
down_revision = '20261203_0108'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'auth_user_emails',
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('email', sa.String(length=120), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('email', name='uq_auth_user_emails_email'),
    )
    op.create_table(
        'auth_password_reset_codes',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='CASCADE'), nullable=False),
        sa.Column('code_hash', sa.String(length=255), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('attempts', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('used_at', sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index('ix_auth_password_reset_codes_user_id', 'auth_password_reset_codes', ['user_id'])


def downgrade():
    op.drop_index('ix_auth_password_reset_codes_user_id', table_name='auth_password_reset_codes')
    op.drop_table('auth_password_reset_codes')
    op.drop_table('auth_user_emails')
