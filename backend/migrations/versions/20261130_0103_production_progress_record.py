"""Permitir que la planta registre el avance diario de producción.

Revision ID: 20261130_0103
Revises: 20261129_0102

Crea ``production.progress.record`` (mover piezas, guardar borrador y guardar el
avance del día) separado de ``production.edit`` (lotes, Excel, rutas, personal,
quitar códigos). Lo concede a administrador_sistema, produccion_oficina y
produccion_planta, y da a produccion_planta ``production.order.view`` para abrir
la producción de una OT, y ``messages.view`` / ``messages.write`` para reportar
por la mensajería de la OT. No retira ningún permiso existente.
"""
from alembic import op
import sqlalchemy as sa

revision = '20261130_0103'
down_revision = '20261129_0102'
branch_labels = None
depends_on = None

PERMISO_CLAVE = 'production.progress.record'
PERMISO_NOMBRE = 'Registrar el avance diario de producción'
CONCESIONES = (
    ('administrador_sistema', PERMISO_CLAVE),
    ('produccion_oficina', PERMISO_CLAVE),
    ('produccion_planta', PERMISO_CLAVE),
    ('produccion_planta', 'production.order.view'),
    ('produccion_planta', 'messages.view'),
    ('produccion_planta', 'messages.write'),
)


def _permiso_id(connection, clave):
    return connection.execute(
        sa.text('SELECT id FROM permisos_sistema WHERE clave = :clave'), {'clave': clave},
    ).scalar()


def upgrade():
    connection = op.get_bind()
    if _permiso_id(connection, PERMISO_CLAVE) is None:
        connection.execute(
            sa.text('INSERT INTO permisos_sistema (clave, nombre) VALUES (:clave, :nombre)'),
            {'clave': PERMISO_CLAVE, 'nombre': PERMISO_NOMBRE},
        )
    for rol_clave, permiso_clave in CONCESIONES:
        rol_id = connection.execute(
            sa.text('SELECT id FROM roles_sistema WHERE clave = :clave'), {'clave': rol_clave},
        ).scalar()
        permiso_id = _permiso_id(connection, permiso_clave)
        if rol_id is None or permiso_id is None:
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


def downgrade():
    connection = op.get_bind()
    permiso_id = _permiso_id(connection, PERMISO_CLAVE)
    if permiso_id is not None:
        connection.execute(sa.text('DELETE FROM rol_permisos WHERE permiso_id = :pid'), {'pid': permiso_id})
        connection.execute(sa.text('DELETE FROM permisos_sistema WHERE id = :pid'), {'pid': permiso_id})
    rol_id = connection.execute(
        sa.text("SELECT id FROM roles_sistema WHERE clave = 'produccion_planta'"),
    ).scalar()
    for clave in ('production.order.view', 'messages.view', 'messages.write'):
        permiso_id = _permiso_id(connection, clave)
        if rol_id is not None and permiso_id is not None:
            connection.execute(
                sa.text('DELETE FROM rol_permisos WHERE rol_id = :rol_id AND permiso_id = :permiso_id'),
                {'rol_id': rol_id, 'permiso_id': permiso_id},
            )
