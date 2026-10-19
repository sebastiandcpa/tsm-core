"""Optional simple production; existing orders keep detailed tracking."""
from alembic import op
import sqlalchemy as sa

revision = '20261017_0096'
down_revision = '20261014_0095'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('ot_produccion_simple',
        sa.Column('ot_id', sa.Integer(), sa.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'), primary_key=True),
        sa.Column('responsible_id', sa.Integer(), sa.ForeignKey('personal_produccion.id', ondelete='RESTRICT')),
        sa.Column('started_on', sa.Date()), sa.Column('finished_on', sa.Date()),
        sa.CheckConstraint('finished_on IS NULL OR (started_on IS NOT NULL AND finished_on >= started_on)', name='ck_simple_period'))
    op.create_table('ot_entregables',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('ot_id', sa.Integer(), sa.ForeignKey('ot_produccion_simple.ot_id', ondelete='RESTRICT'), nullable=False),
        sa.Column('description', sa.String(500), nullable=False), sa.Column('unit', sa.String(30), nullable=False),
        sa.Column('planned', sa.Numeric(14, 3), nullable=False),
        sa.Column('completed', sa.Numeric(14, 3), nullable=False, server_default='0'),
        sa.Column('retired', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.CheckConstraint('planned > 0 AND completed >= 0 AND completed <= planned', name='ck_simple_quantities'),
        sa.CheckConstraint('NOT retired OR completed = 0', name='ck_simple_retired'))
    op.create_index('ix_ot_entregables_ot_id', 'ot_entregables', ['ot_id'])
    op.create_table('ot_produccion_simple_eventos',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('ot_id', sa.Integer(), sa.ForeignKey('ot_produccion_simple.ot_id', ondelete='RESTRICT'), nullable=False),
        sa.Column('command', sa.String(30), nullable=False), sa.Column('retry_key', sa.String(120), nullable=False),
        sa.Column('fingerprint', sa.String(64), nullable=False),
        sa.Column('actor_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('actor_name', sa.String(160), nullable=False), sa.Column('registered_at', sa.DateTime(), nullable=False),
        sa.Column('payload', sa.JSON(), nullable=False),
        sa.UniqueConstraint('ot_id', 'retry_key', name='uq_simple_retry'))
    op.create_index('ix_simple_events_ot', 'ot_produccion_simple_eventos', ['ot_id', 'id'])


def downgrade():
    if op.get_bind().execute(sa.text('SELECT count(*) FROM ot_produccion_simple')).scalar():
        raise RuntimeError('No se puede retirar el seguimiento simple con OT registradas.')
    op.drop_table('ot_produccion_simple_eventos')
    op.drop_table('ot_entregables')
    op.drop_table('ot_produccion_simple')
