"""Grupo «Sin asignar» en el padrón de asistencia.

Revision ID: 20260928_0072
Revises: 20260926_0071

Quien se registra en el terminal llega a TSM Core sólo con número de empleado
y nombre. Hasta ahora la sincronización le ponía un área por descarte —«Oficina
SAC» a quien no estaba en el directorio de producción—, y ese dato inventado
había que corregirlo a mano. Desde esta revisión llega «Sin asignar» y el área
la decide RR. HH.

Qué hace
--------

* Amplía ``ck_attendance_people_group`` con ``UNASSIGNED``.

Qué no hace
-----------

* No mueve a nadie: las personas ya registradas conservan su grupo.

El ``downgrade`` vuelve a la lista anterior; falla si queda alguien sin asignar,
a propósito: antes hay que ubicarlo.
"""

from alembic import op


revision = '20260928_0072'
down_revision = '20260926_0071'
branch_labels = None
depends_on = None

BEFORE = "attendance_group IN ('OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING')"
AFTER = "attendance_group IN ('OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING', 'UNASSIGNED')"


def upgrade():
    with op.batch_alter_table('attendance_people') as batch:
        batch.drop_constraint('ck_attendance_people_group', type_='check')
        batch.create_check_constraint('ck_attendance_people_group', AFTER)


def downgrade():
    with op.batch_alter_table('attendance_people') as batch:
        batch.drop_constraint('ck_attendance_people_group', type_='check')
        batch.create_check_constraint('ck_attendance_people_group', BEFORE)
