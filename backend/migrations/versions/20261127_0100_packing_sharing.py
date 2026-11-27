"""Add packing links, dated Drive reports and provenance for link writes."""
from alembic import op
import sqlalchemy as sa

revision = '20261127_0100'
down_revision = '20261125_0099'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('packing_progress_links',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('pl_id', sa.Integer(), sa.ForeignKey('packing_progress.pl_id', ondelete='RESTRICT'), nullable=False),
        sa.Column('token_digest', sa.String(64), nullable=False, unique=True),
        sa.Column('mode', sa.String(10), nullable=False),
        sa.Column('label', sa.String(100), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('created_by', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('revoked_at', sa.DateTime()),
        sa.CheckConstraint("mode IN ('plant', 'view')", name='ck_packing_progress_link_mode'))
    op.create_index('ix_packing_progress_links_pl_id', 'packing_progress_links', ['pl_id'])
    op.create_table('packing_progress_photo_reports',
        sa.Column('pl_id', sa.Integer(), sa.ForeignKey('packing_progress.pl_id', ondelete='RESTRICT'), primary_key=True),
        sa.Column('report_date', sa.Date(), primary_key=True),
        sa.Column('url', sa.String(2048), nullable=False))
    with op.batch_alter_table('packing_progress_events') as batch:
        batch.alter_column('actor_id', existing_type=sa.Integer(), nullable=True)
        batch.add_column(sa.Column('share_link_id', sa.Integer()))
        batch.create_foreign_key('fk_packing_progress_event_link', 'packing_progress_links', ['share_link_id'], ['id'], ondelete='RESTRICT')
        batch.create_check_constraint('ck_packing_progress_actor', '(actor_id IS NULL) <> (share_link_id IS NULL)')
    op.add_column('packing_source_files', sa.Column('scope', sa.JSON()))


def downgrade():
    for table, condition in [('packing_progress_links', ''), ('packing_progress_photo_reports', ''),
                             ('packing_source_files', ' WHERE scope IS NOT NULL')]:
        if op.get_bind().execute(sa.text(f'SELECT count(*) FROM {table}{condition}')).scalar():
            raise RuntimeError('No se puede retirar la función con enlaces, reportes o alcances registrados.')
    op.drop_column('packing_source_files', 'scope')
    with op.batch_alter_table('packing_progress_events') as batch:
        batch.drop_constraint('ck_packing_progress_actor', type_='check')
        batch.drop_constraint('fk_packing_progress_event_link', type_='foreignkey')
        batch.drop_column('share_link_id')
        batch.alter_column('actor_id', existing_type=sa.Integer(), nullable=False)
    op.drop_table('packing_progress_photo_reports')
    op.drop_table('packing_progress_links')
