"""Explicit OT assignment for material photos; retain daily originals.

Revision ID: 20261005_0089
Revises: 20261005_0088
"""
from alembic import op
import sqlalchemy as sa
from utils.migration_introspection import has_table

revision = '20261005_0089'
down_revision = '20261005_0088'
branch_labels = None
depends_on = None


def upgrade():
    if not has_table(op.get_bind(), 'destino_material_fotografia_bandeja'):
        op.create_table('destino_material_fotografia_bandeja',
            sa.Column('foto_id', sa.Integer(), sa.ForeignKey('bandeja_fotografias.id', ondelete='CASCADE'), primary_key=True),
            sa.Column('ot_id', sa.Integer(), sa.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'), nullable=False),
        )


def downgrade():
    if has_table(op.get_bind(), 'destino_material_fotografia_bandeja'):
        if op.get_bind().execute(sa.text('SELECT COUNT(*) FROM destino_material_fotografia_bandeja')).scalar():
            raise RuntimeError('No se puede borrar la asignación de OT de las fotografías de material.')
        op.drop_table('destino_material_fotografia_bandeja')
