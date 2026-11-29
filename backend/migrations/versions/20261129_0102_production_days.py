"""Persist work-order drafts and confirmed daily production cuts."""
from alembic import op
import sqlalchemy as sa

revision = '20261129_0102'
down_revision = '20261127_0101'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'production_days',
        sa.Column('ot_id', sa.Integer(), sa.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'), primary_key=True),
        sa.Column('work_date', sa.Date(), primary_key=True),
        sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('drafts', sa.JSON(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.Column('closed_at', sa.DateTime()),
        sa.Column('closed_by', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='RESTRICT')),
    )


def downgrade():
    if op.get_bind().execute(sa.text('SELECT count(*) FROM production_days')).scalar():
        raise RuntimeError('Hay borradores y cierres de producción que deben conservarse.')
    op.drop_table('production_days')
