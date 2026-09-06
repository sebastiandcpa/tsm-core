"""Add validated production tareo, labor positions and OT production metadata.

Revision ID: 20260905_0027
Revises: 20260905_0026
This is expand-only: existing personnel, assignments, sessions and events stay
untouched.  It must be applied through the normal deployment migration flow.
"""

from alembic import op
import sqlalchemy as sa

from utils.migration_introspection import (
    has_column,
    has_constraint,
    has_index,
    has_table,
)


revision = '20260905_0027'
down_revision = '20260905_0026'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()

    if not has_table(bind, 'puestos_produccion'):
      op.create_table(
        'puestos_produccion',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('codigo', sa.String(40), nullable=False),
        sa.Column('nombre', sa.String(100), nullable=False),
        sa.Column('activo', sa.Boolean(), nullable=False, server_default=sa.text('true')),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False, server_default=sa.text('now()')),
        sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False, server_default=sa.text('now()')),
        sa.UniqueConstraint('codigo', name='uq_puestos_produccion_codigo'),
      )
    if not has_index(bind, 'puestos_produccion', 'ix_puestos_produccion_activo_nombre'):
        op.create_index('ix_puestos_produccion_activo_nombre', 'puestos_produccion', ['activo', 'nombre'])
    if not has_table(bind, 'personal_puestos_produccion'):
      op.create_table(
        'personal_puestos_produccion',
        sa.Column('personal_id', sa.Integer(), nullable=False),
        sa.Column('puesto_id', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['personal_id'], ['personal_produccion.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['puesto_id'], ['puestos_produccion.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('personal_id', 'puesto_id'),
      )
    for column, column_type in (
        ('puesto_principal_id', sa.Integer()),
        ('jornal_actual', sa.Numeric(14, 2)),
        ('horas_base_jornal', sa.Numeric(8, 3)),
    ):
        if not has_column(bind, 'personal_produccion', column):
            op.add_column('personal_produccion', sa.Column(column, column_type, nullable=True))
    if not has_constraint(bind, 'personal_produccion', 'fk_personal_produccion_puesto_principal'):
        op.create_foreign_key(
            'fk_personal_produccion_puesto_principal', 'personal_produccion',
            'puestos_produccion', ['puesto_principal_id'], ['id'], ondelete='RESTRICT',
        )
    if not has_constraint(bind, 'personal_produccion', 'ck_personal_jornal_nonnegative'):
        op.create_check_constraint(
            'ck_personal_jornal_nonnegative', 'personal_produccion',
            'jornal_actual IS NULL OR jornal_actual >= 0',
        )
    if not has_constraint(bind, 'personal_produccion', 'ck_personal_base_positive'):
        op.create_check_constraint(
            'ck_personal_base_positive', 'personal_produccion',
            'horas_base_jornal IS NULL OR horas_base_jornal > 0',
        )

    if not has_table(bind, 'registros_tareo_produccion'):
      op.create_table(
        'registros_tareo_produccion',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('avance_id', sa.Integer(), nullable=False),
        sa.Column('personal_id', sa.Integer(), nullable=False),
        sa.Column('puesto_ejecutado_id', sa.Integer(), nullable=False),
        sa.Column('fecha_trabajo', sa.Date(), nullable=False),
        sa.Column('horas_trabajadas', sa.Numeric(10, 3), nullable=False),
        sa.Column('nota', sa.Text(), nullable=True),
        sa.Column('origen', sa.String(30), nullable=False, server_default='MANUAL_VALIDADO'),
        sa.Column('activo', sa.Boolean(), nullable=False, server_default=sa.text('true')),
        sa.Column('jornal_snapshot', sa.Numeric(14, 2), nullable=False),
        sa.Column('horas_base_snapshot', sa.Numeric(8, 3), nullable=False),
        sa.Column('costo_hora_snapshot', sa.Numeric(14, 4), nullable=False),
        sa.Column('costo_mano_obra_snapshot', sa.Numeric(14, 2), nullable=False),
        sa.Column('creado_por_id', sa.Integer(), nullable=True),
        sa.Column('modificado_por_id', sa.Integer(), nullable=True),
        sa.Column('anulado_por_id', sa.Integer(), nullable=True),
        sa.Column('fecha_anulacion', sa.DateTime(), nullable=True),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False, server_default=sa.text('now()')),
        sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False, server_default=sa.text('now()')),
        sa.CheckConstraint('horas_trabajadas > 0', name='ck_tareo_horas_positive'),
        sa.CheckConstraint('jornal_snapshot >= 0', name='ck_tareo_jornal_nonnegative'),
        sa.CheckConstraint('horas_base_snapshot > 0', name='ck_tareo_base_positive'),
        sa.CheckConstraint('costo_hora_snapshot >= 0', name='ck_tareo_costo_hora_nonnegative'),
        sa.CheckConstraint('costo_mano_obra_snapshot >= 0', name='ck_tareo_costo_nonnegative'),
        sa.ForeignKeyConstraint(['avance_id'], ['avance_elemento_proceso.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['personal_id'], ['personal_produccion.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['puesto_ejecutado_id'], ['puestos_produccion.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['creado_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['modificado_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['anulado_por_id'], ['usuarios.id'], ondelete='SET NULL'),
      )
    for index, columns in (
        ('ix_tareo_avance_fecha', ['avance_id', 'fecha_trabajo']),
        ('ix_tareo_personal_fecha', ['personal_id', 'fecha_trabajo']),
    ):
        if not has_index(bind, 'registros_tareo_produccion', index):
            op.create_index(index, 'registros_tareo_produccion', columns)

    # catalogo_ot is structurally frozen.  Fabrication dates are optional
    # metadata, so a missing row faithfully means "Sin registro".
    if not has_table(bind, 'ot_produccion_meta'):
      op.create_table(
        'ot_produccion_meta',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('fecha_inicio_fabricacion', sa.Date(), nullable=True),
        sa.Column('fecha_fin_produccion', sa.Date(), nullable=True),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False, server_default=sa.text('now()')),
        sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False, server_default=sa.text('now()')),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.UniqueConstraint('ot_id', name='uq_ot_produccion_meta_ot'),
        sa.CheckConstraint(
            'fecha_fin_produccion IS NULL OR fecha_inicio_fabricacion IS NULL '
            'OR fecha_fin_produccion >= fecha_inicio_fabricacion',
            name='ck_ot_produccion_meta_periodo',
        ),
      )

    connection = bind
    permissions = (
        ('production.labor.view', 'Consultar tareo de producción'),
        ('production.labor.manage', 'Registrar y corregir tareo de producción'),
        ('production.labor_cost.view', 'Consultar costos de mano de obra'),
        ('production.personnel.rate.manage',
         'Configurar jornal y horas base del personal'),
    )
    for key, name in permissions:
        connection.execute(sa.text(
            'INSERT INTO permisos_sistema (clave, nombre) VALUES (:key, :name) '
            'ON CONFLICT (clave) DO UPDATE SET nombre = EXCLUDED.nombre'
        ), {'key': key, 'name': name})
    final_role_grants = {
        # Administrator maintains Personal de Producción, including the
        # CURRENT jornal/base hours needed to set a person up, but never sees
        # confidential labor-cost analytics (production.labor_cost.view).
        'administrador_sistema': (
            'ot.view', 'ot.create', 'ot.edit', 'ot.archive', 'users.manage',
            'roles.manage', 'permissions.manage', 'settings.manage', 'audit.view',
            'production.personnel.rate.manage',
        ),
        'produccion_oficina': (
            'ot.view', 'ot.close', 'production.complete', 'production.view', 'production.summary.view',
            'production.edit', 'production.process.edit',
            'production.personnel.assign', 'production.labor.view',
            'production.labor.manage', 'production.incident.create',
            'production.progress.view', 'messages.view', 'messages.write',
            'documents.view', 'documents.upload', 'documents.publish',
            'photos.view', 'photos.upload', 'photos.publish',
        ),
        'almacen': (
            'warehouse.view', 'warehouse.movements.create',
            'warehouse.kardex.view', 'warehouse.adjust',
        ),
        'comercial': (
            'ot.view', 'documents.view', 'photos.view', 'messages.view',
            'reports.view', 'reports.generate', 'reports.export',
        ),
        'gerencia': (
            'ot.view', 'production.summary.view', 'documents.view', 'photos.view',
            'production.labor.view', 'production.labor_cost.view',
        ),
        'administracion': (
            'ot.view', 'production.summary.view', 'documents.view', 'photos.view',
        ),
    }
    # Replace only the named business-role mappings. This removes stale grants
    # but preserves user-to-role assignments and every unrelated role.
    for role_key in final_role_grants:
        connection.execute(sa.text(
            'DELETE FROM rol_permisos rp USING roles_sistema r '
            'WHERE rp.rol_id = r.id AND r.clave = :role_key'
        ), {'role_key': role_key})
    for role_key, keys in final_role_grants.items():
        for key in keys:
            connection.execute(sa.text(
                'INSERT INTO rol_permisos (rol_id, permiso_id) '
                'SELECT r.id, p.id FROM roles_sistema r CROSS JOIN permisos_sistema p '
                'WHERE r.clave = :role_key AND p.clave = :permission_key '
                'ON CONFLICT (rol_id, permiso_id) DO NOTHING'
            ), {'role_key': role_key, 'permission_key': key})


def downgrade():
    # A no-op downgrade would incorrectly advance Alembic to 0026 while all
    # V6 tables/columns remain, making a later upgrade fail.  Reversal would
    # delete validated tareo history, so it requires an explicit data-retention
    # migration rather than an unsafe generic downgrade.
    raise RuntimeError(
        'La migración 20260905_0027 no es reversible automáticamente; '
        'requiere una migración explícita de retención de datos.'
    )
