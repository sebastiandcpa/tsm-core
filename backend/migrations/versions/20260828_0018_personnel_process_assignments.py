"""Normalize personnel assignments by element process.

Revision ID: 20260828_0018
Revises: 20260824_0017

Reconciled twice over:

* ``asignaciones_personal_proceso`` may already exist because the retired
  runtime auto-repair created it from the model metadata, so the table, its
  indexes and ``uq_asignacion_personal_avance`` are each created only when
  missing.
* ``catalogo_ot`` is structurally frozen.  The original revision forced
  ``fecha_termino`` NOT NULL, backfilled it from ``fecha_iniciado`` and added
  ``ck_catalogo_ot_periodo_programado``.  All three are removed: the scheduled
  period stays nullable and is validated by the application instead.
"""

from alembic import op
import sqlalchemy as sa

from utils.migration_introspection import (
    has_constraint,
    has_index,
    has_table,
)


revision = '20260828_0018'
down_revision = '20260824_0017'
branch_labels = None
depends_on = None


REPORTING_VIEW_SQL = """
CREATE VIEW vw_ot_personal_produccion AS
SELECT
    ot.item AS ot_id,
    ot.ot,
    ot.cliente,
    ot.fecha_iniciado AS fecha_inicio_ot,
    ot.fecha_termino AS fecha_termino_ot,
    pl.id AS packing_list_id,
    pl.nombre AS packing_list,
    pl.site,
    componente.id AS componente_id,
    componente.marca AS codigo_elemento,
    componente.descripcion AS elemento,
    componente.cantidad AS cantidad_elemento,
    proceso.id AS proceso_id,
    proceso.codigo AS proceso_codigo,
    proceso.nombre AS proceso,
    avance.orden AS orden_proceso,
    avance.aplica,
    avance.cantidad_completada,
    avance.fecha_inicio,
    avance.fecha_fin AS fecha_termino,
    personal.id AS personal_id,
    personal.nombre AS personal,
    personal.activo AS personal_activo,
    asignacion.asignado_por_id,
    asignacion.fecha_creacion AS fecha_asignacion,
    asignacion.fecha_actualizacion
FROM asignaciones_personal_proceso asignacion
JOIN avance_elemento_proceso avance
  ON avance.id = asignacion.avance_id
JOIN personal_produccion personal
  ON personal.id = asignacion.personal_id
JOIN procesos_produccion proceso
  ON proceso.id = avance.proceso_id
JOIN componentes_ot componente
  ON componente.id = avance.componente_id
JOIN packing_lists pl
  ON pl.id = componente.pl_id
JOIN catalogo_ot ot
  ON ot.item = pl.ot_id
WHERE pl.archivado = false
"""


def upgrade():
    bind = op.get_bind()

    if not has_table(bind, 'asignaciones_personal_proceso'):
        op.create_table(
            'asignaciones_personal_proceso',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('avance_id', sa.Integer(), nullable=False),
            sa.Column('personal_id', sa.Integer(), nullable=False),
            sa.Column('asignado_por_id', sa.Integer(), nullable=True),
            sa.Column(
                'fecha_creacion',
                sa.DateTime(),
                nullable=False,
                server_default=sa.text('CURRENT_TIMESTAMP'),
            ),
            sa.Column(
                'fecha_actualizacion',
                sa.DateTime(),
                nullable=False,
                server_default=sa.text('CURRENT_TIMESTAMP'),
            ),
            sa.ForeignKeyConstraint(
                ['avance_id'],
                ['avance_elemento_proceso.id'],
                ondelete='CASCADE',
            ),
            sa.ForeignKeyConstraint(
                ['personal_id'],
                ['personal_produccion.id'],
                ondelete='RESTRICT',
            ),
            sa.ForeignKeyConstraint(
                ['asignado_por_id'],
                ['usuarios.id'],
                ondelete='SET NULL',
            ),
            sa.UniqueConstraint(
                'avance_id',
                'personal_id',
                name='uq_asignacion_personal_avance',
            ),
        )
    elif not has_constraint(
        bind, 'asignaciones_personal_proceso', 'uq_asignacion_personal_avance'
    ):
        # A runtime-created table carries the model indexes but not this
        # constraint; 20260830_0024 expects to find it before relaxing it.
        op.create_unique_constraint(
            'uq_asignacion_personal_avance',
            'asignaciones_personal_proceso',
            ['avance_id', 'personal_id'],
        )

    for index, columns in (
        ('ix_asignaciones_personal_avance', ['avance_id']),
        (
            'ix_asignaciones_personal_personal_avance',
            ['personal_id', 'avance_id'],
        ),
    ):
        if not has_index(bind, 'asignaciones_personal_proceso', index):
            op.create_index(index, 'asignaciones_personal_proceso', columns)

    # catalogo_ot is structurally frozen: no fecha_termino backfill, no NOT
    # NULL promotion and no ck_catalogo_ot_periodo_programado.

    op.execute('DROP VIEW IF EXISTS vw_ot_personal_produccion')
    op.execute(REPORTING_VIEW_SQL)


def downgrade():
    bind = op.get_bind()
    op.execute('DROP VIEW IF EXISTS vw_ot_personal_produccion')
    for index in (
        'ix_asignaciones_personal_personal_avance',
        'ix_asignaciones_personal_avance',
    ):
        if has_index(bind, 'asignaciones_personal_proceso', index):
            op.drop_index(index, table_name='asignaciones_personal_proceso')
    if has_table(bind, 'asignaciones_personal_proceso'):
        op.drop_table('asignaciones_personal_proceso')
