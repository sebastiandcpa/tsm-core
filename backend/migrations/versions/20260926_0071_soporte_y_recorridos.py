"""Buzón de soporte y recorrido de bienvenida.

Revision ID: 20260926_0071
Revises: 20260925_0070

Diseño: ``docs/SOPORTE_Y_RECORRIDO_AUDITORIA.md``.

Qué crea
--------

* ``soporte_reportes``: lo que un usuario reporta desde la aplicación —algo
  que no funciona, lentitud, una idea de mejora o una duda—, con el contexto
  técnico que el navegador adjunta y la respuesta de quien lo atiende.
* ``usuario_recorridos``: si una cuenta tiene pendiente el recorrido de
  bienvenida y cuándo lo terminó u omitió. Estado de la cuenta, fuera de la
  tabla congelada ``usuarios``.
* El permiso ``support.manage``, concedido sólo a ``administrador_sistema``,
  con la misma forma que la revisión 0044.

Qué no hace
-----------

* No modifica ``usuarios`` ni la matriz de módulos.
* No hace relleno: las cuentas existentes no reciben un recorrido pendiente.
  Sólo las cuentas creadas después de esta revisión lo ven al entrar.

El ``downgrade`` elimina el permiso y estas dos tablas.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260926_0071'
down_revision = '20260925_0070'
branch_labels = None
depends_on = None


PERMISO_CLAVE = 'support.manage'
PERMISO_NOMBRE = 'Atender reportes de soporte y sugerencias'
ROLES_PERMITIDOS = ('administrador_sistema',)


def upgrade():
    op.create_table(
        'soporte_reportes',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('tipo', sa.String(length=20), nullable=False),
        sa.Column('estado', sa.String(length=20), nullable=False),
        sa.Column('descripcion', sa.Text(), nullable=False),
        sa.Column('modulo', sa.String(length=80), nullable=True),
        sa.Column('ruta', sa.String(length=300), nullable=True),
        sa.Column('contexto', sa.JSON(), nullable=False),
        sa.Column('autor_id', sa.Integer(), nullable=True),
        sa.Column('autor_nombre', sa.String(length=160), nullable=True),
        sa.Column('clave_idempotencia', sa.String(length=80), nullable=True),
        # Sin server_default: la aplicación escribe el instante UTC.
        sa.Column('creado_en', sa.DateTime(), nullable=False),
        sa.Column('actualizado_en', sa.DateTime(), nullable=False),
        sa.Column('respuesta', sa.Text(), nullable=True),
        sa.Column('respondido_por_id', sa.Integer(), nullable=True),
        sa.Column('respondido_por_nombre', sa.String(length=160), nullable=True),
        sa.Column('respondido_en', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['autor_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(
            ['respondido_por_id'], ['usuarios.id'], ondelete='SET NULL',
        ),
        sa.CheckConstraint(
            "tipo IN ('PROBLEMA','LENTITUD','MEJORA','DUDA')",
            name='ck_soporte_reportes_tipo',
        ),
        sa.CheckConstraint(
            "estado IN ('NUEVO','EN_REVISION','RESUELTO','DESCARTADO')",
            name='ck_soporte_reportes_estado',
        ),
        sa.CheckConstraint(
            'length(trim(descripcion)) > 0', name='ck_soporte_reportes_descripcion',
        ),
        # Un doble clic o un reintento del mismo envío no crea otro reporte.
        sa.UniqueConstraint(
            'autor_id', 'clave_idempotencia',
            name='uq_soporte_reportes_idempotencia',
        ),
    )
    op.create_index(
        'ix_soporte_reportes_estado', 'soporte_reportes', ['estado', 'id'],
    )
    op.create_index('ix_soporte_reportes_autor', 'soporte_reportes', ['autor_id'])

    op.create_table(
        'usuario_recorridos',
        sa.Column('usuario_id', sa.Integer(), nullable=False),
        sa.Column('recorrido', sa.String(length=40), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('pendiente_desde', sa.DateTime(), nullable=False),
        sa.Column('completado_en', sa.DateTime(), nullable=True),
        sa.Column('omitido_en', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('usuario_id', 'recorrido'),
    )

    connection = op.get_bind()
    connection.execute(
        sa.text(
            'INSERT INTO permisos_sistema (clave, nombre) '
            'VALUES (:clave, :nombre) ON CONFLICT (clave) DO NOTHING'
        ),
        {'clave': PERMISO_CLAVE, 'nombre': PERMISO_NOMBRE},
    )
    permiso_id = connection.execute(
        sa.text('SELECT id FROM permisos_sistema WHERE clave = :clave'),
        {'clave': PERMISO_CLAVE},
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
    permiso_id = connection.execute(
        sa.text('SELECT id FROM permisos_sistema WHERE clave = :clave'),
        {'clave': PERMISO_CLAVE},
    ).scalar()
    if permiso_id is not None:
        connection.execute(
            sa.text('DELETE FROM rol_permisos WHERE permiso_id = :pid'),
            {'pid': permiso_id},
        )
        connection.execute(
            sa.text('DELETE FROM permisos_sistema WHERE id = :pid'),
            {'pid': permiso_id},
        )
    op.drop_table('usuario_recorridos')
    op.drop_index('ix_soporte_reportes_autor', table_name='soporte_reportes')
    op.drop_index('ix_soporte_reportes_estado', table_name='soporte_reportes')
    op.drop_table('soporte_reportes')
