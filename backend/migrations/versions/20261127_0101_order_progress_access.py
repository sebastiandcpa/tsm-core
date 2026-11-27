"""Gate customer progress at the work-order level and retain its login audit."""
from alembic import op
import sqlalchemy as sa

revision = '20261127_0101'
down_revision = '20261127_0100'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('order_progress_links',
        sa.Column('ot_id', sa.Integer(), sa.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'), primary_key=True),
        sa.Column('nonce', sa.String(43), nullable=False),
        sa.Column('names', sa.JSON(), nullable=False),
        sa.Column('created_by', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('revoked_at', sa.DateTime()))
    op.create_table('order_progress_sessions',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('ot_id', sa.Integer(), sa.ForeignKey('order_progress_links.ot_id', ondelete='RESTRICT'), nullable=False),
        sa.Column('token_digest', sa.String(64), nullable=False, unique=True),
        sa.Column('link_nonce', sa.String(43), nullable=False),
        sa.Column('name_key', sa.String(200), nullable=False),
        sa.Column('name', sa.String(120), nullable=False),
        sa.Column('ip', sa.String(45)),
        sa.Column('user_agent', sa.String(400), nullable=False),
        sa.Column('started_at', sa.DateTime(), nullable=False),
        sa.Column('expires_at', sa.DateTime(), nullable=False),
        sa.Column('ended_at', sa.DateTime()))
    op.create_index('ix_order_progress_sessions_order_start', 'order_progress_sessions', ['ot_id', 'started_at'])


def downgrade():
    if op.get_bind().execute(sa.text('SELECT count(*) FROM order_progress_links')).scalar():
        raise RuntimeError('Hay enlaces de OT y registros de acceso que deben conservarse.')
    op.drop_table('order_progress_sessions')
    op.drop_table('order_progress_links')
