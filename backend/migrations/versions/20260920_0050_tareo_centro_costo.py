"""Centro de costo en el tareo y horas-hombre previstas por OT.

Revision ID: 20260920_0050
Revises: 20260920_0049

Parte de las horas de planta no pertenecen a ninguna OT: limpieza, orden,
mantenimiento y trabajos generales que la planta imputa a un centro de costo
(CCO-002 en el registro actual). Esas horas son reales y se pagan, así que no
pueden quedar fuera; tampoco pueden atribuirse a una OT que no las consumió.

- ``registros_tareo_produccion.centro_costo`` admite ese destino y la
  restricción de destino pasa a exigir avance, OT **o** centro de costo.
- ``ot_planificacion.horas_hombre_previstas`` guarda, cuando se conoce, las
  HH con que se cotizó la OT. Nace nula y así se queda mientras nadie la
  complete: ninguna comparación se inventa un valor de referencia.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260920_0050'
down_revision = '20260920_0049'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('registros_tareo_produccion') as batch:
        batch.add_column(sa.Column('centro_costo', sa.String(length=20), nullable=True))
        batch.drop_constraint('ck_tareo_destino', type_='check')
        batch.create_check_constraint(
            'ck_tareo_destino',
            'avance_id IS NOT NULL OR ot_id IS NOT NULL OR centro_costo IS NOT NULL',
        )
    op.create_index(
        'ix_tareo_centro_costo_fecha',
        'registros_tareo_produccion',
        ['centro_costo', 'fecha_trabajo'],
    )

    with op.batch_alter_table('ot_planificacion') as batch:
        batch.add_column(sa.Column('horas_hombre_previstas', sa.Numeric(12, 2), nullable=True))
        batch.create_check_constraint(
            'ck_ot_plan_hh_previstas_positive',
            'horas_hombre_previstas IS NULL OR horas_hombre_previstas > 0',
        )


def downgrade():
    with op.batch_alter_table('ot_planificacion') as batch:
        batch.drop_constraint('ck_ot_plan_hh_previstas_positive', type_='check')
        batch.drop_column('horas_hombre_previstas')

    op.drop_index('ix_tareo_centro_costo_fecha', table_name='registros_tareo_produccion')
    with op.batch_alter_table('registros_tareo_produccion') as batch:
        batch.drop_constraint('ck_tareo_destino', type_='check')
        batch.create_check_constraint(
            'ck_tareo_destino', 'avance_id IS NOT NULL OR ot_id IS NOT NULL',
        )
        batch.drop_column('centro_costo')
