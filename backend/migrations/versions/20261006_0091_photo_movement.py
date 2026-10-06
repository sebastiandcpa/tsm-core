"""Reviewed movement and recognition of daily backups.

Revision ID: 20261006_0091
Revises: 20261005_0090
"""
from alembic import op
import sqlalchemy as sa
from utils.migration_introspection import has_table

revision = '20261006_0091'
down_revision = '20261005_0090'
branch_labels = None
depends_on = None


def upgrade():
    if not has_table(op.get_bind(), 'envio_fotografia_bandeja'):
        op.create_table('envio_fotografia_bandeja',
            sa.Column('foto_id', sa.Integer(), sa.ForeignKey('bandeja_fotografias.id', ondelete='CASCADE'), primary_key=True),
            sa.Column('modo', sa.String(16), nullable=False),
            sa.CheckConstraint("modo IN ('copia', 'movimiento')", name='ck_envio_foto_modo'))
    if not has_table(op.get_bind(), 'respaldo_diario_fotografia'):
        op.create_table('respaldo_diario_fotografia',
            sa.Column('drive_file_id', sa.String(150), primary_key=True),
            sa.Column('foto_id', sa.Integer(), sa.ForeignKey('bandeja_fotografias.id', ondelete='RESTRICT'), nullable=False),
            sa.Column('carpeta_id', sa.String(150), nullable=False),
            sa.Column('md5', sa.String(32), nullable=False))


def downgrade():
    for name in ('respaldo_diario_fotografia', 'envio_fotografia_bandeja'):
        if has_table(op.get_bind(), name) and op.get_bind().execute(sa.text(f'SELECT COUNT(*) FROM {name}')).scalar():
            raise RuntimeError('No se puede perder el registro de movimientos o respaldos de fotografías.')
    for name in ('respaldo_diario_fotografia', 'envio_fotografia_bandeja'):
        if has_table(op.get_bind(), name):
            op.drop_table(name)
