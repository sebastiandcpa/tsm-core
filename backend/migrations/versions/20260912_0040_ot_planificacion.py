"""La ventana de fabricación pasa a llamarse plan, y la OT gana prioridad.

Revision ID: 20260912_0040
Revises: 20260912_0039

``ot_produccion_meta`` guardaba dos fechas cuyo significado nadie declaraba:
el endpoint se llama ``fabrication-dates`` a secas y su único consumidor —el
filtro de periodo del Dashboard— las usa como la ventana en la que se espera
fabricar. Eso es un plan. El nombre ahora lo dice.

Qué hace:

* renombra la tabla a ``ot_planificacion`` y sus dos columnas a ``plan_``;
* añade ``comp_termino_vigente``, el compromiso reprogramado, que convive con
  el original inmutable de ``ot_origen``. Se deja NULL mientras no haya
  reprogramación, de modo que «esta OT nunca se reprogramó» sea un hecho
  consultable y no una comparación de igualdad entre dos fechas que podrían
  coincidir por casualidad;
* añade ``plan_despacho``, que no existía en ninguna parte;
* añade ``prioridad_nivel`` y su catálogo.

Sobre la prioridad
------------------

Se guarda un **entero**, no una etiqueta: menor ordena primero, como una cola
de planificador. Las etiquetas viven en ``prioridad_niveles``, así que pasar de
dos niveles a cuatro —o al revés— es insertar o borrar filas, no alterar un
CHECK ni migrar datos. No hay tope de OT prioritarias: la prioridad es un
atributo que el motor de Planeamiento usará como peso junto a la fecha
comprometida y la carga, nunca una exclusión que bloquee a las demás.

El relleno crea una fila por OT que no la tuviera. Sin eso, la prioridad sólo
existiría para las OT a las que alguien ya había tecleado fechas de
fabricación, que son una minoría arbitraria.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260912_0040'
down_revision = '20260912_0039'
branch_labels = None
depends_on = None


#: Cuatro niveles, con el hueco de 10 en 10 para poder intercalar sin migrar.
NIVELES = (
    (10, 'Crítica', 'critical'),
    (20, 'Alta', 'high'),
    (30, 'Media', 'medium'),
    (40, 'Normal', 'normal'),
)

NIVEL_POR_DEFECTO = 40


def upgrade():
    op.rename_table('ot_produccion_meta', 'ot_planificacion')
    op.alter_column(
        'ot_planificacion', 'fecha_inicio_fabricacion',
        new_column_name='plan_inicio_fabricacion',
    )
    op.alter_column(
        'ot_planificacion', 'fecha_fin_produccion',
        new_column_name='plan_termino_fabricacion',
    )
    # El CHECK viaja con la tabla pero conserva el nombre viejo, que dejaría de
    # decir a qué tabla pertenece.
    op.drop_constraint(
        'ck_ot_produccion_meta_periodo', 'ot_planificacion', type_='check',
    )
    op.create_check_constraint(
        'ck_ot_planificacion_periodo',
        'ot_planificacion',
        'plan_termino_fabricacion IS NULL OR plan_inicio_fabricacion IS NULL '
        'OR plan_termino_fabricacion >= plan_inicio_fabricacion',
    )

    op.create_table(
        'prioridad_niveles',
        sa.Column('nivel', sa.SmallInteger(), nullable=False),
        sa.Column('etiqueta', sa.String(length=40), nullable=False),
        sa.Column('tono', sa.String(length=20), nullable=False),
        sa.PrimaryKeyConstraint('nivel'),
        sa.UniqueConstraint('etiqueta', name='uq_prioridad_niveles_etiqueta'),
    )
    op.bulk_insert(
        sa.table(
            'prioridad_niveles',
            sa.column('nivel', sa.SmallInteger),
            sa.column('etiqueta', sa.String),
            sa.column('tono', sa.String),
        ),
        [
            {'nivel': nivel, 'etiqueta': etiqueta, 'tono': tono}
            for nivel, etiqueta, tono in NIVELES
        ],
    )

    op.add_column(
        'ot_planificacion',
        sa.Column('comp_termino_vigente', sa.Date(), nullable=True),
    )
    op.add_column(
        'ot_planificacion',
        sa.Column('plan_despacho', sa.Date(), nullable=True),
    )
    op.add_column(
        'ot_planificacion',
        sa.Column(
            'prioridad_nivel', sa.SmallInteger(), nullable=False,
            server_default=str(NIVEL_POR_DEFECTO),
        ),
    )
    op.create_foreign_key(
        'fk_ot_planificacion_prioridad', 'ot_planificacion',
        'prioridad_niveles', ['prioridad_nivel'], ['nivel'], ondelete='RESTRICT',
    )

    # Una fila por OT. Sin esto la prioridad sólo existiría para las OT a las
    # que alguien ya había tecleado fechas de fabricación.
    op.execute(sa.text("""
        INSERT INTO ot_planificacion (ot_id, prioridad_nivel)
        SELECT ot.item, :nivel
        FROM catalogo_ot AS ot
        WHERE NOT EXISTS (
            SELECT 1 FROM ot_planificacion AS p WHERE p.ot_id = ot.item
        )
    """).bindparams(nivel=NIVEL_POR_DEFECTO))


def downgrade():
    op.drop_constraint(
        'fk_ot_planificacion_prioridad', 'ot_planificacion', type_='foreignkey',
    )
    op.drop_column('ot_planificacion', 'prioridad_nivel')
    op.drop_column('ot_planificacion', 'plan_despacho')
    op.drop_column('ot_planificacion', 'comp_termino_vigente')
    op.drop_table('prioridad_niveles')
    op.drop_constraint(
        'ck_ot_planificacion_periodo', 'ot_planificacion', type_='check',
    )
    op.create_check_constraint(
        'ck_ot_produccion_meta_periodo',
        'ot_planificacion',
        'plan_termino_fabricacion IS NULL OR plan_inicio_fabricacion IS NULL '
        'OR plan_termino_fabricacion >= plan_inicio_fabricacion',
    )
    op.alter_column(
        'ot_planificacion', 'plan_termino_fabricacion',
        new_column_name='fecha_fin_produccion',
    )
    op.alter_column(
        'ot_planificacion', 'plan_inicio_fabricacion',
        new_column_name='fecha_inicio_fabricacion',
    )
    op.rename_table('ot_planificacion', 'ot_produccion_meta')
