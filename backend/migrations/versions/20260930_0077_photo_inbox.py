"""Worker-tagged photo inbox; no historical photos or tareo are inferred."""
from alembic import op
import sqlalchemy as sa

revision = '20260930_0077'
down_revision = '20260930_0076'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('bandeja_fotografias',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('token', sa.String(36), nullable=False, unique=True),
        sa.Column('sha256', sa.String(64), nullable=False, unique=True),
        sa.Column('nombre', sa.String(255), nullable=False),
        sa.Column('mime_type', sa.String(40), nullable=False),
        sa.Column('captura', sa.DateTime()),
        sa.Column('origen_captura', sa.String(24), nullable=False),
        sa.Column('drive_file_id', sa.String(150), unique=True),
        sa.Column('drive_parent_id', sa.String(150)),
        sa.Column('almacenada', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('revisar_pendiente', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('estado', sa.String(24), nullable=False),
        sa.Column('motivo', sa.Text()),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('ot_id', sa.Integer(), sa.ForeignKey('catalogo_ot.item', ondelete='RESTRICT')),
        sa.Column('proceso_id', sa.Integer(), sa.ForeignKey('procesos_produccion.id', ondelete='RESTRICT')),
        sa.Column('foto_publicada_id', sa.Integer(), sa.ForeignKey('fotos_seguimiento.id', ondelete='SET NULL'), unique=True),
        sa.Column('tramos', sa.JSON(), nullable=False),
        sa.Column('subido_por_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL')),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
        sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False),
        sa.CheckConstraint('version > 0', name='ck_bandeja_foto_version'))
    op.create_index('ix_bandeja_fotos_captura', 'bandeja_fotografias', ['captura'])
    op.create_index('ix_bandeja_fotos_estado', 'bandeja_fotografias', ['estado'])
    op.create_table('personal_fotografia_bandeja',
        sa.Column('foto_id', sa.Integer(), sa.ForeignKey('bandeja_fotografias.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('personal_id', sa.Integer(), sa.ForeignKey('personal_produccion.id', ondelete='RESTRICT'), primary_key=True))
    op.create_table('cambios_fotografia_bandeja',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('foto_id', sa.Integer(), sa.ForeignKey('bandeja_fotografias.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('actor_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL')),
        sa.Column('evento', sa.String(40), nullable=False),
        sa.Column('antes', sa.JSON()), sa.Column('despues', sa.JSON(), nullable=False),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False))
    op.create_index('ix_cambios_fotografia_bandeja_foto_id', 'cambios_fotografia_bandeja', ['foto_id'])


def downgrade():
    connection = op.get_bind()
    for table in ('bandeja_fotografias', 'cambios_fotografia_bandeja'):
        if connection.execute(sa.text(f'SELECT 1 FROM {table} LIMIT 1')).scalar() is not None:
            raise RuntimeError('Conserva primero las fotografías de bandeja y su historial.')
    op.drop_table('cambios_fotografia_bandeja')
    op.drop_table('personal_fotografia_bandeja')
    op.drop_table('bandeja_fotografias')
