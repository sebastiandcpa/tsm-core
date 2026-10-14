"""Labor source sheets and reviewed drafts, outside official accounting.

Revision ID: 20261009_0092
Revises: 20261006_0091
"""
from alembic import op
import sqlalchemy as sa
from utils.migration_introspection import has_table

revision = '20261009_0092'
down_revision = '20261006_0091'
branch_labels = None
depends_on = None


def upgrade():
    if not has_table(op.get_bind(), 'hojas_tareo'):
        op.create_table('hojas_tareo',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('fecha_trabajo', sa.Date(), nullable=False),
            sa.Column('sha256', sa.String(64), nullable=False),
            sa.Column('nombre', sa.String(200), nullable=False),
            sa.Column('mime_type', sa.String(40), nullable=False),
            sa.Column('original', sa.LargeBinary(), nullable=False),
            sa.Column('tamano', sa.Integer(), nullable=False),
            sa.Column('origen', sa.String(20), nullable=False),
            sa.Column('remitente_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL')),
            sa.Column('estado', sa.String(24), nullable=False),
            sa.Column('borrador', sa.JSON(), nullable=False),
            sa.Column('version', sa.Integer(), nullable=False),
            sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
            sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False),
            sa.UniqueConstraint('fecha_trabajo', 'sha256', name='uq_hoja_tareo_fecha_archivo'),
            sa.CheckConstraint('version > 0', name='ck_hoja_tareo_version'),
            sa.CheckConstraint("estado IN ('RECIBIDA', 'BORRADOR', 'CON_OBSERVACIONES')", name='ck_hoja_tareo_estado'))
        op.create_index('ix_hojas_tareo_fecha', 'hojas_tareo', ['fecha_trabajo', 'id'])
    if not has_table(op.get_bind(), 'revisiones_hoja_tareo'):
        op.create_table('revisiones_hoja_tareo',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('hoja_id', sa.Integer(), sa.ForeignKey('hojas_tareo.id', ondelete='RESTRICT'), nullable=False),
            sa.Column('version', sa.Integer(), nullable=False),
            sa.Column('actor_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL')),
            sa.Column('motivo', sa.String(1000), nullable=False),
            sa.Column('antes', sa.JSON()),
            sa.Column('despues', sa.JSON(), nullable=False),
            sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
            sa.UniqueConstraint('hoja_id', 'version', name='uq_revision_hoja_tareo'))


def downgrade():
    for table in ('revisiones_hoja_tareo', 'hojas_tareo'):
        if has_table(op.get_bind(), table) and op.get_bind().execute(sa.text(f'SELECT COUNT(*) FROM {table}')).scalar():
            raise RuntimeError('No se puede perder el historial ni los originales de hojas de tareo.')
    for table in ('revisiones_hoja_tareo', 'hojas_tareo'):
        if has_table(op.get_bind(), table):
            op.drop_table(table)
