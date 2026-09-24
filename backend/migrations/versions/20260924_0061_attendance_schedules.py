"""Horarios de trabajo configurables y jornada por turno.

Revision ID: 20260924_0061
Revises: 20260923_0060

Hasta aquí los horarios estaban escritos en el código: planta 07:00–16:00,
oficina 08:30–18:30 y dos turnos nocturnos fijos. La planta tiene más: quien
entra a las 8:00, quien sale a las 19:00, quien viene el sábado sólo por la
mañana. Esta migración los vuelve un catálogo que administra RR. HH.

- ``attendance_schedules`` y ``attendance_schedule_days``: el horario y su
  franja por día de la semana. Se siembran los dos habituales (planta y
  oficina) y los dos nocturnos que ya existían, con los mismos valores con que
  se calculaba hasta ahora.
- ``attendance_shift_assignments.schedule_id``: cada asignación apunta a un
  horario. Las asignaciones nocturnas existentes se traducen a su horario
  sembrado; ``shift_code`` queda como rastro y deja de ser obligatorio.
- ``attendance_events.direction_inferred``: si el sentido de la marcación lo
  declaró el terminal o se dedujo. Las marcaciones existentes quedan en nulo:
  no se sabe, y la lectura las trata como deducidas.

No modifica ninguna marcación, persona ni justificación.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260924_0061'
down_revision = '20260923_0060'
branch_labels = None
depends_on = None


def _day(weekday, start, end, jornal, break_start, break_end):
    return {
        'weekday': weekday, 'start_minute': start, 'end_minute': end,
        'break_start_minute': break_start, 'break_end_minute': break_end,
        'jornal_minutes': jornal,
    }


#: (nombre, alcance habitual, código anterior, días). Mismos valores que usaba
#: el código: ver ``services.attendance_schedules.BUILTIN_DEFAULTS`` y el
#: ``shift_window`` que reemplaza.
SEED = (
    ('Planta', 'PLANT', None, [_day(weekday, 420, 960, 480, 720, 780) for weekday in range(6)]),
    ('Oficina', 'OFFICE', None, [_day(weekday, 510, 1110, 540, 720, 780) for weekday in range(5)]),
    ('Noche 19:00–04:00', None, 'NIGHT_19_04', [_day(weekday, 1140, 240, 480, 0, 60) for weekday in range(6)]),
    ('Noche 18:00–03:00', None, 'NIGHT_18_03', [_day(weekday, 1080, 180, 480, 1380, 0) for weekday in range(6)]),
)


def upgrade():
    op.create_table(
        'attendance_schedules',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('name', sa.String(80), nullable=False),
        sa.Column('default_scope', sa.String(10), nullable=True),
        sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint(
            "default_scope IS NULL OR default_scope IN ('PLANT', 'OFFICE')",
            name='ck_attendance_schedule_scope',
        ),
        sa.UniqueConstraint('name', name='uq_attendance_schedule_name'),
        sa.UniqueConstraint('default_scope', name='uq_attendance_schedule_scope'),
    )
    op.create_table(
        'attendance_schedule_days',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column(
            'schedule_id', sa.Integer(),
            sa.ForeignKey('attendance_schedules.id', ondelete='CASCADE'), nullable=False,
        ),
        sa.Column('weekday', sa.Integer(), nullable=False),
        sa.Column('start_minute', sa.Integer(), nullable=False),
        sa.Column('end_minute', sa.Integer(), nullable=False),
        sa.Column('break_start_minute', sa.Integer(), nullable=True),
        sa.Column('break_end_minute', sa.Integer(), nullable=True),
        sa.Column('jornal_minutes', sa.Integer(), nullable=False),
        sa.UniqueConstraint('schedule_id', 'weekday', name='uq_attendance_schedule_weekday'),
        sa.CheckConstraint('weekday >= 0 AND weekday <= 6', name='ck_attendance_schedule_weekday'),
        sa.CheckConstraint(
            'start_minute >= 0 AND start_minute < 1440 AND end_minute >= 0 AND end_minute < 1440',
            name='ck_attendance_schedule_minutes',
        ),
        sa.CheckConstraint(
            '(break_start_minute IS NULL AND break_end_minute IS NULL) OR '
            '(break_start_minute >= 0 AND break_start_minute < 1440 '
            'AND break_end_minute >= 0 AND break_end_minute < 1440)',
            name='ck_attendance_schedule_break',
        ),
        sa.CheckConstraint(
            'jornal_minutes >= 0 AND jornal_minutes <= 1440',
            name='ck_attendance_schedule_jornal',
        ),
    )

    connection = op.get_bind()
    schedules = sa.table(
        'attendance_schedules',
        sa.column('id', sa.Integer()), sa.column('name', sa.String()),
        sa.column('default_scope', sa.String()), sa.column('active', sa.Boolean()),
    )
    days = sa.table(
        'attendance_schedule_days',
        sa.column('schedule_id', sa.Integer()), sa.column('weekday', sa.Integer()),
        sa.column('start_minute', sa.Integer()), sa.column('end_minute', sa.Integer()),
        sa.column('break_start_minute', sa.Integer()), sa.column('break_end_minute', sa.Integer()),
        sa.column('jornal_minutes', sa.Integer()),
    )
    legacy_codes = {}
    for name, scope, code, rows in SEED:
        connection.execute(schedules.insert().values(name=name, default_scope=scope, active=True))
        schedule_id = connection.execute(
            sa.select(schedules.c.id).where(schedules.c.name == name)
        ).scalar_one()
        connection.execute(days.insert(), [{**row, 'schedule_id': schedule_id} for row in rows])
        if code:
            legacy_codes[code] = schedule_id

    with op.batch_alter_table('attendance_shift_assignments') as batch:
        batch.add_column(sa.Column('schedule_id', sa.Integer(), nullable=True))

    assignments = sa.table(
        'attendance_shift_assignments',
        sa.column('shift_code', sa.String()), sa.column('schedule_id', sa.Integer()),
    )
    for code, schedule_id in legacy_codes.items():
        connection.execute(
            assignments.update().where(assignments.c.shift_code == code).values(schedule_id=schedule_id)
        )
    unmapped = connection.execute(
        sa.select(sa.func.count()).select_from(assignments).where(assignments.c.schedule_id.is_(None))
    ).scalar_one()
    if unmapped:
        raise RuntimeError(
            f'{unmapped} asignación(es) de turno con un código desconocido; revisar antes de migrar.'
        )

    with op.batch_alter_table('attendance_shift_assignments') as batch:
        batch.drop_constraint('ck_attendance_shift_code', type_='check')
        batch.alter_column('shift_code', existing_type=sa.String(20), nullable=True)
        batch.alter_column('schedule_id', existing_type=sa.Integer(), nullable=False)
        batch.create_foreign_key(
            'fk_attendance_shift_assignments_schedule', 'attendance_schedules',
            ['schedule_id'], ['id'], ondelete='RESTRICT',
        )

    with op.batch_alter_table('attendance_events') as batch:
        batch.add_column(sa.Column('direction_inferred', sa.Boolean(), nullable=True))


def downgrade():
    connection = op.get_bind()
    schedules = sa.table('attendance_schedules', sa.column('id', sa.Integer()), sa.column('name', sa.String()))
    assignments = sa.table(
        'attendance_shift_assignments',
        sa.column('shift_code', sa.String()), sa.column('schedule_id', sa.Integer()),
    )
    for name, _scope, code, _rows in SEED:
        if not code:
            continue
        schedule_id = connection.execute(
            sa.select(schedules.c.id).where(schedules.c.name == name)
        ).scalar()
        if schedule_id is not None:
            connection.execute(
                assignments.update().where(assignments.c.schedule_id == schedule_id).values(shift_code=code)
            )
    # Una asignación a un horario creado después no tiene código anterior. No
    # se borra para poder bajar: se detiene y se decide a mano.
    orphaned = connection.execute(
        sa.select(sa.func.count()).select_from(assignments).where(assignments.c.shift_code.is_(None))
    ).scalar_one()
    if orphaned:
        raise RuntimeError(
            f'{orphaned} asignación(es) usan horarios sin equivalente anterior; '
            'quítalas antes de revertir esta migración.'
        )

    with op.batch_alter_table('attendance_events') as batch:
        batch.drop_column('direction_inferred')
    with op.batch_alter_table('attendance_shift_assignments') as batch:
        batch.drop_constraint('fk_attendance_shift_assignments_schedule', type_='foreignkey')
        batch.drop_column('schedule_id')
        batch.alter_column('shift_code', existing_type=sa.String(20), nullable=False)
        batch.create_check_constraint(
            'ck_attendance_shift_code', "shift_code IN ('NIGHT_19_04', 'NIGHT_18_03')",
        )
    op.drop_table('attendance_schedule_days')
    op.drop_table('attendance_schedules')
