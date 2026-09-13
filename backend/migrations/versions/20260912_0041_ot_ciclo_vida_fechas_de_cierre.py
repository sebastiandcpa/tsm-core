"""El ciclo de vida gana las dos fechas de sus finales.

Revision ID: 20260912_0041
Revises: 20260912_0040

``ot_ciclo_vida`` sabía en qué estado terminó una OT, pero no desde cuándo.
Con eso «la producción terminó cuatro días tarde» no era una consulta sino una
lectura a ojo de la bitácora, y «se cerró tarde» no era nada: el momento del
cierre no se guardaba en ninguna parte.

El relleno es **exacto, no estimado**
-------------------------------------

``production_lifecycle.transition()`` ya escribía una línea en ``bitacora_ot``
con ``tipo = 'lifecycle'`` y un mensaje que empieza por ``PRODUCTION_COMPLETED:``
o ``OT_CLOSED:``, en la misma transacción que la transición. Su
``fecha_creacion`` es, por tanto, el instante real del hecho y no una
aproximación: no hace falta marcar estas filas como inciertas, al contrario que
la fecha de creación de ``ot_origen``.

Se toma la primera línea de cada tipo (``MIN``) porque la transición es
idempotente —repetirla no vuelve a escribir— y porque si alguna vez hubo un
reintento, el final es cuando ocurrió la primera vez.

Una OT cuyo estado es COMPLETADA o CERRADA pero que no tenga la línea
correspondiente queda en NULL. Es el caso de las OT que llegaron a ese estado
antes de que existiera la bitácora de ciclo de vida, y NULL dice la verdad:
terminó, no sabemos cuándo. Inventar una fecha ahí sería exactamente lo que
esta arquitectura existe para evitar.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260912_0041'
down_revision = '20260912_0040'
branch_labels = None
depends_on = None


#: Prefijo del mensaje que escribe cada transición, y la columna que rellena.
ORIGEN = (
    ('fecha_produccion_terminada', 'PRODUCTION_COMPLETED:%'),
    ('fecha_cierre', 'OT_CLOSED:%'),
)


def upgrade():
    op.add_column(
        'ot_ciclo_vida',
        sa.Column('fecha_produccion_terminada', sa.DateTime(), nullable=True),
    )
    op.add_column(
        'ot_ciclo_vida',
        sa.Column('fecha_cierre', sa.DateTime(), nullable=True),
    )

    for columna, prefijo in ORIGEN:
        op.execute(sa.text(f"""
            UPDATE ot_ciclo_vida AS cv
            SET {columna} = origen.momento
            FROM (
                SELECT ot_id, MIN(fecha_creacion) AS momento
                FROM bitacora_ot
                WHERE tipo = 'lifecycle' AND mensaje LIKE :prefijo
                GROUP BY ot_id
            ) AS origen
            WHERE origen.ot_id = cv.ot_id
        """).bindparams(prefijo=prefijo))


def downgrade():
    op.drop_column('ot_ciclo_vida', 'fecha_cierre')
    op.drop_column('ot_ciclo_vida', 'fecha_produccion_terminada')
