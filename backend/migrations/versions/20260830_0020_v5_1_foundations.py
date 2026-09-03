"""V5.1 foundations: installation, modules, OT lifecycle and audit.

Revision ID: 20260830_0020
Revises: 20260828_0019
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = '20260830_0020'
down_revision = '20260828_0019'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'system_installation',
        sa.Column('id', sa.SmallInteger(), nullable=False, server_default='1'),
        sa.Column('organization_name', sa.String(160), nullable=False),
        sa.Column('timezone_name', sa.String(80), nullable=False, server_default='America/Lima'),
        sa.Column('locale', sa.String(20), nullable=False, server_default='es-PE'),
        sa.Column('branding_json', postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column('settings_json', postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('now()')),
        sa.CheckConstraint('id = 1', name='ck_system_installation_singleton'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_table(
        'system_modules',
        sa.Column('installation_id', sa.SmallInteger(), nullable=False, server_default='1'),
        sa.Column('module_key', sa.String(50), nullable=False),
        sa.Column('name', sa.String(100), nullable=False),
        sa.Column('classification', sa.String(12), nullable=False),
        sa.Column('enabled', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('settings_json', postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('now()')),
        sa.CheckConstraint("classification IN ('CORE','OPTIONAL')", name='ck_system_modules_classification'),
        sa.CheckConstraint("classification <> 'CORE' OR enabled", name='ck_system_modules_core_enabled'),
        sa.ForeignKeyConstraint(['installation_id'], ['system_installation.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('installation_id', 'module_key'),
    )
    op.execute("""
        INSERT INTO system_installation (id, organization_name)
        VALUES (1, 'TSM Core')
    """)
    op.execute("""
        INSERT INTO system_modules
            (installation_id, module_key, name, classification, enabled)
        VALUES
            (1, 'core', 'Core', 'CORE', true),
            (1, 'orders', 'Órdenes de trabajo', 'CORE', true),
            (1, 'production', 'Producción', 'CORE', true),
            (1, 'warehouse', 'Almacén', 'CORE', true),
            (1, 'documents', 'Documentación', 'CORE', true),
            (1, 'messages', 'Mensajes', 'CORE', true),
            (1, 'notifications', 'Notificaciones', 'OPTIONAL', true),
            (1, 'reports', 'Reportes', 'OPTIONAL', true),
            (1, 'planning', 'Planeamiento', 'OPTIONAL', false),
            (1, 'quality', 'Calidad', 'OPTIONAL', false),
            (1, 'logistics', 'Logística', 'OPTIONAL', false)
    """)

    op.alter_column('catalogo_ot', 'fecha_termino', existing_type=sa.Date(), nullable=True)
    op.add_column('catalogo_ot', sa.Column('estado_operacional', sa.String(25), nullable=True))
    op.add_column('catalogo_ot', sa.Column('motivo_cancelacion', sa.Text(), nullable=True))
    op.add_column('catalogo_ot', sa.Column('cancelada_por_id', sa.Integer(), nullable=True))
    op.add_column('catalogo_ot', sa.Column('cancelada_por_nombre', sa.String(160), nullable=True))
    op.add_column('catalogo_ot', sa.Column('fecha_cancelacion', sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key(
        'fk_catalogo_ot_cancelada_por', 'catalogo_ot', 'usuarios',
        ['cancelada_por_id'], ['id'], ondelete='SET NULL',
    )
    op.create_check_constraint(
        'ck_catalogo_ot_estado_operacional_v5', 'catalogo_ot',
        "estado_operacional IS NULL OR estado_operacional IN "
        "('BORRADOR','PREPARACION','EN_EJECUCION','EN_FINALIZACION',"
        "'COMPLETADA','CERRADA','CANCELADA')",
    )
    op.create_check_constraint(
        'ck_catalogo_ot_cancelacion_v5', 'catalogo_ot',
        "(estado_operacional = 'CANCELADA' AND motivo_cancelacion IS NOT NULL "
        "AND cancelada_por_nombre IS NOT NULL AND fecha_cancelacion IS NOT NULL) "
        "OR (estado_operacional IS DISTINCT FROM 'CANCELADA' "
        "AND motivo_cancelacion IS NULL AND cancelada_por_id IS NULL "
        "AND cancelada_por_nombre IS NULL AND fecha_cancelacion IS NULL)",
    )
    op.create_index(
        'ix_catalogo_ot_operacion_v5', 'catalogo_ot',
        ['archivado', 'estado_operacional', 'fecha_termino'],
    )

    op.create_table(
        'bloqueos_ot',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('alcance', sa.String(30), nullable=False, server_default='OT'),
        sa.Column('motivo', sa.Text(), nullable=False),
        sa.Column('severidad', sa.String(15), nullable=False, server_default='MEDIA'),
        sa.Column('bloqueado_por_id', sa.Integer(), nullable=True),
        sa.Column('bloqueado_por_nombre', sa.String(160), nullable=True),
        sa.Column('fecha_bloqueo', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('now()')),
        sa.Column('resuelto', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('resolucion', sa.Text(), nullable=True),
        sa.Column('resuelto_por_id', sa.Integer(), nullable=True),
        sa.Column('fecha_resolucion', sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("severidad IN ('BAJA','MEDIA','ALTA','CRITICA')", name='ck_bloqueos_ot_severidad'),
        sa.CheckConstraint(
            '(NOT resuelto AND fecha_resolucion IS NULL) OR '
            '(resuelto AND fecha_resolucion IS NOT NULL AND resolucion IS NOT NULL)',
            name='ck_bloqueos_ot_resolucion',
        ),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['bloqueado_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['resuelto_por_id'], ['usuarios.id'], ondelete='SET NULL'),
    )
    op.create_index(
        'ix_bloqueos_ot_activos', 'bloqueos_ot',
        ['ot_id', sa.text('fecha_bloqueo DESC')],
        unique=False,
        postgresql_where=sa.text('NOT resuelto'),
    )

    op.create_table(
        'eventos_auditoria',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('ot_id', sa.Integer(), nullable=True),
        sa.Column('usuario_id', sa.Integer(), nullable=True),
        sa.Column('actor_nombre', sa.String(160), nullable=True),
        sa.Column('accion', sa.String(100), nullable=False),
        sa.Column('entidad_tipo', sa.String(100), nullable=False),
        sa.Column('entidad_id', sa.String(120), nullable=True),
        sa.Column('request_id', sa.String(100), nullable=True),
        sa.Column('motivo', sa.Text(), nullable=True),
        sa.Column('antes_json', postgresql.JSONB(), nullable=True),
        sa.Column('despues_json', postgresql.JSONB(), nullable=True),
        sa.Column('metadata_json', postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column('legacy_source_id', sa.String(120), nullable=True),
        sa.Column('fecha_creacion', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('now()')),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], ondelete='SET NULL'),
    )
    op.create_index(
        'ix_auditoria_entidad_fecha', 'eventos_auditoria',
        ['entidad_tipo', 'entidad_id', sa.text('fecha_creacion DESC')],
    )
    op.create_index(
        'ix_auditoria_ot_fecha', 'eventos_auditoria',
        ['ot_id', sa.text('fecha_creacion DESC')],
        postgresql_where=sa.text('ot_id IS NOT NULL'),
    )


def downgrade():
    op.drop_index('ix_auditoria_ot_fecha', table_name='eventos_auditoria')
    op.drop_index('ix_auditoria_entidad_fecha', table_name='eventos_auditoria')
    op.drop_table('eventos_auditoria')
    op.drop_index('ix_bloqueos_ot_activos', table_name='bloqueos_ot')
    op.drop_table('bloqueos_ot')
    op.drop_index('ix_catalogo_ot_operacion_v5', table_name='catalogo_ot')
    op.drop_constraint('ck_catalogo_ot_cancelacion_v5', 'catalogo_ot', type_='check')
    op.drop_constraint('ck_catalogo_ot_estado_operacional_v5', 'catalogo_ot', type_='check')
    op.drop_constraint('fk_catalogo_ot_cancelada_por', 'catalogo_ot', type_='foreignkey')
    for column in (
        'fecha_cancelacion', 'cancelada_por_nombre', 'cancelada_por_id',
        'motivo_cancelacion', 'estado_operacional',
    ):
        op.drop_column('catalogo_ot', column)
    op.alter_column('catalogo_ot', 'fecha_termino', existing_type=sa.Date(), nullable=False)
    op.drop_table('system_modules')
    op.drop_table('system_installation')
