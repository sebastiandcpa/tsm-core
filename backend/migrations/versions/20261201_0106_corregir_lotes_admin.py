"""Corregir lotes ya creados es sólo del administrador.

Revision ID: 20261201_0106
Revises: 20261201_0105

Crea ``production.lot.correct`` y lo concede sólo a administrador_sistema:
archivar o borrar un lote, eliminar un código del control, restar piezas a un
código y revisar un lote que ya tiene avance (reimportar su Excel, por ejemplo
para cambiar el multiplicador por estructura). Importar un lote nuevo sigue en
``production.edit``.
"""
from alembic import op
import sqlalchemy as sa

revision = '20261201_0106'
down_revision = '20261201_0105'
branch_labels = None
depends_on = None

CLAVE = 'production.lot.correct'
NOMBRE = 'Corregir lotes: archivar, eliminar códigos y restar piezas'


def _id(connection, tabla, clave):
    return connection.execute(sa.text(f'SELECT id FROM {tabla} WHERE clave = :clave'), {'clave': clave}).scalar()


def upgrade():
    connection = op.get_bind()
    if _id(connection, 'permisos_sistema', CLAVE) is None:
        connection.execute(sa.text('INSERT INTO permisos_sistema (clave, nombre) VALUES (:clave, :nombre)'),
                           {'clave': CLAVE, 'nombre': NOMBRE})
    rol_id = _id(connection, 'roles_sistema', 'administrador_sistema')
    permiso_id = _id(connection, 'permisos_sistema', CLAVE)
    if rol_id is None or permiso_id is None:
        return
    existe = connection.execute(
        sa.text('SELECT 1 FROM rol_permisos WHERE rol_id = :rol_id AND permiso_id = :permiso_id'),
        {'rol_id': rol_id, 'permiso_id': permiso_id},
    ).scalar()
    if not existe:
        connection.execute(sa.text('INSERT INTO rol_permisos (rol_id, permiso_id) VALUES (:rol_id, :permiso_id)'),
                           {'rol_id': rol_id, 'permiso_id': permiso_id})


def downgrade():
    connection = op.get_bind()
    permiso_id = _id(connection, 'permisos_sistema', CLAVE)
    if permiso_id is not None:
        connection.execute(sa.text('DELETE FROM rol_permisos WHERE permiso_id = :pid'), {'pid': permiso_id})
        connection.execute(sa.text('DELETE FROM permisos_sistema WHERE id = :pid'), {'pid': permiso_id})
