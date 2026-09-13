"""La nota operativa de la OT, y quién puede escribirla.

Revision ID: 20260913_0044
Revises: 20260912_0043

Una frase corta que dice qué está pasando con la OT ahora mismo, legible desde
el listado sin entrar al detalle.

Antes de crear la tabla se revisó lo que ya había. Ninguna nota existente es de
la OT: ``ruta_versiones.notas`` describe una versión de ruta,
``registros_tareo_produccion.nota`` un registro de tareo y
``sesiones_personal_proceso.observacion`` una sesión de trabajo. La bitácora sí
es de la OT, pero es conversación que se acumula, no un valor vigente.
Reutilizar cualquiera de ellas habría sido cambiarle el significado para
ahorrarse una migración.

Qué crea
--------

* ``ot_nota_operativa``: satélite 1:1 de ``catalogo_ot``, que sigue congelada.
  Sólo el texto vigente, quién y cuándo. La historia vive en
  ``eventos_auditoria``; sin nota no hay fila.
* El permiso ``ot.note.edit``, concedido a ``administrador_sistema`` y
  ``produccion_oficina``, con la misma forma que la revisión 0036. Es un
  permiso propio y no ``ot.edit`` porque escribir contexto no es editar la OT.

Sin relleno: ninguna OT tenía nota, y no hay de dónde inventarla.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260913_0044'
down_revision = '20260912_0043'
branch_labels = None
depends_on = None


PERMISO_CLAVE = 'ot.note.edit'
PERMISO_NOMBRE = 'Editar la nota operativa de una OT'
ROLES_PERMITIDOS = ('administrador_sistema', 'produccion_oficina')


def upgrade():
    op.create_table(
        'ot_nota_operativa',
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('texto', sa.String(length=500), nullable=False),
        sa.Column('actualizado_por_id', sa.Integer(), nullable=True),
        sa.Column('actualizado_por_nombre', sa.String(length=160), nullable=True),
        # Sin server_default a propósito: la aplicación escribe el instante UTC,
        # y un CURRENT_TIMESTAMP dependería de la zona de la sesión.
        sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['actualizado_por_id'], ['usuarios.id'], ondelete='SET NULL',
        ),
        sa.PrimaryKeyConstraint('ot_id'),
        sa.CheckConstraint(
            'length(trim(texto)) > 0', name='ck_ot_nota_operativa_texto',
        ),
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
    op.drop_table('ot_nota_operativa')
