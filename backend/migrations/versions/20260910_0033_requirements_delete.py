"""Add the delete grant for the Requerimientos module.

Revision ID: 20260910_0033
Revises: 20260910_0032

Borrar un requerimiento es más destructivo que editarlo, así que recibe su
propia concesión en vez de heredar ``requirements.edit``. Se añade en una
revisión nueva porque 20260910_0032 ya puede estar aplicada.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260910_0033'
down_revision = '20260910_0032'
branch_labels = None
depends_on = None


PERMISSIONS = (
    ('requirements.delete', 'Eliminar requerimientos'),
)


def upgrade():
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
    # Mismo criterio que 20260905_0026 y 20260910_0032: no se puede distinguir
    # una concesión creada aquí de una autorizada después por un administrador.
    pass
