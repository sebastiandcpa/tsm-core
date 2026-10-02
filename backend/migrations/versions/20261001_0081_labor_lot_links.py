"""Optionally identify the lot worked in a declared interval."""
from alembic import op
import sqlalchemy as sa

revision = '20261001_0081'
down_revision = '20261001_0080'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('tramos_tareo_lotes',
        sa.Column('tramo_id', sa.Integer(), sa.ForeignKey('tramos_tareo_produccion.id', ondelete='RESTRICT'), primary_key=True),
        sa.Column('packing_list_id', sa.Integer(), sa.ForeignKey('packing_lists.id', ondelete='RESTRICT'), nullable=False))
    op.create_index('ix_tramos_tareo_lotes_pl', 'tramos_tareo_lotes', ['packing_list_id'])


def downgrade():
    if op.get_bind().execute(sa.text('SELECT COUNT(*) FROM tramos_tareo_lotes')).scalar():
        raise RuntimeError('Hay horas vinculadas a lotes; conserva sus relaciones e historial.')
    op.drop_table('tramos_tareo_lotes')
