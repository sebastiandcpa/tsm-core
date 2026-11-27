"""Persist exclusive packing distribution and original Excel sources."""
from alembic import op
import sqlalchemy as sa

revision = '20261125_0099'
down_revision = '20261020_0098'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('packing_progress',
        sa.Column('pl_id', sa.Integer(), sa.ForeignKey('packing_lists.id', ondelete='RESTRICT'), primary_key=True),
        sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('packing_version', sa.Integer(), nullable=False),
        sa.Column('rows', sa.JSON(), nullable=False),
        sa.Column('client', sa.String(250), nullable=False),
        sa.CheckConstraint('version > 0', name='ck_packing_progress_version'))
    op.create_table('packing_progress_events',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('pl_id', sa.Integer(), sa.ForeignKey('packing_lists.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('retry_key', sa.String(100), nullable=False),
        sa.Column('fingerprint', sa.String(64), nullable=False),
        sa.Column('kind', sa.String(30), nullable=False),
        sa.Column('effective_date', sa.Date(), nullable=False),
        sa.Column('registered_at', sa.DateTime(), nullable=False),
        sa.Column('actor_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('actor_name', sa.String(160), nullable=False),
        sa.Column('observation', sa.Text(), nullable=False),
        sa.Column('before', sa.JSON()), sa.Column('after', sa.JSON(), nullable=False),
        sa.UniqueConstraint('pl_id', 'retry_key', name='uq_packing_progress_retry'),
        sa.UniqueConstraint('pl_id', 'version', name='uq_packing_progress_event_version'))
    op.create_index('ix_packing_progress_history', 'packing_progress_events', ['pl_id', 'effective_date', 'version'])
    op.create_table('packing_source_files',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('pl_id', sa.Integer(), sa.ForeignKey('packing_lists.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('packing_version', sa.Integer(), nullable=False),
        sa.Column('filename', sa.String(255), nullable=False),
        sa.Column('sha256', sa.String(64), nullable=False),
        sa.Column('content', sa.LargeBinary(), nullable=False),
        sa.Column('imported_rows', sa.JSON(), nullable=False),
        sa.Column('corrections', sa.JSON(), nullable=False),
        sa.Column('actor_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('registered_at', sa.DateTime(), nullable=False))
    op.create_index('ix_packing_source_files_pl_id', 'packing_source_files', ['pl_id'])


def downgrade():
    for table in ('packing_progress', 'packing_source_files'):
        if op.get_bind().execute(sa.text(f'SELECT count(*) FROM {table}')).scalar():
            raise RuntimeError('No se puede retirar Avance con controles o archivos registrados.')
    op.drop_table('packing_source_files')
    op.drop_table('packing_progress_events')
    op.drop_table('packing_progress')
