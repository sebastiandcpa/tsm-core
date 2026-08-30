"""V5.2 packing-list lifecycle, import candidates and revisions.

Revision ID: 20260830_0021
Revises: 20260830_0020
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = '20260830_0021'
down_revision = '20260830_0020'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('packing_lists', sa.Column('estado', sa.String(15), nullable=True))
    op.execute("""
        UPDATE packing_lists
        SET estado = CASE WHEN archivado THEN 'ARCHIVADO' ELSE 'ACTIVO' END
    """)
    op.alter_column(
        'packing_lists', 'estado', existing_type=sa.String(15), nullable=False,
        server_default='BORRADOR',
    )
    op.create_check_constraint(
        'ck_packing_lists_estado_v5', 'packing_lists',
        "estado IN ('BORRADOR','ACTIVO','ARCHIVADO')",
    )
    op.create_check_constraint(
        'ck_packing_lists_archivo_estado_v5', 'packing_lists',
        "(estado = 'ARCHIVADO') = (fecha_archivado IS NOT NULL)",
    )
    op.create_index(
        'ix_packing_lists_ot_estado_v5', 'packing_lists',
        ['ot_id', 'estado', 'orden'],
    )

    op.add_column('importaciones_packing_list', sa.Column('estado', sa.String(15), nullable=True))
    op.add_column('importaciones_packing_list', sa.Column('site_detectado', sa.String(150), nullable=True))
    op.add_column('importaciones_packing_list', sa.Column('checksum', sa.String(128), nullable=True))
    op.add_column('importaciones_packing_list', sa.Column('payload_normalizado', postgresql.JSONB(), nullable=True))
    op.add_column('importaciones_packing_list', sa.Column('motivo_rechazo', sa.Text(), nullable=True))
    op.add_column('importaciones_packing_list', sa.Column('fecha_resolucion', sa.DateTime(timezone=True), nullable=True))
    op.execute("""
        UPDATE importaciones_packing_list
        SET estado = 'CONFIRMADA', fecha_resolucion = fecha_creacion
    """)
    op.alter_column(
        'importaciones_packing_list', 'estado', existing_type=sa.String(15),
        nullable=False, server_default='CANDIDATA',
    )
    op.create_check_constraint(
        'ck_importaciones_packing_list_estado_v5',
        'importaciones_packing_list',
        "estado IN ('CANDIDATA','VALIDADA','RECHAZADA','CONFIRMADA','FALLIDA')",
    )
    op.create_check_constraint(
        'ck_importaciones_packing_list_resolucion_v5',
        'importaciones_packing_list',
        "estado NOT IN ('RECHAZADA','CONFIRMADA','FALLIDA') "
        "OR fecha_resolucion IS NOT NULL",
    )

    op.create_table(
        'packing_list_revisions',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('pl_id', sa.Integer(), nullable=False),
        sa.Column('importacion_id', sa.Integer(), nullable=True),
        sa.Column('origen_revision', sa.String(12), nullable=False),
        sa.Column('numero_revision', sa.Integer(), nullable=False),
        sa.Column('estado', sa.String(12), nullable=False),
        sa.Column('confirmada_por_id', sa.Integer(), nullable=True),
        sa.Column('confirmada_por_nombre', sa.String(160), nullable=True),
        sa.Column('fecha_confirmacion', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('now()')),
        sa.Column('superada_por_revision_id', sa.Integer(), nullable=True),
        sa.Column('metadata_json', postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.CheckConstraint("origen_revision IN ('IMPORTACION','MIGRACION','MANUAL')", name='ck_packing_list_revision_origen'),
        sa.CheckConstraint('numero_revision >= 1', name='ck_packing_list_revision_numero'),
        sa.CheckConstraint("estado IN ('ACTIVA','SUPERADA')", name='ck_packing_list_revision_estado'),
        sa.CheckConstraint(
            "(origen_revision = 'IMPORTACION' AND importacion_id IS NOT NULL) OR "
            "origen_revision IN ('MIGRACION','MANUAL')",
            name='ck_packing_list_revision_importacion',
        ),
        sa.ForeignKeyConstraint(['pl_id'], ['packing_lists.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['importacion_id'], ['importaciones_packing_list.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['confirmada_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['superada_por_revision_id'], ['packing_list_revisions.id'], ondelete='RESTRICT'),
        sa.UniqueConstraint('importacion_id', name='uq_packing_list_revision_importacion'),
        sa.UniqueConstraint('pl_id', 'numero_revision', name='uq_packing_list_revision_numero'),
    )
    op.create_index(
        'uq_pl_revision_activa', 'packing_list_revisions', ['pl_id'],
        unique=True, postgresql_where=sa.text("estado = 'ACTIVA'"),
    )
    op.create_index(
        'ix_packing_list_revisions_pl_estado', 'packing_list_revisions',
        ['pl_id', 'estado'],
    )

    op.create_table(
        'packing_list_revision_items',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('revision_id', sa.Integer(), nullable=False),
        sa.Column('linea_numero', sa.Integer(), nullable=False),
        sa.Column('fila_origen', sa.Integer(), nullable=True),
        sa.Column('clave_origen', sa.String(160), nullable=True),
        sa.Column('marca', sa.String(100), nullable=False),
        sa.Column('cantidad', sa.Numeric(14, 3), nullable=False),
        sa.Column('descripcion', sa.Text(), nullable=True),
        sa.Column('categoria', sa.String(20), nullable=False),
        sa.Column('subcategoria', sa.String(80), nullable=True),
        sa.Column('gestionable_almacen', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('unidad', sa.String(20), nullable=False, server_default='UND'),
        sa.Column('ubicacion_referencia', sa.String(255), nullable=True),
        sa.Column('perfil', sa.String(150), nullable=True),
        sa.Column('material', sa.String(150), nullable=True),
        sa.Column('longitud_mm', sa.Numeric(14, 3), nullable=True),
        sa.Column('area_unitaria_m2', sa.Numeric(14, 4), nullable=True),
        sa.Column('area_total_m2', sa.Numeric(14, 4), nullable=True),
        sa.Column('peso_unitario_kg', sa.Numeric(14, 4), nullable=True),
        sa.Column('peso_total_kg', sa.Numeric(14, 4), nullable=True),
        sa.Column('metadata_json', postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.CheckConstraint('linea_numero >= 1', name='ck_revision_item_linea'),
        sa.CheckConstraint('fila_origen IS NULL OR fila_origen >= 0', name='ck_revision_item_fila_origen'),
        sa.CheckConstraint('cantidad >= 0', name='ck_revision_item_cantidad'),
        sa.CheckConstraint("categoria IN ('FABRICACION','PERNERIA','SUMINISTRO','OTRO')", name='ck_revision_item_categoria'),
        sa.CheckConstraint("NOT gestionable_almacen OR categoria IN ('PERNERIA','SUMINISTRO')", name='ck_revision_item_gestionable_almacen'),
        sa.CheckConstraint('peso_unitario_kg IS NULL OR peso_unitario_kg >= 0', name='ck_revision_item_peso_unitario'),
        sa.CheckConstraint('peso_total_kg IS NULL OR peso_total_kg >= 0', name='ck_revision_item_peso_total'),
        sa.ForeignKeyConstraint(['revision_id'], ['packing_list_revisions.id'], ondelete='RESTRICT'),
        sa.UniqueConstraint('revision_id', 'linea_numero', name='uq_revision_item_linea'),
        sa.UniqueConstraint('revision_id', 'clave_origen', name='uq_revision_item_clave_origen'),
    )
    op.create_index('ix_revision_items_categoria', 'packing_list_revision_items', ['revision_id', 'categoria'])
    op.create_index('ix_revision_items_marca', 'packing_list_revision_items', ['marca'])


def downgrade():
    op.drop_index('ix_revision_items_marca', table_name='packing_list_revision_items')
    op.drop_index('ix_revision_items_categoria', table_name='packing_list_revision_items')
    op.drop_table('packing_list_revision_items')
    op.drop_index('ix_packing_list_revisions_pl_estado', table_name='packing_list_revisions')
    op.drop_index('uq_pl_revision_activa', table_name='packing_list_revisions')
    op.drop_table('packing_list_revisions')
    op.drop_constraint('ck_importaciones_packing_list_resolucion_v5', 'importaciones_packing_list', type_='check')
    op.drop_constraint('ck_importaciones_packing_list_estado_v5', 'importaciones_packing_list', type_='check')
    for column in ('fecha_resolucion', 'motivo_rechazo', 'payload_normalizado', 'checksum', 'site_detectado', 'estado'):
        op.drop_column('importaciones_packing_list', column)
    op.drop_index('ix_packing_lists_ot_estado_v5', table_name='packing_lists')
    op.drop_constraint('ck_packing_lists_archivo_estado_v5', 'packing_lists', type_='check')
    op.drop_constraint('ck_packing_lists_estado_v5', 'packing_lists', type_='check')
    op.drop_column('packing_lists', 'estado')
