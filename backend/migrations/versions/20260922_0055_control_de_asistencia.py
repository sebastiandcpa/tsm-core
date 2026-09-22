"""Control de asistencia: padrón, terminales y marcaciones reales.

Revision ID: 20260922_0055
Revises: 20260920_0054

El módulo existía como pantalla sin base de datos: el tablero se dibujaba con
personas y marcaciones de demostración que vivían en el navegador. Esta
revisión le da el almacenamiento que necesita para conectarse al terminal
Hikvision DS-K1T342 instalado en la puerta.

Tres tablas, ninguna relacionada con la OT:

- ``attendance_devices``: los terminales. Guardan el hash del token con el que
  el agente local entrega eventos y las dos marcas de tiempo que permiten
  distinguir un equipo caído de una jornada sin movimiento.
- ``attendance_people``: el padrón. ``hikvision_person_id`` es el
  ``employeeNo`` del equipo, la llave que viaja en cada evento; sin ella una
  marcación no se puede atribuir a nadie.
- ``attendance_events``: las marcaciones, histórico inmutable.
  ``UNIQUE(device_id, hikvision_event_id)`` es la llave natural del terminal y
  hace idempotente la reentrega de un rango ya procesado.

No se guarda biometría ni fotografía del evento: la huella y el rostro se
quedan en el dispositivo. Sólo viaja quién marcó, cuándo, dónde y en qué
sentido.

``attendance.manage`` se concede aquí al administrador del sistema. Separar
administrar el padrón de consultarlo permitirá mañana que RR. HH. lea el
tablero sin poder reemitir el token del agente.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260922_0055'
down_revision = '20260920_0054'
branch_labels = None
depends_on = None


PERMISSIONS = (
    ('attendance.manage', 'Administrar padrón y terminales de asistencia'),
)
ROLE_KEY = 'administrador_sistema'


def upgrade():
    op.create_table(
        'attendance_devices',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('name', sa.String(length=80), nullable=False),
        sa.Column(
            'model', sa.String(length=60), nullable=False, server_default='DS-K1T342',
        ),
        sa.Column('location', sa.String(length=120), nullable=False, server_default=''),
        sa.Column('serial_number', sa.String(length=80), nullable=True),
        sa.Column('ip_address', sa.String(length=45), nullable=True),
        sa.Column('ingest_token_hash', sa.String(length=255), nullable=True),
        sa.Column(
            'active', sa.Boolean(), nullable=False, server_default=sa.true(),
        ),
        sa.Column('last_seen_at', sa.DateTime(), nullable=True),
        sa.Column('last_event_at', sa.DateTime(), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint('serial_number', name='uq_attendance_devices_serial'),
    )
    op.create_index('ix_attendance_devices_active', 'attendance_devices', ['active'])

    op.create_table(
        'attendance_people',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('hikvision_person_id', sa.String(length=64), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('document', sa.String(length=20), nullable=False, server_default=''),
        sa.Column('attendance_group', sa.String(length=20), nullable=False),
        sa.Column('position', sa.String(length=120), nullable=True),
        sa.Column(
            'active', sa.Boolean(), nullable=False, server_default=sa.true(),
        ),
        sa.Column(
            'created_at',
            sa.DateTime(),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            'updated_at',
            sa.DateTime(),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint(
            'hikvision_person_id', name='uq_attendance_people_hikvision_id',
        ),
        sa.CheckConstraint(
            "attendance_group IN ('OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING')",
            name='ck_attendance_people_group',
        ),
    )
    op.create_index(
        'ix_attendance_people_group',
        'attendance_people',
        ['attendance_group', 'active'],
    )

    op.create_table(
        'attendance_events',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('person_id', sa.Integer(), nullable=False),
        sa.Column('device_id', sa.Integer(), nullable=False),
        sa.Column('hikvision_event_id', sa.BigInteger(), nullable=True),
        sa.Column('occurred_at', sa.DateTime(), nullable=False),
        sa.Column('event_type', sa.String(length=10), nullable=False),
        sa.Column(
            'received_at',
            sa.DateTime(),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            'source', sa.String(length=10), nullable=False, server_default='DEVICE',
        ),
        sa.ForeignKeyConstraint(
            ['person_id'],
            ['attendance_people.id'],
            name='fk_attendance_events_person',
            ondelete='RESTRICT',
        ),
        sa.ForeignKeyConstraint(
            ['device_id'],
            ['attendance_devices.id'],
            name='fk_attendance_events_device',
            ondelete='RESTRICT',
        ),
        sa.UniqueConstraint(
            'device_id',
            'hikvision_event_id',
            name='uq_attendance_events_device_serial',
        ),
        sa.CheckConstraint(
            "event_type IN ('IN', 'OUT')", name='ck_attendance_events_type',
        ),
        sa.CheckConstraint(
            "source IN ('DEVICE', 'MANUAL')", name='ck_attendance_events_source',
        ),
    )
    op.create_index(
        'ix_attendance_events_occurred_at', 'attendance_events', ['occurred_at'],
    )
    op.create_index(
        'ix_attendance_events_person_occurred',
        'attendance_events',
        ['person_id', 'occurred_at'],
    )

    connection = op.get_bind()
    role_id = connection.execute(
        sa.text('SELECT id FROM roles_sistema WHERE clave = :clave'),
        {'clave': ROLE_KEY},
    ).scalar()
    for key, name in PERMISSIONS:
        connection.execute(
            sa.text(
                'INSERT INTO permisos_sistema (clave, nombre) '
                'VALUES (:clave, :nombre) ON CONFLICT (clave) DO NOTHING'
            ),
            {'clave': key, 'nombre': name},
        )
        if role_id is None:
            continue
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
    for key, _ in PERMISSIONS:
        connection.execute(
            sa.text(
                'DELETE FROM rol_permisos WHERE permiso_id IN '
                '(SELECT id FROM permisos_sistema WHERE clave = :clave)'
            ),
            {'clave': key},
        )
        connection.execute(
            sa.text('DELETE FROM permisos_sistema WHERE clave = :clave'),
            {'clave': key},
        )

    op.drop_index('ix_attendance_events_person_occurred', table_name='attendance_events')
    op.drop_index('ix_attendance_events_occurred_at', table_name='attendance_events')
    op.drop_table('attendance_events')
    op.drop_index('ix_attendance_people_group', table_name='attendance_people')
    op.drop_table('attendance_people')
    op.drop_index('ix_attendance_devices_active', table_name='attendance_devices')
    op.drop_table('attendance_devices')
