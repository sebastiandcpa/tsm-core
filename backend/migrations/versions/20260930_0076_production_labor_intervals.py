"""Declared tareo intervals and retry-safe operations, preserving existing hours.

Revision ID: 20260930_0076
Revises: 20260929_0075
"""
from alembic import op
import sqlalchemy as sa

revision = '20260930_0076'
down_revision = '20260930_0078'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('fotos_seguimiento', sa.Column('origen_captura', sa.String(24), nullable=True))
    op.create_table(
        'operaciones_tareo_produccion',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('clave', sa.String(100), nullable=False, unique=True),
        sa.Column('huella', sa.String(64), nullable=False),
        sa.Column('actor_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL')),
        sa.Column('resultado', sa.JSON(), nullable=False),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
    )
    op.create_table(
        'tramos_tareo_produccion',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('personal_id', sa.Integer(), sa.ForeignKey('personal_produccion.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('fecha_trabajo', sa.Date(), nullable=False),
        sa.Column('inicio', sa.DateTime(), nullable=False),
        sa.Column('fin', sa.DateTime(), nullable=False),
        sa.Column('ot_id', sa.Integer(), sa.ForeignKey('catalogo_ot.item', ondelete='RESTRICT')),
        sa.Column('proceso_id', sa.Integer(), sa.ForeignKey('procesos_produccion.id', ondelete='RESTRICT')),
        sa.Column('centro_costo', sa.String(20)),
        sa.Column('horas', sa.Numeric(10, 3), nullable=False),
        sa.Column('tipo_hora', sa.String(12)),
        sa.Column('nota', sa.Text()),
        sa.Column('activo', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('creado_por_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL')),
        sa.Column('modificado_por_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL')),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
        sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False),
        sa.CheckConstraint('fin > inicio', name='ck_tramo_tareo_periodo'),
        sa.CheckConstraint('horas > 0', name='ck_tramo_tareo_horas'),
        sa.CheckConstraint('version > 0', name='ck_tramo_tareo_version'),
        sa.CheckConstraint(
            '(ot_id IS NOT NULL AND proceso_id IS NOT NULL AND centro_costo IS NULL) '
            'OR (ot_id IS NULL AND proceso_id IS NULL AND centro_costo IS NOT NULL)',
            name='ck_tramo_tareo_destino',
        ),
    )
    op.create_index('ix_tramos_tareo_personal_periodo', 'tramos_tareo_produccion', ['personal_id', 'inicio', 'fin'])
    op.create_index('ix_tramos_tareo_fecha', 'tramos_tareo_produccion', ['fecha_trabajo', 'activo'])
    op.create_table(
        'imputaciones_tramo_tareo',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('tramo_id', sa.Integer(), sa.ForeignKey('tramos_tareo_produccion.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('registro_id', sa.Integer(), sa.ForeignKey('registros_tareo_produccion.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('horas', sa.Numeric(10, 3), nullable=False),
        sa.Column('activo', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.CheckConstraint('horas > 0', name='ck_imputacion_tramo_horas'),
    )
    op.create_index('ix_imputaciones_tramo_registro', 'imputaciones_tramo_tareo', ['registro_id', 'activo'])
    op.create_table(
        'cambios_tramo_tareo',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('tramo_id', sa.Integer(), sa.ForeignKey('tramos_tareo_produccion.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('actor_id', sa.Integer(), sa.ForeignKey('usuarios.id', ondelete='SET NULL')),
        sa.Column('antes', sa.JSON()), sa.Column('despues', sa.JSON(), nullable=False),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
    )
    op.create_index('ix_cambios_tramo_tareo_tramo_id', 'cambios_tramo_tareo', ['tramo_id'])


def downgrade():
    # No historical interval/operation data may be silently discarded.
    connection = op.get_bind()
    if connection.execute(sa.text('SELECT 1 FROM fotos_seguimiento WHERE origen_captura IS NOT NULL LIMIT 1')).scalar() is not None:
        raise RuntimeError('La reversión requiere conservar primero la procedencia de las fechas de captura.')
    for table in ('operaciones_tareo_produccion', 'tramos_tareo_produccion', 'imputaciones_tramo_tareo', 'cambios_tramo_tareo'):
        if connection.execute(sa.text(f'SELECT 1 FROM {table} LIMIT 1')).scalar() is not None:
            raise RuntimeError('La reversión requiere conservar primero el historial de tramos y operaciones de tareo.')
    op.drop_table('cambios_tramo_tareo')
    op.drop_table('imputaciones_tramo_tareo')
    op.drop_table('tramos_tareo_produccion')
    op.drop_table('operaciones_tareo_produccion')
    op.drop_column('fotos_seguimiento', 'origen_captura')
