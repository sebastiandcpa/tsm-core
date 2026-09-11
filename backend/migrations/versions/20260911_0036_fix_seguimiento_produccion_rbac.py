"""Crear production.tracking.view y concederlo a admin y oficina.

Revision ID: 20260911_0036
Revises: 20260911_0035

La migración 0034 sincronizó ROLE_SEED con la base, pero ``production.view`` se
usaba tanto para el módulo Seguimiento / Producción como para los endpoints de
lectura de datos de producción. Los siete roles de consulta recibieron
``production.view`` legítimamente (lo necesitan para leer packing lists,
ejecución y órdenes de producción dentro del workspace de una OT), pero ese
mismo permiso les abría el módulo Seguimiento / Producción como sección
independiente.

Esta revisión crea ``production.tracking.view``, que ahora es la llave
exclusiva del módulo Seguimiento / Producción, y lo concede SOLO a
``administrador_sistema`` y ``produccion_oficina``.

NO toca ``production.view`` de ningún rol. NO modifica 0034.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260911_0036'
down_revision = '20260911_0035'
branch_labels = None
depends_on = None


PERMISO_CLAVE = 'production.tracking.view'
PERMISO_NOMBRE = 'Acceder al módulo Seguimiento / Producción'
ROLES_PERMITIDOS = ('administrador_sistema', 'produccion_oficina')


def upgrade():
    connection = op.get_bind()

    # 1. Crear el permiso si no existe.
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

    # 2. Conceder a los dos roles permitidos.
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
    if permiso_id is None:
        return
    connection.execute(
        sa.text('DELETE FROM rol_permisos WHERE permiso_id = :pid'),
        {'pid': permiso_id},
    )
    connection.execute(
        sa.text('DELETE FROM permisos_sistema WHERE id = :pid'),
        {'pid': permiso_id},
    )
