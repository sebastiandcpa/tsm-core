"""V5.5 production execution records.

Revision ID: 20260830_0024
Revises: 20260830_0023
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = '20260830_0024'
down_revision = '20260830_0023'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        'avance_elemento_proceso',
        sa.Column('ruta_version_proceso_id', sa.Integer(), nullable=True),
    )
    op.add_column(
        'avance_elemento_proceso',
        sa.Column('estado', sa.String(16), nullable=True),
    )
    op.execute("""
        UPDATE avance_elemento_proceso
        SET estado = CASE WHEN aplica THEN 'PENDIENTE' ELSE 'OMITIDO' END
    """)
    op.alter_column(
        'avance_elemento_proceso',
        'estado',
        existing_type=sa.String(16),
        nullable=False,
        server_default='PENDIENTE',
    )
    op.create_foreign_key(
        'fk_avance_ruta_version_proceso',
        'avance_elemento_proceso',
        'ruta_version_procesos',
        ['ruta_version_proceso_id'],
        ['id'],
        ondelete='RESTRICT',
    )
    op.create_check_constraint(
        'ck_avance_estado_v5',
        'avance_elemento_proceso',
        "estado IN ('PENDIENTE','LISTO','EN_EJECUCION','PAUSADO',"
        "'BLOQUEADO','COMPLETADO','OMITIDO')",
    )
    op.create_check_constraint(
        'ck_avance_omitido_v5',
        'avance_elemento_proceso',
        "aplica OR estado = 'OMITIDO'",
    )
    op.create_index(
        'uq_avance_componente_ruta_paso',
        'avance_elemento_proceso',
        ['componente_id', 'ruta_version_proceso_id'],
        unique=True,
        postgresql_where=sa.text('ruta_version_proceso_id IS NOT NULL'),
    )

    op.add_column(
        'asignaciones_personal_proceso',
        sa.Column(
            'rol_trabajo',
            sa.String(12),
            nullable=False,
            server_default='RESPONSABLE',
        ),
    )
    op.add_column(
        'asignaciones_personal_proceso',
        sa.Column(
            'estado',
            sa.String(12),
            nullable=False,
            server_default='ACTIVA',
        ),
    )
    op.add_column(
        'asignaciones_personal_proceso',
        sa.Column('vigente_desde', sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        'asignaciones_personal_proceso',
        sa.Column('vigente_hasta', sa.DateTime(timezone=True), nullable=True),
    )
    op.execute("""
        UPDATE asignaciones_personal_proceso
        SET vigente_desde = fecha_creacion
        WHERE vigente_desde IS NULL
    """)
    op.create_check_constraint(
        'ck_asignacion_rol_trabajo',
        'asignaciones_personal_proceso',
        "rol_trabajo IN ('RESPONSABLE','APOYO')",
    )
    op.create_check_constraint(
        'ck_asignacion_estado_v5',
        'asignaciones_personal_proceso',
        "estado IN ('PENDIENTE','ACTIVA','COMPLETADA','CANCELADA')",
    )
    op.create_check_constraint(
        'ck_asignacion_vigencia',
        'asignaciones_personal_proceso',
        'vigente_hasta IS NULL OR vigente_desde IS NULL '
        'OR vigente_hasta >= vigente_desde',
    )
    # V5 keeps assignment history, so the V4 all-time uniqueness becomes a
    # partial uniqueness rule for responsibilities that are still active.
    op.drop_constraint(
        'uq_asignacion_personal_avance',
        'asignaciones_personal_proceso',
        type_='unique',
    )
    op.create_index(
        'uq_asignacion_personal_activa_v5',
        'asignaciones_personal_proceso',
        ['avance_id', 'personal_id'],
        unique=True,
        postgresql_where=sa.text("estado IN ('PENDIENTE','ACTIVA')"),
    )

    op.create_table(
        'sesiones_personal_proceso',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('asignacion_id', sa.Integer(), nullable=False),
        sa.Column('estado', sa.String(10), nullable=False),
        sa.Column('inicio', sa.DateTime(timezone=True), nullable=False),
        sa.Column('fin', sa.DateTime(timezone=True), nullable=True),
        sa.Column('turno', sa.String(80), nullable=True),
        sa.Column('observacion', sa.Text(), nullable=True),
        sa.Column('registrado_por_id', sa.Integer(), nullable=True),
        sa.Column(
            'fecha_creacion',
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text('now()'),
        ),
        sa.CheckConstraint(
            "estado IN ('ABIERTA','PAUSADA','CERRADA','ANULADA')",
            name='ck_sesion_personal_estado',
        ),
        sa.CheckConstraint(
            'fin IS NULL OR fin >= inicio', name='ck_sesion_personal_periodo'
        ),
        sa.CheckConstraint(
            "estado NOT IN ('CERRADA','ANULADA') OR fin IS NOT NULL",
            name='ck_sesion_personal_cierre',
        ),
        sa.ForeignKeyConstraint(
            ['asignacion_id'],
            ['asignaciones_personal_proceso.id'],
            ondelete='RESTRICT',
        ),
        sa.ForeignKeyConstraint(
            ['registrado_por_id'], ['usuarios.id'], ondelete='SET NULL'
        ),
    )
    op.create_index(
        'uq_sesion_personal_no_terminal',
        'sesiones_personal_proceso',
        ['asignacion_id'],
        unique=True,
        postgresql_where=sa.text("estado IN ('ABIERTA','PAUSADA')"),
    )
    op.create_index(
        'ix_sesiones_personal_inicio',
        'sesiones_personal_proceso',
        ['asignacion_id', 'inicio'],
    )

    op.create_table(
        'eventos_produccion',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('avance_id', sa.Integer(), nullable=False),
        sa.Column('asignacion_id', sa.Integer(), nullable=True),
        sa.Column('sesion_id', sa.Integer(), nullable=True),
        sa.Column('tipo_evento', sa.String(40), nullable=False),
        sa.Column('cantidad_delta', sa.Numeric(14, 3), nullable=True),
        sa.Column('motivo', sa.Text(), nullable=True),
        sa.Column(
            'payload_json',
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column('usuario_id', sa.Integer(), nullable=True),
        sa.Column('actor_nombre', sa.String(160), nullable=False),
        sa.Column('idempotency_key', sa.String(160), nullable=False),
        sa.Column(
            'fecha_hora',
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text('now()'),
        ),
        sa.CheckConstraint(
            "tipo_evento IN ('PROCESS_STARTED','PROCESS_PAUSED',"
            "'PROCESS_RESUMED','PRODUCTION_PROGRESS_RECORDED',"
            "'PROCESS_COMPLETED','PRODUCTION_ADJUSTED','ISSUE_REPORTED',"
            "'MIGRATION_SNAPSHOT')",
            name='ck_evento_produccion_tipo',
        ),
        sa.CheckConstraint(
            "tipo_evento <> 'PRODUCTION_PROGRESS_RECORDED' "
            "OR cantidad_delta IS NOT NULL",
            name='ck_evento_progreso_cantidad',
        ),
        sa.CheckConstraint(
            "tipo_evento <> 'PRODUCTION_ADJUSTED' OR "
            "(motivo IS NOT NULL AND length(btrim(motivo)) > 0 "
            "AND payload_json ? 'before' AND payload_json ? 'after')",
            name='ck_evento_ajuste_motivo_payload',
        ),
        sa.ForeignKeyConstraint(
            ['ot_id'], ['catalogo_ot.item'], ondelete='RESTRICT'
        ),
        sa.ForeignKeyConstraint(
            ['avance_id'], ['avance_elemento_proceso.id'], ondelete='RESTRICT'
        ),
        sa.ForeignKeyConstraint(
            ['asignacion_id'],
            ['asignaciones_personal_proceso.id'],
            ondelete='RESTRICT',
        ),
        sa.ForeignKeyConstraint(
            ['sesion_id'], ['sesiones_personal_proceso.id'], ondelete='RESTRICT'
        ),
        sa.ForeignKeyConstraint(
            ['usuario_id'], ['usuarios.id'], ondelete='SET NULL'
        ),
        sa.UniqueConstraint(
            'idempotency_key', name='uq_eventos_produccion_idempotency'
        ),
    )
    op.create_index(
        'ix_eventos_produccion_ot_fecha',
        'eventos_produccion',
        ['ot_id', 'fecha_hora'],
    )
    op.create_index(
        'ix_eventos_produccion_avance_fecha',
        'eventos_produccion',
        ['avance_id', 'fecha_hora'],
    )

    op.create_table(
        'incidencias_produccion',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('componente_id', sa.Integer(), nullable=True),
        sa.Column('avance_id', sa.Integer(), nullable=True),
        sa.Column('tipo', sa.String(60), nullable=False),
        sa.Column('severidad', sa.String(12), nullable=False),
        sa.Column('estado', sa.String(12), nullable=False),
        sa.Column('descripcion', sa.Text(), nullable=False),
        sa.Column('reportada_por_id', sa.Integer(), nullable=True),
        sa.Column('reportada_por_nombre', sa.String(160), nullable=False),
        sa.Column(
            'fecha_reporte',
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text('now()'),
        ),
        sa.Column('resolucion', sa.Text(), nullable=True),
        sa.Column('resuelta_por_id', sa.Integer(), nullable=True),
        sa.Column('resuelta_por_nombre', sa.String(160), nullable=True),
        sa.Column('fecha_resolucion', sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "severidad IN ('BAJA','MEDIA','ALTA','CRITICA')",
            name='ck_incidencia_produccion_severidad',
        ),
        sa.CheckConstraint(
            "estado IN ('ABIERTA','EN_REVISION','RESUELTA','CANCELADA')",
            name='ck_incidencia_produccion_estado',
        ),
        sa.CheckConstraint(
            "estado NOT IN ('RESUELTA','CANCELADA') OR "
            "(resolucion IS NOT NULL AND length(btrim(resolucion)) > 0 "
            "AND fecha_resolucion IS NOT NULL "
            "AND resuelta_por_nombre IS NOT NULL)",
            name='ck_incidencia_produccion_resolucion',
        ),
        sa.ForeignKeyConstraint(
            ['ot_id'], ['catalogo_ot.item'], ondelete='RESTRICT'
        ),
        sa.ForeignKeyConstraint(
            ['componente_id'], ['componentes_ot.id'], ondelete='RESTRICT'
        ),
        sa.ForeignKeyConstraint(
            ['avance_id'], ['avance_elemento_proceso.id'], ondelete='RESTRICT'
        ),
        sa.ForeignKeyConstraint(
            ['reportada_por_id'], ['usuarios.id'], ondelete='SET NULL'
        ),
        sa.ForeignKeyConstraint(
            ['resuelta_por_id'], ['usuarios.id'], ondelete='SET NULL'
        ),
    )
    op.create_index(
        'ix_incidencias_produccion_ot_estado',
        'incidencias_produccion',
        ['ot_id', 'estado'],
    )

    op.execute("""
        CREATE OR REPLACE FUNCTION tsm_guard_append_only_production_event()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'production events are append-only';
        END;
        $$;

        CREATE TRIGGER trg_eventos_produccion_append_only
        BEFORE UPDATE OR DELETE ON eventos_produccion
        FOR EACH ROW EXECUTE FUNCTION tsm_guard_append_only_production_event();
    """)


def downgrade():
    op.execute('DROP TRIGGER IF EXISTS trg_eventos_produccion_append_only ON eventos_produccion')
    op.execute('DROP FUNCTION IF EXISTS tsm_guard_append_only_production_event()')
    op.drop_index(
        'ix_incidencias_produccion_ot_estado',
        table_name='incidencias_produccion',
    )
    op.drop_table('incidencias_produccion')
    op.drop_index(
        'ix_eventos_produccion_avance_fecha', table_name='eventos_produccion'
    )
    op.drop_index(
        'ix_eventos_produccion_ot_fecha', table_name='eventos_produccion'
    )
    op.drop_table('eventos_produccion')
    op.drop_index(
        'ix_sesiones_personal_inicio', table_name='sesiones_personal_proceso'
    )
    op.drop_index(
        'uq_sesion_personal_no_terminal',
        table_name='sesiones_personal_proceso',
    )
    op.drop_table('sesiones_personal_proceso')
    op.drop_index(
        'uq_asignacion_personal_activa_v5',
        table_name='asignaciones_personal_proceso',
    )
    op.create_unique_constraint(
        'uq_asignacion_personal_avance',
        'asignaciones_personal_proceso',
        ['avance_id', 'personal_id'],
    )
    for constraint in (
        'ck_asignacion_vigencia',
        'ck_asignacion_estado_v5',
        'ck_asignacion_rol_trabajo',
    ):
        op.drop_constraint(
            constraint, 'asignaciones_personal_proceso', type_='check'
        )
    for column in ('vigente_hasta', 'vigente_desde', 'estado', 'rol_trabajo'):
        op.drop_column('asignaciones_personal_proceso', column)
    op.drop_index(
        'uq_avance_componente_ruta_paso',
        table_name='avance_elemento_proceso',
    )
    op.drop_constraint(
        'ck_avance_omitido_v5', 'avance_elemento_proceso', type_='check'
    )
    op.drop_constraint(
        'ck_avance_estado_v5', 'avance_elemento_proceso', type_='check'
    )
    op.drop_constraint(
        'fk_avance_ruta_version_proceso',
        'avance_elemento_proceso',
        type_='foreignkey',
    )
    op.drop_column('avance_elemento_proceso', 'estado')
    op.drop_column('avance_elemento_proceso', 'ruta_version_proceso_id')
