"""V5.2 packing-list lifecycle, import candidates and revisions.

Revision ID: 20260830_0021
Revises: 20260830_0020

Reconciled: every object is created only when missing, and the data-conditional
check constraints are preceded by a reconciliation of the real V4 rows.  No
packing list, import or component is deleted or rebuilt.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from utils.migration_introspection import (
    has_column,
    has_constraint,
    has_index,
    has_table,
)


revision = '20260830_0021'
down_revision = '20260830_0020'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()

    if not has_column(bind, 'packing_lists', 'estado'):
        op.add_column(
            'packing_lists', sa.Column('estado', sa.String(15), nullable=True)
        )
    op.execute("""
        UPDATE packing_lists
        SET estado = CASE WHEN archivado THEN 'ARCHIVADO' ELSE 'ACTIVO' END
        WHERE estado IS NULL
    """)
    op.alter_column(
        'packing_lists', 'estado', existing_type=sa.String(15), nullable=False,
        server_default='BORRADOR',
    )
    # ck_packing_lists_archivo_estado_v5 asserts that ARCHIVADO and
    # fecha_archivado agree.  Real V4 rows were archived through several code
    # paths, so the timestamp is reconciled with the flag before the constraint
    # is added, instead of letting the upgrade abort on legacy bookkeeping.
    # No packing list is deleted and no archive decision is reversed.
    op.execute("""
        UPDATE packing_lists
        SET fecha_archivado = COALESCE(fecha_creacion, CURRENT_TIMESTAMP)
        WHERE estado = 'ARCHIVADO' AND fecha_archivado IS NULL
    """)
    op.execute("""
        UPDATE packing_lists
        SET fecha_archivado = NULL
        WHERE estado <> 'ARCHIVADO' AND fecha_archivado IS NOT NULL
    """)
    if not has_constraint(bind, 'packing_lists', 'ck_packing_lists_estado_v5'):
        op.create_check_constraint(
            'ck_packing_lists_estado_v5', 'packing_lists',
            "estado IN ('BORRADOR','ACTIVO','ARCHIVADO')",
        )
    if not has_constraint(
        bind, 'packing_lists', 'ck_packing_lists_archivo_estado_v5'
    ):
        op.create_check_constraint(
            'ck_packing_lists_archivo_estado_v5', 'packing_lists',
            "(estado = 'ARCHIVADO') = (fecha_archivado IS NOT NULL)",
        )
    if not has_index(bind, 'packing_lists', 'ix_packing_lists_ot_estado_v5'):
        op.create_index(
            'ix_packing_lists_ot_estado_v5', 'packing_lists',
            ['ot_id', 'estado', 'orden'],
        )

    for column, column_type in (
        ('estado', sa.String(15)),
        ('site_detectado', sa.String(150)),
        ('checksum', sa.String(128)),
        ('payload_normalizado', postgresql.JSONB()),
        ('motivo_rechazo', sa.Text()),
        ('fecha_resolucion', sa.DateTime(timezone=True)),
    ):
        if not has_column(bind, 'importaciones_packing_list', column):
            op.add_column(
                'importaciones_packing_list',
                sa.Column(column, column_type, nullable=True),
            )
    op.execute("""
        UPDATE importaciones_packing_list
        SET estado = 'CONFIRMADA',
            fecha_resolucion = COALESCE(
                fecha_resolucion, fecha_creacion, CURRENT_TIMESTAMP
            )
        WHERE estado IS NULL
    """)
    # A terminal state without a resolution timestamp would fail the check.
    op.execute("""
        UPDATE importaciones_packing_list
        SET fecha_resolucion = COALESCE(fecha_creacion, CURRENT_TIMESTAMP)
        WHERE estado IN ('RECHAZADA','CONFIRMADA','FALLIDA')
          AND fecha_resolucion IS NULL
    """)
    op.alter_column(
        'importaciones_packing_list', 'estado', existing_type=sa.String(15),
        nullable=False, server_default='CANDIDATA',
    )
    if not has_constraint(
        bind, 'importaciones_packing_list',
        'ck_importaciones_packing_list_estado_v5',
    ):
        op.create_check_constraint(
            'ck_importaciones_packing_list_estado_v5',
            'importaciones_packing_list',
            "estado IN ('CANDIDATA','VALIDADA','RECHAZADA','CONFIRMADA','FALLIDA')",
        )
    if not has_constraint(
        bind, 'importaciones_packing_list',
        'ck_importaciones_packing_list_resolucion_v5',
    ):
        op.create_check_constraint(
            'ck_importaciones_packing_list_resolucion_v5',
            'importaciones_packing_list',
            "estado NOT IN ('RECHAZADA','CONFIRMADA','FALLIDA') "
            "OR fecha_resolucion IS NOT NULL",
        )

    if not has_table(bind, 'packing_list_revisions'):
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
    if not has_index(bind, 'packing_list_revisions', 'uq_pl_revision_activa'):
        op.create_index(
            'uq_pl_revision_activa', 'packing_list_revisions', ['pl_id'],
            unique=True, postgresql_where=sa.text("estado = 'ACTIVA'"),
        )
    if not has_index(
        bind, 'packing_list_revisions', 'ix_packing_list_revisions_pl_estado'
    ):
        op.create_index(
            'ix_packing_list_revisions_pl_estado', 'packing_list_revisions',
            ['pl_id', 'estado'],
        )

    if not has_table(bind, 'packing_list_revision_items'):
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
    for index, columns in (
        ('ix_revision_items_categoria', ['revision_id', 'categoria']),
        ('ix_revision_items_marca', ['marca']),
    ):
        if not has_index(bind, 'packing_list_revision_items', index):
            op.create_index(index, 'packing_list_revision_items', columns)


def downgrade():
    bind = op.get_bind()
    for index in ('ix_revision_items_marca', 'ix_revision_items_categoria'):
        if has_index(bind, 'packing_list_revision_items', index):
            op.drop_index(index, table_name='packing_list_revision_items')
    if has_table(bind, 'packing_list_revision_items'):
        op.drop_table('packing_list_revision_items')
    for index in (
        'ix_packing_list_revisions_pl_estado', 'uq_pl_revision_activa',
    ):
        if has_index(bind, 'packing_list_revisions', index):
            op.drop_index(index, table_name='packing_list_revisions')
    if has_table(bind, 'packing_list_revisions'):
        op.drop_table('packing_list_revisions')
    for constraint in (
        'ck_importaciones_packing_list_resolucion_v5',
        'ck_importaciones_packing_list_estado_v5',
    ):
        if has_constraint(bind, 'importaciones_packing_list', constraint):
            op.drop_constraint(
                constraint, 'importaciones_packing_list', type_='check'
            )
    for column in (
        'fecha_resolucion', 'motivo_rechazo', 'payload_normalizado',
        'checksum', 'site_detectado', 'estado',
    ):
        if has_column(bind, 'importaciones_packing_list', column):
            op.drop_column('importaciones_packing_list', column)
    if has_index(bind, 'packing_lists', 'ix_packing_lists_ot_estado_v5'):
        op.drop_index('ix_packing_lists_ot_estado_v5', table_name='packing_lists')
    for constraint in (
        'ck_packing_lists_archivo_estado_v5', 'ck_packing_lists_estado_v5',
    ):
        if has_constraint(bind, 'packing_lists', constraint):
            op.drop_constraint(constraint, 'packing_lists', type_='check')
    if has_column(bind, 'packing_lists', 'estado'):
        op.drop_column('packing_lists', 'estado')
