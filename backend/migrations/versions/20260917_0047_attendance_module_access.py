"""Publica Control de asistencia como módulo propio del sistema.

Revision ID: 20260917_0047
Revises: 20260913_0046

El módulo es independiente del MES: registra ingresos y salidas del personal y
no toca OT, procesos ni asignaciones. Por eso estrena permiso propio en vez de
colgarse de ``users.manage``: mañana un jefe de RR. HH. podrá entrar sin recibir
la administración de usuarios.

Por ahora el permiso se concede ÚNICAMENTE al administrador del sistema.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260917_0047'
down_revision = '20260913_0046'
branch_labels = None
depends_on = None


PERMISSIONS = (
    ('attendance.view', 'Consultar control de asistencia'),
)
ROLE_KEY = 'administrador_sistema'


def upgrade():
    connection = op.get_bind()
    role_id = connection.execute(
        sa.text('SELECT id FROM roles_sistema WHERE clave = :clave'),
        {'clave': ROLE_KEY},
    ).scalar()
    if role_id is None:
        return
    for key, name in PERMISSIONS:
        connection.execute(
            sa.text(
                'INSERT INTO permisos_sistema (clave, nombre) '
                'VALUES (:clave, :nombre) ON CONFLICT (clave) DO NOTHING'
            ),
            {'clave': key, 'nombre': name},
        )
        permission_id = connection.execute(
            sa.text('SELECT id FROM permisos_sistema WHERE clave = :clave'),
            {'clave': key},
        ).scalar_one()
        connection.execute(
            sa.text(
                'INSERT INTO rol_permisos (rol_id, permiso_id) '
                'VALUES (:rol_id, :permiso_id) ON CONFLICT DO NOTHING'
            ),
            {'rol_id': role_id, 'permiso_id': permission_id},
        )


def downgrade():
    connection = op.get_bind()
    connection.execute(
        sa.text(
            'DELETE FROM rol_permisos WHERE permiso_id IN '
            '(SELECT id FROM permisos_sistema WHERE clave = :clave)'
        ),
        {'clave': 'attendance.view'},
    )
    connection.execute(
        sa.text('DELETE FROM permisos_sistema WHERE clave = :clave'),
        {'clave': 'attendance.view'},
    )
