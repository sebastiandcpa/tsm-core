"""Separate attendance-period approval from RR. HH. corrections.

Revision ID: 20260929_0075
Revises: 20260928_0074
"""

from alembic import op
import sqlalchemy as sa


revision = '20260929_0075'
down_revision = '20260928_0074'
branch_labels = None
depends_on = None

PERMISSION = ('attendance.approve', 'Aprobar y cerrar periodos de asistencia')
APPROVERS = ('administrador_sistema', 'administracion')


def upgrade():
    connection = op.get_bind()
    key, label = PERMISSION
    permission_id = connection.execute(
        sa.text('SELECT id FROM permisos_sistema WHERE clave = :key'), {'key': key},
    ).scalar()
    if permission_id is None:
        connection.execute(
            sa.text('INSERT INTO permisos_sistema (clave, nombre) VALUES (:key, :label)'),
            {'key': key, 'label': label},
        )
        permission_id = connection.execute(
            sa.text('SELECT id FROM permisos_sistema WHERE clave = :key'), {'key': key},
        ).scalar()
    for role_key in APPROVERS:
        role_id = connection.execute(
            sa.text('SELECT id FROM roles_sistema WHERE clave = :key'), {'key': role_key},
        ).scalar()
        if role_id is None:
            continue
        granted = connection.execute(sa.text(
            'SELECT 1 FROM rol_permisos WHERE rol_id = :role_id AND permiso_id = :permission_id',
        ), {'role_id': role_id, 'permission_id': permission_id}).scalar()
        if not granted:
            connection.execute(sa.text(
                'INSERT INTO rol_permisos (rol_id, permiso_id) VALUES (:role_id, :permission_id)',
            ), {'role_id': role_id, 'permission_id': permission_id})


def downgrade():
    connection = op.get_bind()
    permission_id = connection.execute(
        sa.text('SELECT id FROM permisos_sistema WHERE clave = :key'), {'key': PERMISSION[0]},
    ).scalar()
    if permission_id is not None:
        connection.execute(
            sa.text('DELETE FROM rol_permisos WHERE permiso_id = :permission_id'),
            {'permission_id': permission_id},
        )
        connection.execute(
            sa.text('DELETE FROM permisos_sistema WHERE id = :permission_id'),
            {'permission_id': permission_id},
        )
