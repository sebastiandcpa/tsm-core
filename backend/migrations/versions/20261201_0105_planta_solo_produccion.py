"""Producción Planta sólo trabaja en Producción: llena el avance y escribe mensajes.

Revision ID: 20261201_0105
Revises: 20261201_0104

Pedido de Sebastián (2026-12-01): la planta no ve Órdenes de trabajo ni el tareo
de producción, y no crea packing list, lotes ni nada de eso (``production.edit``
nunca lo tuvo). Ve la lista de Producción, abre la producción de cada OT, llena
las celdas (``production.progress.record``) y escribe mensajes.

- Se le quitan ``ot.view``, ``production.labor.view`` y ``production.labor.manage``.
- Se le dan ``production.view`` y ``production.tracking.view``: la lista de
  Producción, sólo lectura (cada acción de producción exige su propio permiso).
"""
from alembic import op
import sqlalchemy as sa

revision = '20261201_0105'
down_revision = '20261201_0104'
branch_labels = None
depends_on = None

ROL = 'produccion_planta'
QUITAR = ('ot.view', 'production.labor.view', 'production.labor.manage')
DAR = ('production.view', 'production.tracking.view')


def _id(connection, tabla, clave):
    return connection.execute(sa.text(f'SELECT id FROM {tabla} WHERE clave = :clave'), {'clave': clave}).scalar()


def _dar(connection, rol_id, claves):
    for clave in claves:
        permiso_id = _id(connection, 'permisos_sistema', clave)
        if permiso_id is None:
            continue
        existe = connection.execute(
            sa.text('SELECT 1 FROM rol_permisos WHERE rol_id = :rol_id AND permiso_id = :permiso_id'),
            {'rol_id': rol_id, 'permiso_id': permiso_id},
        ).scalar()
        if not existe:
            connection.execute(
                sa.text('INSERT INTO rol_permisos (rol_id, permiso_id) VALUES (:rol_id, :permiso_id)'),
                {'rol_id': rol_id, 'permiso_id': permiso_id},
            )


def _quitar(connection, rol_id, claves):
    for clave in claves:
        permiso_id = _id(connection, 'permisos_sistema', clave)
        if permiso_id is not None:
            connection.execute(
                sa.text('DELETE FROM rol_permisos WHERE rol_id = :rol_id AND permiso_id = :permiso_id'),
                {'rol_id': rol_id, 'permiso_id': permiso_id},
            )


def upgrade():
    connection = op.get_bind()
    rol_id = _id(connection, 'roles_sistema', ROL)
    if rol_id is None:
        return
    _quitar(connection, rol_id, QUITAR)
    _dar(connection, rol_id, DAR)


def downgrade():
    connection = op.get_bind()
    rol_id = _id(connection, 'roles_sistema', ROL)
    if rol_id is None:
        return
    _quitar(connection, rol_id, DAR)
    _dar(connection, rol_id, QUITAR)
