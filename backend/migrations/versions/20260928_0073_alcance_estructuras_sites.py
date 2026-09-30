"""Alcance operativo: Sub-OT estable, estructuras identificadas y sites.

Revision ID: 20260928_0073
Revises: 20260928_0072

Primera fase del reajuste de Producción
(``docs/product/FLUJO_PROPUESTO_PRODUCCION_SUBOTS_SITES_REVISIONES_ENTREGAS.md``,
§14 fase 1). Da identidad a lo que hasta ahora era texto, sin tocar la matriz de
producción, el Packing List, el avance ni el tareo.

Qué había y se reutiliza
------------------------

* ``ot_sub_ot`` (0045) guarda la tabla Sub-OT del documento. Se conserva tal
  cual; confirmar otra vez el documento la borraba y la recreaba, y desde esta
  revisión la actualiza por identidad.
* ``ot_origen.cantidad`` y ``ot_sub_ot.cantidad`` son la cantidad documental.
  No se reinterpretan: la cantidad operativa se guarda aparte, con unidad.
* ``packing_lists.site`` sigue siendo texto libre. No se convierte: la
  correspondencia con ``sites`` es una revisión humana posterior.

Qué agrega
----------

* ``ot_sub_ot.estado`` (VIGENTE/RETIRADA) y ``fecha_retiro``: una Sub-OT que el
  documento deja de listar y que el alcance ya referencia se retira en lugar de
  borrarse. Todas las filas existentes quedan VIGENTE, que es lo que eran.
* ``sites``, ``ot_alcances``, ``ot_alcance_aclaraciones``, ``ot_estructuras`` y
  ``ot_estructura_sites``.
* Los permisos ``ot.scope.edit`` y ``ot.scope.confirm``, concedidos a
  ``administrador_sistema`` y ``produccion_oficina``, que ya editan la OT. No se
  amplía el acceso de ningún otro rol.

Sin relleno: ninguna OT tiene estructuras ni sites confirmados, y no se
infieren de nombres de Packing List ni de descripciones.

El ``downgrade`` se detiene si ya hay alcance registrado o Sub-OT retiradas:
bajar la revisión borraría esa historia.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260928_0073'
down_revision = '20260928_0072'
branch_labels = None
depends_on = None


PERMISOS = (
    ('ot.scope.edit', 'Preparar el alcance operativo: estructuras y sites'),
    ('ot.scope.confirm', 'Confirmar el alcance operativo y registrar aclaraciones'),
)
ROLES_PERMITIDOS = ('administrador_sistema', 'produccion_oficina')


def _audit_columns(prefix):
    return (
        sa.Column(f'{prefix}_id', sa.Integer(), nullable=True),
        sa.Column(f'{prefix}_nombre', sa.String(length=160), nullable=True),
    )


def upgrade():
    with op.batch_alter_table('ot_sub_ot') as batch:
        batch.add_column(sa.Column(
            'estado', sa.String(length=12), nullable=False, server_default='VIGENTE',
        ))
        batch.add_column(sa.Column('fecha_retiro', sa.DateTime(), nullable=True))
        batch.create_check_constraint(
            'ck_ot_sub_ot_estado', "estado IN ('VIGENTE','RETIRADA')",
        )
        batch.create_check_constraint(
            'ck_ot_sub_ot_retiro',
            "(estado = 'VIGENTE' AND fecha_retiro IS NULL) OR "
            "(estado = 'RETIRADA' AND fecha_retiro IS NOT NULL)",
        )
        batch.create_unique_constraint('uq_ot_sub_ot_id_ot', ['id', 'ot_id'])

    op.create_table(
        'sites',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('nombre', sa.String(length=150), nullable=False),
        sa.Column('codigo', sa.String(length=60), nullable=True),
        sa.Column('cliente', sa.String(length=100), nullable=True),
        sa.Column('referencia', sa.String(length=300), nullable=True),
        sa.Column('activo', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        *_audit_columns('creado_por'),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
        sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['creado_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.CheckConstraint('length(trim(nombre)) > 0', name='ck_sites_nombre'),
        sa.CheckConstraint('version >= 1', name='ck_sites_version'),
    )
    op.create_index('ix_sites_nombre', 'sites', ['nombre'])
    op.create_index('ix_sites_cliente', 'sites', ['cliente'])
    op.create_index(
        'uq_sites_cliente_codigo', 'sites',
        [sa.text("lower(coalesce(cliente, ''))"), sa.text('lower(codigo)')],
        unique=True,
        postgresql_where=sa.text('codigo IS NOT NULL'),
        sqlite_where=sa.text('codigo IS NOT NULL'),
    )

    op.create_table(
        'ot_alcances',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('sub_ot_id', sa.Integer(), nullable=True),
        sa.Column('granularidad', sa.String(length=12), nullable=False),
        sa.Column('descripcion', sa.String(length=500), nullable=True),
        sa.Column('unidad', sa.String(length=20), nullable=False),
        sa.Column('cantidad_confirmada', sa.Numeric(14, 3), nullable=True),
        sa.Column('estado', sa.String(length=12), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        *_audit_columns('creado_por'),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
        sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False),
        *_audit_columns('confirmado_por'),
        sa.Column('fecha_confirmacion', sa.DateTime(), nullable=True),
        sa.Column('motivo_retiro', sa.Text(), nullable=True),
        sa.Column('fecha_retiro', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(
            ['sub_ot_id', 'ot_id'], ['ot_sub_ot.id', 'ot_sub_ot.ot_id'],
            name='fk_ot_alcances_sub_ot',
        ),
        sa.ForeignKeyConstraint(['creado_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['confirmado_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.UniqueConstraint('id', 'ot_id', name='uq_ot_alcances_id_ot'),
        sa.CheckConstraint(
            "granularidad IN ('ESTRUCTURAS','CANTIDAD')",
            name='ck_ot_alcances_granularidad',
        ),
        sa.CheckConstraint(
            "estado IN ('BORRADOR','CONFIRMADO','RETIRADO')",
            name='ck_ot_alcances_estado',
        ),
        sa.CheckConstraint(
            'cantidad_confirmada IS NULL OR cantidad_confirmada > 0',
            name='ck_ot_alcances_cantidad',
        ),
        sa.CheckConstraint(
            "estado <> 'CONFIRMADO' OR (cantidad_confirmada IS NOT NULL "
            'AND fecha_confirmacion IS NOT NULL)',
            name='ck_ot_alcances_confirmado',
        ),
        sa.CheckConstraint(
            "(estado = 'RETIRADO' AND fecha_retiro IS NOT NULL) OR "
            "(estado <> 'RETIRADO' AND fecha_retiro IS NULL)",
            name='ck_ot_alcances_retiro',
        ),
        sa.CheckConstraint('length(trim(unidad)) > 0', name='ck_ot_alcances_unidad'),
        sa.CheckConstraint('version >= 1', name='ck_ot_alcances_version'),
    )
    op.create_index('ix_ot_alcances_ot', 'ot_alcances', ['ot_id'])
    op.create_index('ix_ot_alcances_sub_ot', 'ot_alcances', ['sub_ot_id'])

    op.create_table(
        'ot_alcance_aclaraciones',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('alcance_id', sa.Integer(), nullable=False),
        sa.Column('confirma', sa.Boolean(), nullable=False),
        sa.Column('cantidad_documental', sa.Integer(), nullable=True),
        sa.Column('texto_documental', sa.String(length=1000), nullable=True),
        sa.Column('cantidad_confirmada', sa.Numeric(14, 3), nullable=True),
        sa.Column('unidad', sa.String(length=20), nullable=True),
        sa.Column('motivo', sa.Text(), nullable=False),
        sa.Column('referencia', sa.String(length=300), nullable=True),
        *_audit_columns('registrada_por'),
        sa.Column('fecha', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(
            ['alcance_id', 'ot_id'], ['ot_alcances.id', 'ot_alcances.ot_id'],
            name='fk_ot_alcance_aclaraciones_alcance',
        ),
        sa.ForeignKeyConstraint(['registrada_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.CheckConstraint(
            'length(trim(motivo)) > 0', name='ck_ot_alcance_aclaraciones_motivo',
        ),
        sa.CheckConstraint(
            'NOT confirma OR (cantidad_confirmada IS NOT NULL '
            'AND unidad IS NOT NULL AND referencia IS NOT NULL)',
            name='ck_ot_alcance_aclaraciones_confirma',
        ),
        sa.CheckConstraint(
            'cantidad_confirmada IS NULL OR cantidad_confirmada > 0',
            name='ck_ot_alcance_aclaraciones_cantidad',
        ),
    )
    op.create_index(
        'ix_ot_alcance_aclaraciones_alcance', 'ot_alcance_aclaraciones',
        ['alcance_id', 'fecha'],
    )

    op.create_table(
        'ot_estructuras',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('alcance_id', sa.Integer(), nullable=False),
        sa.Column('codigo', sa.String(length=40), nullable=False),
        sa.Column('codigo_cliente', sa.String(length=80), nullable=True),
        sa.Column('tipo_diseno', sa.String(length=120), nullable=True),
        sa.Column('site_id', sa.Integer(), nullable=True),
        sa.Column('estado', sa.String(length=12), nullable=False),
        sa.Column('motivo_retiro', sa.Text(), nullable=True),
        sa.Column('fecha_retiro', sa.DateTime(), nullable=True),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        *_audit_columns('creado_por'),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
        sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(
            ['alcance_id', 'ot_id'], ['ot_alcances.id', 'ot_alcances.ot_id'],
            name='fk_ot_estructuras_alcance',
        ),
        sa.ForeignKeyConstraint(['site_id'], ['sites.id'], name='fk_ot_estructuras_site'),
        sa.ForeignKeyConstraint(['creado_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.UniqueConstraint('ot_id', 'codigo', name='uq_ot_estructuras_codigo'),
        sa.UniqueConstraint('id', 'ot_id', name='uq_ot_estructuras_id_ot'),
        sa.CheckConstraint('length(trim(codigo)) > 0', name='ck_ot_estructuras_codigo'),
        sa.CheckConstraint(
            "estado IN ('ACTIVA','RETIRADA')", name='ck_ot_estructuras_estado',
        ),
        sa.CheckConstraint(
            "(estado = 'ACTIVA' AND fecha_retiro IS NULL) OR "
            "(estado = 'RETIRADA' AND fecha_retiro IS NOT NULL "
            'AND motivo_retiro IS NOT NULL)',
            name='ck_ot_estructuras_retiro',
        ),
        sa.CheckConstraint('version >= 1', name='ck_ot_estructuras_version'),
    )
    op.create_index('ix_ot_estructuras_alcance', 'ot_estructuras', ['alcance_id'])
    op.create_index('ix_ot_estructuras_site', 'ot_estructuras', ['site_id'])

    op.create_table(
        'ot_estructura_sites',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('estructura_id', sa.Integer(), nullable=False),
        sa.Column('site_anterior_id', sa.Integer(), nullable=True),
        sa.Column('site_nuevo_id', sa.Integer(), nullable=True),
        sa.Column('motivo', sa.Text(), nullable=True),
        *_audit_columns('registrado_por'),
        sa.Column('fecha', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(
            ['estructura_id', 'ot_id'], ['ot_estructuras.id', 'ot_estructuras.ot_id'],
            name='fk_ot_estructura_sites_estructura',
        ),
        sa.ForeignKeyConstraint(
            ['site_anterior_id'], ['sites.id'], name='fk_ot_estructura_sites_anterior',
        ),
        sa.ForeignKeyConstraint(
            ['site_nuevo_id'], ['sites.id'], name='fk_ot_estructura_sites_nuevo',
        ),
        sa.ForeignKeyConstraint(['registrado_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.CheckConstraint(
            'site_anterior_id IS NOT NULL OR site_nuevo_id IS NOT NULL',
            name='ck_ot_estructura_sites_cambio',
        ),
    )
    op.create_index(
        'ix_ot_estructura_sites_estructura', 'ot_estructura_sites',
        ['estructura_id', 'fecha'],
    )

    connection = op.get_bind()
    for clave, nombre in PERMISOS:
        connection.execute(
            sa.text(
                'INSERT INTO permisos_sistema (clave, nombre) '
                'VALUES (:clave, :nombre) ON CONFLICT (clave) DO NOTHING'
            ),
            {'clave': clave, 'nombre': nombre},
        )
        permiso_id = connection.execute(
            sa.text('SELECT id FROM permisos_sistema WHERE clave = :clave'),
            {'clave': clave},
        ).scalar()
        for rol_clave in ROLES_PERMITIDOS:
            rol_id = connection.execute(
                sa.text('SELECT id FROM roles_sistema WHERE clave = :clave'),
                {'clave': rol_clave},
            ).scalar()
            if rol_id is None:
                continue
            connection.execute(
                sa.text(
                    'INSERT INTO rol_permisos (rol_id, permiso_id) '
                    'VALUES (:rol_id, :permiso_id) ON CONFLICT DO NOTHING'
                ),
                {'rol_id': rol_id, 'permiso_id': permiso_id},
            )


def downgrade():
    connection = op.get_bind()
    registrado = connection.execute(sa.text(
        'SELECT (SELECT count(*) FROM ot_alcances) '
        '+ (SELECT count(*) FROM sites) '
        "+ (SELECT count(*) FROM ot_sub_ot WHERE estado = 'RETIRADA')"
    )).scalar()
    if registrado:
        raise RuntimeError(
            'Hay alcance operativo, sites o Sub-OT retiradas registrados; no se '
            'baja la revisión automáticamente para no perder esa historia.'
        )

    for clave, _nombre in PERMISOS:
        permiso_id = connection.execute(
            sa.text('SELECT id FROM permisos_sistema WHERE clave = :clave'),
            {'clave': clave},
        ).scalar()
        if permiso_id is None:
            continue
        connection.execute(
            sa.text('DELETE FROM rol_permisos WHERE permiso_id = :pid'),
            {'pid': permiso_id},
        )
        connection.execute(
            sa.text('DELETE FROM permisos_sistema WHERE id = :pid'),
            {'pid': permiso_id},
        )

    op.drop_index('ix_ot_estructura_sites_estructura', table_name='ot_estructura_sites')
    op.drop_table('ot_estructura_sites')
    op.drop_index('ix_ot_estructuras_site', table_name='ot_estructuras')
    op.drop_index('ix_ot_estructuras_alcance', table_name='ot_estructuras')
    op.drop_table('ot_estructuras')
    op.drop_index('ix_ot_alcance_aclaraciones_alcance', table_name='ot_alcance_aclaraciones')
    op.drop_table('ot_alcance_aclaraciones')
    op.drop_index('ix_ot_alcances_sub_ot', table_name='ot_alcances')
    op.drop_index('ix_ot_alcances_ot', table_name='ot_alcances')
    op.drop_table('ot_alcances')
    op.drop_index('uq_sites_cliente_codigo', table_name='sites')
    op.drop_index('ix_sites_cliente', table_name='sites')
    op.drop_index('ix_sites_nombre', table_name='sites')
    op.drop_table('sites')

    with op.batch_alter_table('ot_sub_ot') as batch:
        batch.drop_constraint('uq_ot_sub_ot_id_ot', type_='unique')
        batch.drop_constraint('ck_ot_sub_ot_retiro', type_='check')
        batch.drop_constraint('ck_ot_sub_ot_estado', type_='check')
        batch.drop_column('fecha_retiro')
        batch.drop_column('estado')
