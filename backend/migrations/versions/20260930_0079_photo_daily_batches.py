"""Daily photo folders and explicit batch delivery; preserve prior publications."""
from alembic import op
import sqlalchemy as sa

revision = '20260930_0079'
down_revision = '20260930_0077'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('bandeja_fotografias', sa.Column('dia_carpeta', sa.Date()))
    op.add_column('bandeja_fotografias', sa.Column('carpeta_origen_id', sa.String(150)))
    op.add_column('bandeja_fotografias', sa.Column('envio_autorizado', sa.Boolean(), nullable=False, server_default=sa.true()))
    op.create_index('ix_bandeja_fotos_dia', 'bandeja_fotografias', ['dia_carpeta'])


def downgrade():
    connection = op.get_bind()
    if connection.execute(sa.text('SELECT COUNT(*) FROM bandeja_fotografias WHERE dia_carpeta IS NOT NULL OR envio_autorizado = false')).scalar():
        raise RuntimeError('La galería tiene días o envíos pendientes; conserva su historial.')
    op.drop_index('ix_bandeja_fotos_dia', table_name='bandeja_fotografias')
    for name in ('envio_autorizado', 'carpeta_origen_id', 'dia_carpeta'):
        op.drop_column('bandeja_fotografias', name)
