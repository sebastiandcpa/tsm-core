"""De dónde viene una OT: cuándo se creó, qué documento la originó y qué prometió.

Revision ID: 20260912_0039
Revises: 20260912_0038

``catalogo_ot`` está congelada —exactamente las 14 columnas de las revisiones
0001..0014—, así que nada de esto puede vivir en ella. ``ot_origen`` es su
satélite 1:1, igual que ``ot_ciclo_vida`` y ``ot_produccion_meta``.

Qué resuelve:

* **Fecha de creación.** No existía. Crear una OT no dejaba ningún rastro: ni
  bitácora, ni evento, ni fecha. El sistema no podía responder «¿cuándo se creó
  esta OT?».
* **Documento de origen.** El formulario «ORDEN DE TRABAJO» trae número, fecha
  de emisión, área responsable y lugar de entrega, y todo eso se descartaba.
* **Compromiso original inmutable.** ``catalogo_ot.fecha_termino`` se
  sobrescribía en cada reprogramación, así que desde la primera el compromiso
  inicial era irrecuperable y el cumplimiento frente al cliente, incalculable.

Sobre el relleno, que es la parte delicada
------------------------------------------

Ninguna fecha se inventa. Cuando el dato no existe se deja NULL, y cuando se
deduce de un rastro indirecto se marca como tal:

* ``fecha_creacion_ot`` se aproxima con la creación del primer Packing List de
  la OT y, si no hay, con la primera línea de su bitácora. Las dos son
  posteriores a la creación real, así que la fila queda con
  ``fecha_creacion_estimada``. Una OT sin ninguna de las dos queda en NULL: «no
  se sabe» es una respuesta honesta y «hoy» no lo sería.
* ``comp_termino_original`` se copia de ``catalogo_ot.fecha_termino``. Para una
  OT ya reprogramada ese valor es el vigente, no el original, y el original se
  perdió para siempre. Esas OT se detectan por sus líneas de bitácora
  «Actualizó la fecha de término…», único rastro que dejaba el código anterior,
  y quedan marcadas con ``comp_termino_incierto``.

La marca importa más que el valor: un indicador de cumplimiento calculado sobre
una fecha incierta debe poder decir que lo es, en lugar de presentar un número
con una precisión que no tiene.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260912_0039'
down_revision = '20260912_0038'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'ot_origen',
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('fecha_creacion_ot', sa.DateTime(), nullable=True),
        sa.Column(
            'fecha_creacion_estimada', sa.Boolean(), nullable=False,
            server_default=sa.false(),
        ),
        sa.Column('doc_tipo', sa.String(length=40), nullable=True),
        sa.Column('doc_numero', sa.String(length=80), nullable=True),
        sa.Column('doc_fecha_emision', sa.Date(), nullable=True),
        sa.Column('comp_termino_original', sa.Date(), nullable=True),
        sa.Column(
            'comp_termino_incierto', sa.Boolean(), nullable=False,
            server_default=sa.false(),
        ),
        sa.Column('area_responsable', sa.String(length=60), nullable=True),
        sa.Column('lugar_entrega', sa.String(length=120), nullable=True),
        sa.Column('documento_id', sa.Integer(), nullable=True),
        sa.Column(
            'fecha_actualizacion', sa.DateTime(), nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(
            ['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['documento_id'], ['documentos_seguimiento.id'], ondelete='SET NULL',
        ),
        sa.PrimaryKeyConstraint('ot_id'),
    )
    op.create_index('ix_ot_origen_doc_numero', 'ot_origen', ['doc_numero'])

    # Una fila por OT, archivadas incluidas: su historia sigue siendo
    # consultable y borrar su origen sería otra pérdida más.
    op.execute(sa.text("""
        INSERT INTO ot_origen (
            ot_id, fecha_creacion_ot, fecha_creacion_estimada,
            comp_termino_original, comp_termino_incierto
        )
        SELECT
            ot.item,
            aprox.momento,
            CASE WHEN aprox.momento IS NULL THEN FALSE ELSE TRUE END,
            ot.fecha_termino,
            COALESCE(reprogramada.hubo, FALSE)
        FROM catalogo_ot AS ot
        LEFT JOIN LATERAL (
            SELECT LEAST(
                (SELECT MIN(pl.fecha_creacion) FROM packing_lists AS pl
                  WHERE pl.ot_id = ot.item),
                (SELECT MIN(b.fecha_creacion) FROM bitacora_ot AS b
                  WHERE b.ot_id = ot.item)
            ) AS momento
        ) AS aprox ON TRUE
        LEFT JOIN LATERAL (
            SELECT TRUE AS hubo
            FROM bitacora_ot AS b
            WHERE b.ot_id = ot.item
              AND b.mensaje LIKE 'Actualiz%fecha de t%rmino%'
            LIMIT 1
        ) AS reprogramada ON TRUE
    """))


def downgrade():
    op.drop_index('ix_ot_origen_doc_numero', table_name='ot_origen')
    op.drop_table('ot_origen')
