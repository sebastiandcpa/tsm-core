"""Allow an explicit OT and process while labor declarations are unavailable."""
from alembic import op
import sqlalchemy as sa
from utils.migration_introspection import has_table

revision = '20261019_0097'
down_revision = '20261017_0096'
branch_labels = None
depends_on = None


def upgrade():
    if not has_table(op.get_bind(), 'destino_manual_fotografia_bandeja'):
        op.create_table('destino_manual_fotografia_bandeja',
            sa.Column('foto_id', sa.Integer(), sa.ForeignKey('bandeja_fotografias.id', ondelete='CASCADE'), primary_key=True),
            sa.Column('ot_id', sa.Integer(), sa.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'), nullable=False),
            sa.Column('proceso_id', sa.Integer(), sa.ForeignKey('procesos_produccion.id', ondelete='RESTRICT'), nullable=False),
        )


def downgrade():
    if has_table(op.get_bind(), 'destino_manual_fotografia_bandeja'):
        if op.get_bind().execute(sa.text('SELECT COUNT(*) FROM destino_manual_fotografia_bandeja')).scalar():
            raise RuntimeError('No se pueden borrar las asignaciones manuales de las fotografías.')
        op.drop_table('destino_manual_fotografia_bandeja')
