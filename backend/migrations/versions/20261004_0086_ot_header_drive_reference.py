"""Reference an existing OT Drive photograph without duplicating its bytes.

Revision ID: 20261004_0086
Revises: 20261003_0085
"""
from alembic import op
import sqlalchemy as sa
from utils.migration_introspection import has_column

revision = '20261004_0086'
down_revision = '20261003_0085'
branch_labels = None
depends_on = None


def upgrade():
    if not has_column(op.get_bind(), 'ot_foto_cabecera', 'drive_file_id'):
        op.add_column('ot_foto_cabecera', sa.Column('drive_file_id', sa.String(200), nullable=True))


def downgrade():
    if has_column(op.get_bind(), 'ot_foto_cabecera', 'drive_file_id'):
        op.drop_column('ot_foto_cabecera', 'drive_file_id')
