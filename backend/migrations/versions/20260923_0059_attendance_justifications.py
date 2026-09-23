"""Justificación de jornadas: por qué alguien no marcó, y qué trabajó.

Revision ID: 20260923_0059
Revises: 20260922_0058

La lectura de la puerta no alcanza para cerrar una jornada. Quien se va a obra
trabaja, pero el terminal no lo ve, y hasta ahora el módulo lo mostraba como
«sin registro · por verificar»: una acusación de falta contra alguien que
estuvo trabajando.

Esta tabla guarda el motivo al lado de la marcación, sin tocarla:
``attendance_events`` sigue siendo el registro intacto de lo que entregó el
equipo. Las horas que la justificación puede traer son **cargadas a mano** y se
informan como tales en toda la aplicación.

Estrena permiso propio, ``attendance.justify``, porque no es administrar el
padrón ni los terminales: es el trabajo diario de RR. HH. Se concede a
Administración y al administrador del sistema; Gerencia sigue viendo todo sin
editar nada.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260923_0059'
down_revision = '20260922_0058'
branch_labels = None
depends_on = None


PERMISSION = ('attendance.justify', 'Justificar jornadas de asistencia')
ROLE_KEYS = ('administracion', 'administrador_sistema')


def upgrade():
    op.create_table(
        'attendance_justifications',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('person_id', sa.Integer(), nullable=False),
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('reason', sa.String(length=20), nullable=False),
        sa.Column('note', sa.String(length=500), nullable=False, server_default=''),
        sa.Column('jornal_minutes', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('overtime_minutes', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('created_by', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['person_id'], ['attendance_people.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['created_by'], ['usuarios.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('person_id', 'day', name='uq_attendance_justification_day'),
        sa.CheckConstraint(
            "reason IN ('OBRA', 'COMISION', 'PERMISO', 'VACACIONES', "
            "'DESCANSO_MEDICO', 'FALTA', 'OTRO')",
            name='ck_attendance_justification_reason',
        ),
        sa.CheckConstraint(
            'jornal_minutes >= 0 AND jornal_minutes <= 1440 '
            'AND overtime_minutes >= 0 AND overtime_minutes <= 1440',
            name='ck_attendance_justification_minutes',
        ),
    )
    op.create_index(
        'ix_attendance_justifications_day', 'attendance_justifications', ['day'],
    )

    connection = op.get_bind()
    key, name = PERMISSION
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
    roles = connection.execute(
        sa.text('SELECT id FROM roles_sistema WHERE clave IN :claves')
        .bindparams(sa.bindparam('claves', expanding=True)),
        {'claves': list(ROLE_KEYS)},
    ).scalars().all()
    for role_id in roles:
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
        {'clave': PERMISSION[0]},
    )
    connection.execute(
        sa.text('DELETE FROM permisos_sistema WHERE clave = :clave'),
        {'clave': PERMISSION[0]},
    )
    op.drop_index('ix_attendance_justifications_day', table_name='attendance_justifications')
    op.drop_table('attendance_justifications')
