"""Identify scope structures before a Packing List exists, without new hours."""
from alembic import op
import sqlalchemy as sa

revision = '20261001_0082'
down_revision = '20261001_0081'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('tramos_tareo_estructuras',
        sa.Column('tramo_id', sa.Integer(), sa.ForeignKey('tramos_tareo_produccion.id', ondelete='RESTRICT'), primary_key=True),
        sa.Column('estructura_id', sa.Integer(), sa.ForeignKey('ot_estructuras.id', ondelete='RESTRICT'), primary_key=True),
        sa.Column('contexto', sa.JSON(), nullable=False))
    op.create_index('ix_tramos_tareo_estructuras_estructura', 'tramos_tareo_estructuras', ['estructura_id'])


def downgrade():
    if op.get_bind().execute(sa.text('SELECT COUNT(*) FROM tramos_tareo_estructuras')).scalar():
        raise RuntimeError('Hay horas relacionadas con Alcance; conserva sus relaciones e historial.')
    op.drop_table('tramos_tareo_estructuras')
