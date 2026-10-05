"""Keep daily Drive originals and reserve idempotent OT copies.

Revision ID: 20261005_0088
Revises: 20261004_0087
"""
from alembic import op
import sqlalchemy as sa
from utils.migration_introspection import has_table

revision = '20261005_0088'
down_revision = '20261004_0087'
branch_labels = None
depends_on = None


def upgrade():
    if not has_table(op.get_bind(), 'origen_drive_fotografia_bandeja'):
        op.create_table('origen_drive_fotografia_bandeja',
            sa.Column('foto_id', sa.Integer(), sa.ForeignKey('bandeja_fotografias.id', ondelete='CASCADE'), primary_key=True),
            sa.Column('importada', sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column('md5', sa.String(32)),
            sa.Column('copia_drive_id', sa.String(150), nullable=False, unique=True),
            sa.Column('copia_parent_id', sa.String(150)),
        )


def downgrade():
    if has_table(op.get_bind(), 'origen_drive_fotografia_bandeja'):
        if op.get_bind().execute(sa.text('SELECT COUNT(*) FROM origen_drive_fotografia_bandeja')).scalar():
            raise RuntimeError('No se puede borrar el historial de originales y copias de Drive.')
        op.drop_table('origen_drive_fotografia_bandeja')
