"""Source Excel workbooks and separate historical labor ledger.

Revision ID: 20261009_0093
Revises: 20261009_0092
"""
from alembic import op
import sqlalchemy as sa
from utils.migration_introspection import has_table

revision = '20261009_0093'
down_revision = '20261009_0092'
branch_labels = None
depends_on = None


def upgrade():
    if not has_table(op.get_bind(), 'archivos_historico_tareo'):
        op.create_table('archivos_historico_tareo',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('sha256', sa.String(64), nullable=False, unique=True),
            sa.Column('nombre', sa.String(200), nullable=False),
            sa.Column('original', sa.LargeBinary(), nullable=False),
            sa.Column('tamano', sa.Integer(), nullable=False),
            sa.Column('hojas', sa.JSON(), nullable=False),
            sa.Column('creado_por_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL')),
            sa.Column('fecha_creacion', sa.DateTime(), nullable=False))
    if not has_table(op.get_bind(), 'lotes_historico_tareo'):
        op.create_table('lotes_historico_tareo',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('archivo_id', sa.Integer(), sa.ForeignKey('archivos_historico_tareo.id', ondelete='RESTRICT'), nullable=False),
            sa.Column('hoja', sa.String(100), nullable=False),
            sa.Column('configuracion', sa.JSON(), nullable=False),
            sa.Column('resumen', sa.JSON(), nullable=False),
            sa.Column('huella_revision', sa.String(64), nullable=False),
            sa.Column('estado', sa.String(16), nullable=False),
            sa.Column('version', sa.Integer(), nullable=False),
            sa.Column('auditoria', sa.JSON(), nullable=False),
            sa.Column('creado_por_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL')),
            sa.Column('confirmado_por_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL')),
            sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
            sa.Column('fecha_confirmacion', sa.DateTime()),
            sa.UniqueConstraint('archivo_id', 'hoja', name='uq_lote_historico_archivo_hoja'),
            sa.CheckConstraint("estado IN ('BORRADOR','IMPORTADO','REVERTIDO')", name='ck_lote_historico_estado'),
            sa.CheckConstraint('version > 0', name='ck_lote_historico_version'))
    if not has_table(op.get_bind(), 'filas_historico_tareo'):
        op.create_table('filas_historico_tareo',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('lote_id', sa.Integer(), sa.ForeignKey('lotes_historico_tareo.id', ondelete='RESTRICT'), nullable=False),
            sa.Column('fila_origen', sa.Integer(), nullable=False),
            sa.Column('original', sa.JSON(), nullable=False),
            sa.Column('datos_origen', sa.JSON(), nullable=False),
            sa.Column('estado', sa.String(16), nullable=False),
            sa.Column('pendientes', sa.JSON(), nullable=False),
            sa.Column('advertencias', sa.JSON(), nullable=False),
            sa.Column('firma', sa.String(64), nullable=False),
            sa.Column('fecha_trabajo', sa.Date()),
            sa.Column('personal_id', sa.Integer(), sa.ForeignKey('personal_produccion.id', ondelete='RESTRICT')),
            sa.Column('ot_id', sa.Integer(), sa.ForeignKey('catalogo_ot.item', ondelete='RESTRICT')),
            sa.Column('centro_costo', sa.String(20)),
            sa.Column('proceso_id', sa.Integer(), sa.ForeignKey('procesos_produccion.id', ondelete='RESTRICT')),
            sa.Column('tipo_hora', sa.String(12)), sa.Column('horas', sa.Numeric(12, 3)),
            sa.Column('importe', sa.Numeric(16, 2)), sa.Column('moneda', sa.String(3)),
            sa.UniqueConstraint('lote_id', 'fila_origen', name='uq_fila_historico_origen'),
            sa.CheckConstraint("estado IN ('LISTA','PENDIENTE','IMPORTADA')", name='ck_fila_historico_estado'))
        op.create_index('ix_historico_tareo_firma', 'filas_historico_tareo', ['firma'])
        op.create_index('ix_historico_tareo_ot_fecha', 'filas_historico_tareo', ['ot_id', 'fecha_trabajo'])


def downgrade():
    tables = ('filas_historico_tareo', 'lotes_historico_tareo', 'archivos_historico_tareo')
    for table in tables:
        if has_table(op.get_bind(), table) and op.get_bind().execute(sa.text(f'SELECT COUNT(*) FROM {table}')).scalar():
            raise RuntimeError('No se pueden perder los originales ni el histórico de tareo.')
    for table in tables:
        if has_table(op.get_bind(), table):
            op.drop_table(table)
