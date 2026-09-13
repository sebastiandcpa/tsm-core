"""El plan de fabricación de una OT, proceso a proceso.

Revision ID: 20260912_0042
Revises: 20260912_0041

``ot_planificacion`` dice entre qué fechas se espera fabricar la OT entera.
Eso alcanza para filtrar un periodo en el Dashboard, pero no para planificar:
la pregunta de taller es «¿qué entra a soldadura el lunes?», y una ventana
global de la OT no la contesta.

Una fila por OT y proceso: unas ocho por OT. Al nivel de componente serían
entre 2.000 y 3.500 por OT —hay entre 252 y 442 componentes— que nadie
mantendría al día, y un plan que nadie mantiene es peor que no tener plan.
Bajar de nivel más adelante es añadir ``pl_id`` o ``componente_id`` anulable,
sin migrar lo ya escrito.

La tabla nace vacía, a propósito
--------------------------------

No hay relleno. No existe ningún dato del que derivar honestamente cuándo se
planificó fabricar cada proceso de cada OT: las fechas de avance dicen cuándo
se hizo, no cuándo se había previsto hacerlo. Rellenar con lo ocurrido daría
un plan que siempre se cumplió al 100%, que es peor que la tabla vacía, porque
parecería información.

Lo que la tabla no guarda
-------------------------

La **secuencia** vive en ``ruta_procesos.orden`` y se deriva al leer: copiarla
aquí crearía el día en que la ruta dice una cosa y el plan otra sin ninguna
regla que diga cuál manda.

Los **kg** salen del Packing List con la misma suma que ya usa el avance
ponderado. La columna existe anulable porque la carga planificada lleva en la
práctica un margen sobre el peso nominal del PL: NULL significa «todo el
alcance», y un valor significa «se planificó esta carga», margen incluido.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260912_0042'
down_revision = '20260912_0041'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'ot_plan_proceso',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('proceso_id', sa.Integer(), nullable=False),
        sa.Column('plan_inicio', sa.Date(), nullable=True),
        sa.Column('plan_fin', sa.Date(), nullable=True),
        sa.Column('kg_planificados', sa.Numeric(14, 4), nullable=True),
        sa.Column(
            'fecha_creacion', sa.DateTime(), nullable=False,
            server_default=sa.text('CURRENT_TIMESTAMP'),
        ),
        sa.Column(
            'fecha_actualizacion', sa.DateTime(), nullable=False,
            server_default=sa.text('CURRENT_TIMESTAMP'),
        ),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        # RESTRICT: un proceso con plan no se borra del catálogo por descuido.
        sa.ForeignKeyConstraint(
            ['proceso_id'], ['procesos_produccion.id'], ondelete='RESTRICT',
        ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('ot_id', 'proceso_id', name='uq_ot_plan_proceso'),
        sa.CheckConstraint(
            'plan_fin IS NULL OR plan_inicio IS NULL OR plan_fin >= plan_inicio',
            name='ck_ot_plan_proceso_periodo',
        ),
        sa.CheckConstraint(
            'kg_planificados IS NULL OR kg_planificados >= 0',
            name='ck_ot_plan_proceso_kg',
        ),
    )
    # La consulta del planificador es «qué entra esta semana», que barre por
    # fecha de inicio y no por OT.
    op.create_index('ix_ot_plan_proceso_inicio', 'ot_plan_proceso', ['plan_inicio'])


def downgrade():
    op.drop_index('ix_ot_plan_proceso_inicio', table_name='ot_plan_proceso')
    op.drop_table('ot_plan_proceso')
