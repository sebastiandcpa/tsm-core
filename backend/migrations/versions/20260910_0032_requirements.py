"""Add the Requerimientos module (Compra / Servicio) and its grants.

Revision ID: 20260910_0032
Revises: 20260908_0031

Additive only: two new tables plus the permission rows for the module. The
frozen ``usuarios`` and ``catalogo_ot`` schemas are not modified; the new
tables reference them.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260910_0032'
down_revision = '20260908_0031'
branch_labels = None
depends_on = None


#: Frozen payload: do not import the mutable runtime RBAC catalog into a
#: migration, following the precedent set by 20260905_0026.
PERMISSIONS = (
    ('requirements.view', 'Consultar requerimientos'),
    ('requirements.create', 'Crear requerimientos'),
    ('requirements.edit', 'Editar requerimientos'),
    ('requirements.status', 'Actualizar estado de requerimientos'),
    ('requirements.export', 'Exportar requerimientos a Excel'),
)


def upgrade():
    op.create_table(
        'requerimientos',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('numero', sa.String(length=50), nullable=False),
        sa.Column('fecha', sa.Date(), nullable=False),
        sa.Column('tipo', sa.String(length=10), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=True),
        sa.Column('solicitante_id', sa.Integer(), nullable=True),
        sa.Column('solicitante_nombre', sa.String(length=160), nullable=True),
        sa.Column('observaciones', sa.Text(), nullable=True),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
        sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('numero', name='uq_requerimientos_numero'),
        sa.CheckConstraint(
            "tipo IN ('COMPRA', 'SERVICIO')", name='ck_requerimientos_tipo',
        ),
        sa.ForeignKeyConstraint(
            ['ot_id'], ['catalogo_ot.item'],
            name='fk_requerimientos_ot', ondelete='RESTRICT',
        ),
        sa.ForeignKeyConstraint(
            ['solicitante_id'], ['usuarios.id'],
            name='fk_requerimientos_solicitante', ondelete='RESTRICT',
        ),
    )
    op.create_index('ix_requerimientos_numero', 'requerimientos', ['numero'])
    op.create_index('ix_requerimientos_fecha', 'requerimientos', ['fecha'])
    op.create_index('ix_requerimientos_tipo', 'requerimientos', ['tipo'])
    op.create_index('ix_requerimientos_ot_id', 'requerimientos', ['ot_id'])
    op.create_index(
        'ix_requerimientos_solicitante_id', 'requerimientos', ['solicitante_id'],
    )
    # El listado ordena por fecha dentro de una pestaña de tipo.
    op.create_index(
        'ix_requerimientos_tipo_fecha', 'requerimientos', ['tipo', 'fecha'],
    )

    op.create_table(
        'requerimiento_detalle',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('requerimiento_id', sa.Integer(), nullable=False),
        sa.Column('nombre', sa.String(length=255), nullable=False),
        sa.Column('descripcion', sa.Text(), nullable=True),
        # NUMERIC y no INTEGER: en planta se solicitan cantidades fraccionarias.
        sa.Column('cantidad', sa.Numeric(precision=12, scale=3), nullable=True),
        sa.Column('unidad', sa.String(length=20), nullable=True),
        sa.Column('estatus', sa.String(length=20), nullable=False),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
        sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.CheckConstraint(
            "estatus IN ('PENDIENTE', 'EN_PROCESO', 'ENTREGADO', 'COMPLETADO')",
            name='ck_requerimiento_detalle_estatus',
        ),
        sa.CheckConstraint(
            'cantidad IS NULL OR cantidad > 0',
            name='ck_requerimiento_detalle_cantidad_positiva',
        ),
        sa.ForeignKeyConstraint(
            ['requerimiento_id'], ['requerimientos.id'],
            name='fk_requerimiento_detalle_requerimiento', ondelete='CASCADE',
        ),
    )
    op.create_index(
        'ix_requerimiento_detalle_requerimiento_id',
        'requerimiento_detalle', ['requerimiento_id'],
    )

    connection = op.get_bind()
    for key, name in PERMISSIONS:
        connection.execute(sa.text(
            'INSERT INTO permisos_sistema (clave, nombre) VALUES (:key, :name) '
            'ON CONFLICT (clave) DO NOTHING'), {'key': key, 'name': name})
        connection.execute(sa.text(
            'INSERT INTO rol_permisos (rol_id, permiso_id) '
            'SELECT r.id, p.id FROM roles_sistema r CROSS JOIN permisos_sistema p '
            "WHERE r.clave = 'administrador_sistema' AND p.clave = :key "
            'ON CONFLICT (rol_id, permiso_id) DO NOTHING'), {'key': key})


def downgrade():
    op.drop_index(
        'ix_requerimiento_detalle_requerimiento_id',
        table_name='requerimiento_detalle',
    )
    op.drop_table('requerimiento_detalle')
    for index in (
        'ix_requerimientos_tipo_fecha',
        'ix_requerimientos_solicitante_id',
        'ix_requerimientos_ot_id',
        'ix_requerimientos_tipo',
        'ix_requerimientos_fecha',
        'ix_requerimientos_numero',
    ):
        op.drop_index(index, table_name='requerimientos')
    op.drop_table('requerimientos')
    # Los permisos no se revocan: no se puede distinguir una concesión creada
    # aquí de una autorizada después por un administrador. Mismo criterio que
    # 20260905_0026.
