"""Vínculo entre el obrero del marcador y su ficha de producción.

Revision ID: 20260925_0069
Revises: 20260925_0068

Control de asistencia y Tareo de producción siguen siendo registros
independientes. Esta revisión sólo agrega:

- ``attendance_people.production_person_id``: a qué ficha de
  ``personal_produccion`` corresponde un obrero del marcador. Es nula mientras
  nadie la elige y vuelve a nula si la ficha de producción se elimina. Una
  ficha de producción pertenece a una sola persona del marcador.
- El permiso ``attendance.labor.compare`` para ver la comparación de horas,
  concedido por ahora sólo al administrador del sistema.

No toca marcaciones, horas, bajas ni fichas existentes: nadie queda vinculado
hasta que alguien lo decide en la pantalla.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260925_0069'
down_revision = '20260925_0068'
branch_labels = None
depends_on = None


PERMISSION = ('attendance.labor.compare', 'Comparar marcador con tareo de producción')
GRANTED_TO = ('administrador_sistema',)


def upgrade():
    with op.batch_alter_table('attendance_people') as batch:
        batch.add_column(sa.Column('production_person_id', sa.Integer(), nullable=True))
        batch.create_foreign_key(
            'fk_attendance_people_production_person', 'personal_produccion',
            ['production_person_id'], ['id'], ondelete='SET NULL',
        )
        batch.create_index(
            'uq_attendance_people_production_person', ['production_person_id'], unique=True,
        )

    connection = op.get_bind()
    connection.execute(
        sa.text(
            'INSERT INTO permisos_sistema (clave, nombre) '
            'VALUES (:clave, :nombre) ON CONFLICT (clave) DO NOTHING'
        ),
        {'clave': PERMISSION[0], 'nombre': PERMISSION[1]},
    )
    permission_id = connection.execute(
        sa.text('SELECT id FROM permisos_sistema WHERE clave = :clave'),
        {'clave': PERMISSION[0]},
    ).scalar_one()
    for role_key in GRANTED_TO:
        role_id = connection.execute(
            sa.text('SELECT id FROM roles_sistema WHERE clave = :clave'),
            {'clave': role_key},
        ).scalar()
        if role_id is None:
            continue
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
            '  (SELECT id FROM permisos_sistema WHERE clave = :clave)'
        ),
        {'clave': PERMISSION[0]},
    )
    connection.execute(
        sa.text('DELETE FROM permisos_sistema WHERE clave = :clave'),
        {'clave': PERMISSION[0]},
    )
    with op.batch_alter_table('attendance_people') as batch:
        batch.drop_index('uq_attendance_people_production_person')
        batch.drop_constraint('fk_attendance_people_production_person', type_='foreignkey')
        batch.drop_column('production_person_id')
