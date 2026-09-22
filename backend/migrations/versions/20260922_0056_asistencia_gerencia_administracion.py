"""Control de asistencia: lo ven también Gerencia y Administración.

Revision ID: 20260922_0056
Revises: 20260922_0055

Hasta ahora el módulo era exclusivo del administrador del sistema
(``20260917_0047``). Quién entró, a qué hora y cuántas horas extras hizo es
información de personal: la consultan Gerencia y Administración, y nadie más.

Sólo se concede la LECTURA. ``attendance.manage`` —emparejar personas con su
número de empleado del terminal y emitir el token del agente— sigue siendo del
administrador del sistema, porque es configuración del módulo y no consulta.

La bajada retira el permiso de esos dos roles y deja el del administrador del
sistema intacto: quitarlo también dejaría el módulo sin nadie que lo vea.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260922_0056'
down_revision = '20260922_0055'
branch_labels = None
depends_on = None


PERMISSION = 'attendance.view'
ROLE_KEYS = ('gerencia', 'administracion')
MANAGE_PERMISSION = 'attendance.manage'
OLD_MANAGE_NAME = 'Administrar padrón y terminales de asistencia'
NEW_MANAGE_NAME = 'Administrar personal y terminales de asistencia'


def _role_ids(connection):
    rows = connection.execute(
        sa.text('SELECT clave, id FROM roles_sistema WHERE clave IN :claves')
        .bindparams(sa.bindparam('claves', expanding=True)),
        {'claves': list(ROLE_KEYS)},
    ).all()
    return {clave: role_id for clave, role_id in rows}


def upgrade():
    connection = op.get_bind()
    connection.execute(
        sa.text(
            'UPDATE permisos_sistema SET nombre = :nuevo '
            'WHERE clave = :clave AND nombre = :anterior'
        ),
        {'nuevo': NEW_MANAGE_NAME, 'clave': MANAGE_PERMISSION, 'anterior': OLD_MANAGE_NAME},
    )
    permission_id = connection.execute(
        sa.text('SELECT id FROM permisos_sistema WHERE clave = :clave'),
        {'clave': PERMISSION},
    ).scalar()
    if permission_id is None:
        # El permiso nace en 20260917_0047; si la base no lo tiene, tampoco
        # tiene el módulo y no hay nada que conceder.
        return
    for role_id in _role_ids(connection).values():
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
            'UPDATE permisos_sistema SET nombre = :anterior '
            'WHERE clave = :clave AND nombre = :nuevo'
        ),
        {'anterior': OLD_MANAGE_NAME, 'clave': MANAGE_PERMISSION, 'nuevo': NEW_MANAGE_NAME},
    )
    role_ids = list(_role_ids(connection).values())
    if not role_ids:
        return
    connection.execute(
        sa.text(
            'DELETE FROM rol_permisos WHERE permiso_id IN '
            '(SELECT id FROM permisos_sistema WHERE clave = :clave) '
            'AND rol_id IN :roles'
        ).bindparams(sa.bindparam('roles', expanding=True)),
        {'clave': PERMISSION, 'roles': role_ids},
    )
