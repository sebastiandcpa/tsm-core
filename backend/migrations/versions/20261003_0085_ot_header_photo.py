"""Administrative OT header photo in an additive side table.

Revision ID: 20261003_0085
Revises: 20261002_0084
"""

from alembic import op
import sqlalchemy as sa
from utils.migration_introspection import has_table

revision = '20261003_0085'
down_revision = '20261002_0084'
branch_labels = None
depends_on = None


def upgrade():
    if has_table(op.get_bind(), 'ot_foto_cabecera'):
        return
    op.create_table(
        'ot_foto_cabecera',
        sa.Column('ot_id', sa.Integer(), sa.ForeignKey('catalogo_ot.item', ondelete='CASCADE'), primary_key=True),
        sa.Column('kind', sa.String(20), nullable=False),
        sa.Column('name', sa.String(240), nullable=False),
        sa.Column('mime_type', sa.String(30)),
        sa.Column('size', sa.Integer()),
        sa.Column('content', sa.LargeBinary()),
        sa.Column('x', sa.Integer(), nullable=False),
        sa.Column('y', sa.Integer(), nullable=False),
        sa.Column('zoom', sa.Integer(), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('updated_by_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL')),
        sa.Column('updated_by', sa.String(160)),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("kind IN ('photo', 'illustration', 'none')", name='ck_ot_cover_kind'),
        sa.CheckConstraint('x >= 0 AND x <= 100 AND y >= 0 AND y <= 100', name='ck_ot_cover_position'),
        sa.CheckConstraint('zoom >= 100 AND zoom <= 160', name='ck_ot_cover_zoom'),
        sa.CheckConstraint('version >= 1', name='ck_ot_cover_version'),
    )


def downgrade():
    if has_table(op.get_bind(), 'ot_foto_cabecera'):
        op.drop_table('ot_foto_cabecera')
