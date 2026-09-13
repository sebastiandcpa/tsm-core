"""Publica Planeamiento como módulo operativo para administración.

Revision ID: 20260913_0046
Revises: 20260913_0045

Los permisos de Planeamiento existen desde la base RBAC y el rol
``planeamiento`` ya los posee. Al convertir el dominio en un módulo real, el
administrador del sistema también necesita poder abrirlo y operar sus tres
acciones. No se conceden permisos a ningún otro rol.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260913_0046'
down_revision = '20260913_0045'
branch_labels = None
depends_on = None


PERMISSIONS = (
    ('planning.view', 'Consultar planeamiento'),
    ('planning.edit', 'Editar planeamiento'),
    ('planning.schedule.edit', 'Editar programación'),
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
    role_id = connection.execute(
        sa.text('SELECT id FROM roles_sistema WHERE clave = :clave'),
        {'clave': ROLE_KEY},
    ).scalar()
    if role_id is None:
        return
    connection.execute(
        sa.text(
            'DELETE FROM rol_permisos WHERE rol_id = :rol_id AND permiso_id IN '
            '(SELECT id FROM permisos_sistema WHERE clave IN '
            "('planning.view', 'planning.edit', 'planning.schedule.edit'))"
        ),
        {'rol_id': role_id},
    )

