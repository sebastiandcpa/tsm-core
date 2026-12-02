"""Participación del personal por código del packing list.

Revision ID: 20261203_0108
Revises: 20261202_0107

Sólo crea la tabla ``participaciones_avance``; no toca datos existentes.
Registra quién trabajó en un código un día y en cuántas piezas. No es tareo
ni mueve el avance.
"""
from alembic import op
import sqlalchemy as sa

revision = '20261203_0108'
down_revision = '20261202_0107'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'participaciones_avance',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('pl_id', sa.Integer(), sa.ForeignKey('packing_lists.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('componente_id', sa.Integer(), sa.ForeignKey('componentes_ot.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('personal_id', sa.Integer(), sa.ForeignKey('personal_produccion.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('work_date', sa.Date(), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.Column('registered_at', sa.DateTime(), nullable=False),
        sa.Column('registered_by', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('voided_at', sa.DateTime(), nullable=True),
        sa.Column('voided_by', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=True),
        sa.CheckConstraint('quantity > 0', name='ck_participaciones_avance_quantity'),
    )
    op.create_index('ix_participaciones_avance_pl_fecha', 'participaciones_avance', ['pl_id', 'work_date'])
    op.create_index('uq_participaciones_avance_vigente', 'participaciones_avance',
                    ['componente_id', 'personal_id', 'work_date'], unique=True,
                    postgresql_where=sa.text('voided_at IS NULL'), sqlite_where=sa.text('voided_at IS NULL'))


def downgrade():
    op.drop_index('uq_participaciones_avance_vigente', table_name='participaciones_avance')
    op.drop_index('ix_participaciones_avance_pl_fecha', table_name='participaciones_avance')
    op.drop_table('participaciones_avance')
