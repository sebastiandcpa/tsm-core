"""V5.5 production execution records.

Revision ID: 20260830_0024
Revises: 20260830_0023

Reconciled: every create is guarded and, critically, the transition from the
V4 all-time assignment uniqueness to the V5 partial rule now introspects
``uq_asignacion_personal_avance`` instead of assuming 20260828_0018 created it.
A runtime-created assignments table carries the model indexes but not that
constraint, so an unguarded ``drop_constraint`` would abort the upgrade here.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from utils.migration_introspection import (
    has_column,
    has_constraint,
    has_index,
    has_table,
    has_trigger,
)


revision = '20260830_0024'
down_revision = '20260830_0023'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()

    if not has_column(
        bind, 'avance_elemento_proceso', 'ruta_version_proceso_id'
    ):
        op.add_column(
            'avance_elemento_proceso',
            sa.Column('ruta_version_proceso_id', sa.Integer(), nullable=True),
        )
    if not has_column(bind, 'avance_elemento_proceso', 'estado'):
        op.add_column(
            'avance_elemento_proceso',
            sa.Column('estado', sa.String(16), nullable=True),
        )
    op.execute("""
        UPDATE avance_elemento_proceso
        SET estado = CASE WHEN aplica THEN 'PENDIENTE' ELSE 'OMITIDO' END
        WHERE estado IS NULL
    """)
    op.alter_column(
        'avance_elemento_proceso',
        'estado',
        existing_type=sa.String(16),
        nullable=False,
        server_default='PENDIENTE',
    )
    if not has_constraint(
        bind, 'avance_elemento_proceso', 'fk_avance_ruta_version_proceso'
    ):
        op.create_foreign_key(
            'fk_avance_ruta_version_proceso',
            'avance_elemento_proceso',
            'ruta_version_procesos',
            ['ruta_version_proceso_id'],
            ['id'],
            ondelete='RESTRICT',
        )
    if not has_constraint(
        bind, 'avance_elemento_proceso', 'ck_avance_estado_v5'
    ):
        op.create_check_constraint(
            'ck_avance_estado_v5',
            'avance_elemento_proceso',
            "estado IN ('PENDIENTE','LISTO','EN_EJECUCION','PAUSADO',"
            "'BLOQUEADO','COMPLETADO','OMITIDO')",
        )
    if not has_constraint(
        bind, 'avance_elemento_proceso', 'ck_avance_omitido_v5'
    ):
        op.create_check_constraint(
            'ck_avance_omitido_v5',
            'avance_elemento_proceso',
            "aplica OR estado = 'OMITIDO'",
        )
    if not has_index(
        bind, 'avance_elemento_proceso', 'uq_avance_componente_ruta_paso'
    ):
        op.create_index(
            'uq_avance_componente_ruta_paso',
            'avance_elemento_proceso',
            ['componente_id', 'ruta_version_proceso_id'],
            unique=True,
            postgresql_where=sa.text('ruta_version_proceso_id IS NOT NULL'),
        )

    for column, column_type, default in (
        ('rol_trabajo', sa.String(12), 'RESPONSABLE'),
        ('estado', sa.String(12), 'ACTIVA'),
    ):
        if not has_column(bind, 'asignaciones_personal_proceso', column):
            op.add_column(
                'asignaciones_personal_proceso',
                sa.Column(
                    column, column_type, nullable=False,
                    server_default=default,
                ),
            )
    for column in ('vigente_desde', 'vigente_hasta'):
        if not has_column(bind, 'asignaciones_personal_proceso', column):
            op.add_column(
                'asignaciones_personal_proceso',
                sa.Column(column, sa.DateTime(timezone=True), nullable=True),
            )
    op.execute("""
        UPDATE asignaciones_personal_proceso
        SET vigente_desde = fecha_creacion
        WHERE vigente_desde IS NULL
    """)
    for name, expression in (
        ('ck_asignacion_rol_trabajo', "rol_trabajo IN ('RESPONSABLE','APOYO')"),
        (
            'ck_asignacion_estado_v5',
            "estado IN ('PENDIENTE','ACTIVA','COMPLETADA','CANCELADA')",
        ),
        (
            'ck_asignacion_vigencia',
            'vigente_hasta IS NULL OR vigente_desde IS NULL '
            'OR vigente_hasta >= vigente_desde',
        ),
    ):
        if not has_constraint(bind, 'asignaciones_personal_proceso', name):
            op.create_check_constraint(
                name, 'asignaciones_personal_proceso', expression
            )

    # V5 keeps assignment history, so the V4 all-time uniqueness becomes a
    # partial uniqueness rule for responsibilities that are still active.  The
    # old constraint is dropped only if it is really there: never assume an
    # object exists merely because an earlier revision would have created it.
    if has_constraint(
        bind, 'asignaciones_personal_proceso', 'uq_asignacion_personal_avance'
    ):
        op.drop_constraint(
            'uq_asignacion_personal_avance',
            'asignaciones_personal_proceso',
            type_='unique',
        )
    if not has_index(
        bind, 'asignaciones_personal_proceso',
        'uq_asignacion_personal_activa_v5',
    ):
        op.create_index(
            'uq_asignacion_personal_activa_v5',
            'asignaciones_personal_proceso',
            ['avance_id', 'personal_id'],
            unique=True,
            postgresql_where=sa.text("estado IN ('PENDIENTE','ACTIVA')"),
        )

    if not has_table(bind, 'sesiones_personal_proceso'):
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
    if not has_index(
        bind, 'sesiones_personal_proceso', 'uq_sesion_personal_no_terminal'
    ):
        op.create_index(
            'uq_sesion_personal_no_terminal',
            'sesiones_personal_proceso',
            ['asignacion_id'],
            unique=True,
            postgresql_where=sa.text("estado IN ('ABIERTA','PAUSADA')"),
        )
    if not has_index(
        bind, 'sesiones_personal_proceso', 'ix_sesiones_personal_inicio'
    ):
        op.create_index(
            'ix_sesiones_personal_inicio',
            'sesiones_personal_proceso',
            ['asignacion_id', 'inicio'],
        )

    if not has_table(bind, 'eventos_produccion'):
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
    for index, columns in (
        ('ix_eventos_produccion_ot_fecha', ['ot_id', 'fecha_hora']),
        ('ix_eventos_produccion_avance_fecha', ['avance_id', 'fecha_hora']),
    ):
        if not has_index(bind, 'eventos_produccion', index):
            op.create_index(index, 'eventos_produccion', columns)

    if not has_table(bind, 'incidencias_produccion'):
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
    if not has_index(
        bind, 'incidencias_produccion', 'ix_incidencias_produccion_ot_estado'
    ):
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
    """)
    if not has_trigger(bind, 'trg_eventos_produccion_append_only'):
        op.execute("""
            CREATE TRIGGER trg_eventos_produccion_append_only
            BEFORE UPDATE OR DELETE ON eventos_produccion
            FOR EACH ROW EXECUTE FUNCTION tsm_guard_append_only_production_event();
        """)


def downgrade():
    bind = op.get_bind()
    op.execute('DROP TRIGGER IF EXISTS trg_eventos_produccion_append_only ON eventos_produccion')
    op.execute('DROP FUNCTION IF EXISTS tsm_guard_append_only_production_event()')
    if has_index(
        bind, 'incidencias_produccion', 'ix_incidencias_produccion_ot_estado'
    ):
        op.drop_index(
            'ix_incidencias_produccion_ot_estado',
            table_name='incidencias_produccion',
        )
    if has_table(bind, 'incidencias_produccion'):
        op.drop_table('incidencias_produccion')
    for index in (
        'ix_eventos_produccion_avance_fecha', 'ix_eventos_produccion_ot_fecha',
    ):
        if has_index(bind, 'eventos_produccion', index):
            op.drop_index(index, table_name='eventos_produccion')
    if has_table(bind, 'eventos_produccion'):
        op.drop_table('eventos_produccion')
    for index in (
        'ix_sesiones_personal_inicio', 'uq_sesion_personal_no_terminal',
    ):
        if has_index(bind, 'sesiones_personal_proceso', index):
            op.drop_index(index, table_name='sesiones_personal_proceso')
    if has_table(bind, 'sesiones_personal_proceso'):
        op.drop_table('sesiones_personal_proceso')
    if has_index(
        bind, 'asignaciones_personal_proceso',
        'uq_asignacion_personal_activa_v5',
    ):
        op.drop_index(
            'uq_asignacion_personal_activa_v5',
            table_name='asignaciones_personal_proceso',
        )
    if not has_constraint(
        bind, 'asignaciones_personal_proceso', 'uq_asignacion_personal_avance'
    ):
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
        if has_constraint(bind, 'asignaciones_personal_proceso', constraint):
            op.drop_constraint(
                constraint, 'asignaciones_personal_proceso', type_='check'
            )
    for column in ('vigente_hasta', 'vigente_desde', 'estado', 'rol_trabajo'):
        if has_column(bind, 'asignaciones_personal_proceso', column):
            op.drop_column('asignaciones_personal_proceso', column)
    if has_index(
        bind, 'avance_elemento_proceso', 'uq_avance_componente_ruta_paso'
    ):
        op.drop_index(
            'uq_avance_componente_ruta_paso',
            table_name='avance_elemento_proceso',
        )
    for constraint in ('ck_avance_omitido_v5', 'ck_avance_estado_v5'):
        if has_constraint(bind, 'avance_elemento_proceso', constraint):
            op.drop_constraint(
                constraint, 'avance_elemento_proceso', type_='check'
            )
    if has_constraint(
        bind, 'avance_elemento_proceso', 'fk_avance_ruta_version_proceso'
    ):
        op.drop_constraint(
            'fk_avance_ruta_version_proceso',
            'avance_elemento_proceso',
            type_='foreignkey',
        )
    for column in ('estado', 'ruta_version_proceso_id'):
        if has_column(bind, 'avance_elemento_proceso', column):
            op.drop_column('avance_elemento_proceso', column)
