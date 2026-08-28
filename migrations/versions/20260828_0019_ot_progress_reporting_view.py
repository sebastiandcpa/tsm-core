"""Expose production and warehouse progress per work order.

Revision ID: 20260828_0019
Revises: 20260828_0018
"""

from alembic import op


revision = '20260828_0019'
down_revision = '20260828_0018'
branch_labels = None
depends_on = None


OT_PROGRESS_VIEW_SQL = """
CREATE VIEW vw_ot_avances AS
WITH production_component_progress AS (
    SELECT
        pl.ot_id,
        componente.id AS componente_id,
        COALESCE(
            componente.peso_total_kg,
            componente.peso_unitario_kg * componente.cantidad,
            NULLIF(componente.cantidad, 0),
            0
        )::numeric AS peso_fisico,
        CASE
            WHEN SUM(
                CASE
                    WHEN avance.aplica AND proceso.codigo <> 'des'
                    THEN COALESCE(ruta_paso.peso, proceso.peso_default, 0)
                    ELSE 0
                END
            ) > 0
            THEN SUM(
                CASE
                    WHEN avance.aplica AND proceso.codigo <> 'des'
                    THEN (
                        CASE
                            WHEN componente.cantidad > 0
                            THEN LEAST(
                                GREATEST(
                                    COALESCE(avance.cantidad_completada, 0),
                                    0
                                ),
                                componente.cantidad
                            )::numeric / componente.cantidad
                            ELSE 0
                        END
                    ) * COALESCE(ruta_paso.peso, proceso.peso_default, 0)
                    ELSE 0
                END
            ) / SUM(
                CASE
                    WHEN avance.aplica AND proceso.codigo <> 'des'
                    THEN COALESCE(ruta_paso.peso, proceso.peso_default, 0)
                    ELSE 0
                END
            ) * 100
            ELSE 0
        END AS avance_produccion_componente
    FROM componentes_ot componente
    JOIN packing_lists pl ON pl.id = componente.pl_id
    LEFT JOIN avance_elemento_proceso avance
      ON avance.componente_id = componente.id
    LEFT JOIN procesos_produccion proceso
      ON proceso.id = avance.proceso_id
    LEFT JOIN ruta_procesos ruta_paso
      ON ruta_paso.ruta_id = componente.ruta_id
     AND ruta_paso.proceso_id = avance.proceso_id
    WHERE pl.archivado = false
      AND UPPER(COALESCE(componente.categoria, 'FABRICACION')) = 'FABRICACION'
    GROUP BY
        pl.ot_id,
        componente.id,
        componente.peso_total_kg,
        componente.peso_unitario_kg,
        componente.cantidad
),
production_by_ot AS (
    SELECT
        ot_id,
        COUNT(*) AS elementos_produccion,
        CASE
            WHEN SUM(peso_fisico) > 0
            THEN SUM(peso_fisico * avance_produccion_componente)
                 / SUM(peso_fisico)
            ELSE 0
        END AS avance_produccion
    FROM production_component_progress
    GROUP BY ot_id
),
warehouse_by_ot AS (
    SELECT
        pl.ot_id,
        COUNT(componente.id) AS requerimientos_almacen,
        SUM(
            CASE
                WHEN COALESCE(componente.estado_suministro, 'Pendiente')
                     <> 'No requerido'
                THEN COALESCE(componente.cantidad, 0)
                ELSE 0
            END
        )::numeric AS cantidad_gestionable,
        SUM(
            COALESCE(componente.cantidad, 0) *
            CASE COALESCE(componente.estado_suministro, 'Pendiente')
                WHEN 'En compra' THEN 0.25
                WHEN 'Comprado' THEN 0.50
                WHEN 'En almacén' THEN 0.75
                WHEN 'Despachado' THEN 1.00
                ELSE 0.00
            END
        )::numeric AS cantidad_avanzada
    FROM componentes_ot componente
    JOIN packing_lists pl ON pl.id = componente.pl_id
    WHERE pl.archivado = false
      AND UPPER(COALESCE(componente.categoria, 'FABRICACION')) = 'PERNERIA'
    GROUP BY pl.ot_id
)
SELECT
    ot.item AS ot_id,
    ot.ot,
    ot.cliente,
    ot.descripcion,
    ot.estado,
    ot.fecha_iniciado,
    ot.fecha_termino,
    COALESCE(produccion.elementos_produccion, 0) AS elementos_produccion,
    ROUND(COALESCE(produccion.avance_produccion, 0), 1)
        AS avance_produccion,
    COALESCE(almacen.requerimientos_almacen, 0) AS requerimientos_almacen,
    ROUND(
        CASE
            WHEN COALESCE(almacen.cantidad_gestionable, 0) > 0
            THEN almacen.cantidad_avanzada
                 / almacen.cantidad_gestionable * 100
            ELSE 0
        END,
        1
    ) AS avance_almacen
FROM catalogo_ot ot
LEFT JOIN production_by_ot produccion ON produccion.ot_id = ot.item
LEFT JOIN warehouse_by_ot almacen ON almacen.ot_id = ot.item
WHERE ot.archivado = false
"""


def upgrade():
    op.execute('DROP VIEW IF EXISTS vw_ot_avances')
    op.execute(OT_PROGRESS_VIEW_SQL)


def downgrade():
    op.execute('DROP VIEW IF EXISTS vw_ot_avances')
