"""Recursos Humanos: rol propio y terminales fuera de su alcance.

Revision ID: 20260923_0060
Revises: 20260923_0059

Control de asistencia deja de ser una pantalla que Administración administra de
paso y pasa a tener a su responsable dentro del sistema:

- **Recursos Humanos** nace con el módulo entero salvo los terminales: padrón,
  turnos, feriados y justificación de jornadas. Fuera de asistencia no ve nada.
- **Administración** conserva sólo la lectura. Es la jefatura de RR. HH.: quien
  revisa el registro de horas no debería poder corregirlo sin dejar de ser
  control, así que ``attendance.justify`` sale de sus permisos.
- ``attendance.devices.manage`` estrena llave. Dar de alta un equipo o rotar el
  token del agente deja marcaciones sin entregar si sale mal; es soporte, no
  personal, y queda sólo con el administrador del sistema.

La bajada devuelve ``attendance.justify`` a Administración, retira el permiso
nuevo y desactiva el rol sin borrarlo: un rol eliminado se llevaría por delante
la asignación de los usuarios que ya lo tengan.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260923_0060'
down_revision = '20260923_0059'
branch_labels = None
depends_on = None


ROLE_KEY = 'recursos_humanos'
ROLE_NAME = 'Recursos Humanos'
ROLE_PERMISSIONS = ('attendance.view', 'attendance.manage', 'attendance.justify')

DEVICES_PERMISSION = ('attendance.devices.manage',
                      'Administrar terminales de asistencia')

# `attendance.manage` deja de cubrir los terminales, así que su nombre en la
# pantalla de permisos deja de ser cierto.
MANAGE_PERMISSION = 'attendance.manage'
MANAGE_OLD_NAME = 'Administrar personal y terminales de asistencia'
MANAGE_NEW_NAME = 'Administrar padrón, turnos y feriados de asistencia'


def _permission_id(connection, clave):
    return connection.execute(
        sa.text('SELECT id FROM permisos_sistema WHERE clave = :clave'),
        {'clave': clave},
    ).scalar()


def _role_id(connection, clave):
    return connection.execute(
        sa.text('SELECT id FROM roles_sistema WHERE clave = :clave'),
        {'clave': clave},
    ).scalar()


def _grant(connection, role_id, permission_id):
    exists = connection.execute(
        sa.text(
            'SELECT 1 FROM rol_permisos '
            'WHERE rol_id = :rol_id AND permiso_id = :permiso_id'
        ),
        {'rol_id': role_id, 'permiso_id': permission_id},
    ).scalar()
    if not exists:
        connection.execute(
            sa.text(
                'INSERT INTO rol_permisos (rol_id, permiso_id) '
                'VALUES (:rol_id, :permiso_id)'
            ),
            {'rol_id': role_id, 'permiso_id': permission_id},
        )


def _revoke(connection, role_id, permission_id):
    connection.execute(
        sa.text(
            'DELETE FROM rol_permisos '
            'WHERE rol_id = :rol_id AND permiso_id = :permiso_id'
        ),
        {'rol_id': role_id, 'permiso_id': permission_id},
    )


def _rename_manage(connection, desde, hacia):
    connection.execute(
        sa.text(
            'UPDATE permisos_sistema SET nombre = :hacia '
            'WHERE clave = :clave AND nombre = :desde'
        ),
        {'hacia': hacia, 'desde': desde, 'clave': MANAGE_PERMISSION},
    )


def upgrade():
    connection = op.get_bind()
    _rename_manage(connection, MANAGE_OLD_NAME, MANAGE_NEW_NAME)

    clave, nombre = DEVICES_PERMISSION
    devices_id = _permission_id(connection, clave)
    if devices_id is None:
        connection.execute(
            sa.text(
                'INSERT INTO permisos_sistema (clave, nombre) '
                'VALUES (:clave, :nombre)'
            ),
            {'clave': clave, 'nombre': nombre},
        )
        devices_id = _permission_id(connection, clave)

    admin_id = _role_id(connection, 'administrador_sistema')
    if admin_id is not None:
        _grant(connection, admin_id, devices_id)

    role_id = _role_id(connection, ROLE_KEY)
    if role_id is None:
        connection.execute(
            sa.text(
                'INSERT INTO roles_sistema (clave, nombre, activo) '
                'VALUES (:clave, :nombre, true)'
            ),
            {'clave': ROLE_KEY, 'nombre': ROLE_NAME},
        )
        role_id = _role_id(connection, ROLE_KEY)
    else:
        connection.execute(
            sa.text('UPDATE roles_sistema SET activo = true WHERE id = :id'),
            {'id': role_id},
        )

    for key in ROLE_PERMISSIONS:
        permission_id = _permission_id(connection, key)
        # El módulo nace en 20260922_0055; sin sus permisos no hay nada que
        # conceder y el rol queda creado para cuando existan.
        if permission_id is not None:
            _grant(connection, role_id, permission_id)

    administracion_id = _role_id(connection, 'administracion')
    justify_id = _permission_id(connection, 'attendance.justify')
    if administracion_id is not None and justify_id is not None:
        _revoke(connection, administracion_id, justify_id)


def downgrade():
    connection = op.get_bind()
    _rename_manage(connection, MANAGE_NEW_NAME, MANAGE_OLD_NAME)

    administracion_id = _role_id(connection, 'administracion')
    justify_id = _permission_id(connection, 'attendance.justify')
    if administracion_id is not None and justify_id is not None:
        _grant(connection, administracion_id, justify_id)

    role_id = _role_id(connection, ROLE_KEY)
    if role_id is not None:
        connection.execute(
            sa.text('DELETE FROM rol_permisos WHERE rol_id = :id'),
            {'id': role_id},
        )
        # Se desactiva, no se borra: usuarios_roles seguiría apuntando aquí.
        connection.execute(
            sa.text('UPDATE roles_sistema SET activo = false WHERE id = :id'),
            {'id': role_id},
        )

    devices_id = _permission_id(connection, DEVICES_PERMISSION[0])
    if devices_id is not None:
        connection.execute(
            sa.text('DELETE FROM rol_permisos WHERE permiso_id = :id'),
            {'id': devices_id},
        )
        connection.execute(
            sa.text('DELETE FROM permisos_sistema WHERE id = :id'),
            {'id': devices_id},
        )
