"""V5.6 reconcile inherited production snapshots without inventing history.

Revision ID: 20260830_0025
Revises: 20260830_0024
"""

from alembic import op


revision = '20260830_0025'
down_revision = '20260830_0024'
branch_labels = None
depends_on = None


def _backfill_sql():
    return """
        UPDATE avance_elemento_proceso progress
        SET ruta_version_proceso_id = step.id
        FROM componentes_ot component
        JOIN ruta_version_procesos step
          ON step.ruta_version_id = component.ruta_version_id
        WHERE progress.componente_id = component.id
          AND progress.proceso_id = step.proceso_id
          AND progress.ruta_version_proceso_id IS NULL;

        WITH legacy_values AS (
            SELECT
                component.id AS componente_id,
                step.id AS ruta_version_proceso_id,
                step.proceso_id,
                step.orden,
                CASE lower(process.codigo)
                    WHEN 'hab' THEN component.hab_real
                    WHEN 'arm' THEN component.arm_real
                    WHEN 'sol' THEN component.sol_real
                    WHEN 'lim' THEN component.lim_real
                    WHEN 'lib' THEN component.lib_real
                    WHEN 'gal' THEN component.gal_real
                    WHEN 'are' THEN component.are_real
                    WHEN 'pin' THEN component.pin_real
                    WHEN 'des' THEN component.des_real
                END AS legacy_value,
                component.cantidad
            FROM componentes_ot component
            JOIN ruta_version_procesos step
              ON step.ruta_version_id = component.ruta_version_id
            JOIN procesos_produccion process ON process.id = step.proceso_id
        )
        INSERT INTO avance_elemento_proceso (
            componente_id, proceso_id, orden, aplica, cantidad_completada,
            ruta_version_proceso_id, estado, fecha_actualizacion
        )
        SELECT
            value.componente_id,
            value.proceso_id,
            value.orden,
            true,
            value.legacy_value,
            value.ruta_version_proceso_id,
            CASE
                WHEN value.cantidad > 0
                     AND value.legacy_value >= value.cantidad
                    THEN 'COMPLETADO'
                WHEN value.legacy_value > 0 THEN 'EN_EJECUCION'
                ELSE 'PENDIENTE'
            END,
            now()
        FROM legacy_values value
        WHERE value.legacy_value IS NOT NULL
          AND value.legacy_value >= 0
          AND value.legacy_value <= value.cantidad
          AND NOT EXISTS (
              SELECT 1 FROM avance_elemento_proceso existing
              WHERE existing.componente_id = value.componente_id
                AND existing.proceso_id = value.proceso_id
          )
        ON CONFLICT (componente_id, proceso_id) DO NOTHING;

        UPDATE avance_elemento_proceso progress
        SET estado = CASE
            WHEN NOT progress.aplica THEN 'OMITIDO'
            WHEN progress.cantidad_completada IS NOT NULL
                 AND component.cantidad > 0
                 AND progress.cantidad_completada >= component.cantidad
                THEN 'COMPLETADO'
            WHEN progress.cantidad_completada > 0 THEN 'EN_EJECUCION'
            ELSE 'PENDIENTE'
        END
        FROM componentes_ot component
        WHERE component.id = progress.componente_id;

        WITH candidates AS (
            SELECT
                component.id AS componente_id,
                min(person.id) AS personal_id,
                min(progress.id) FILTER (WHERE progress.aplica) AS avance_id,
                count(DISTINCT person.id) AS person_matches,
                count(DISTINCT progress.id) FILTER (WHERE progress.aplica) AS progress_matches
            FROM componentes_ot component
            JOIN personal_produccion person
              ON lower(btrim(person.nombre)) = lower(btrim(component.operario))
              OR lower(btrim(person.nombre_clave)) = lower(btrim(component.operario))
            JOIN avance_elemento_proceso progress
              ON progress.componente_id = component.id
            WHERE btrim(coalesce(component.operario, '')) <> ''
            GROUP BY component.id
        )
        INSERT INTO asignaciones_personal_proceso (
            avance_id, personal_id, rol_trabajo, estado,
            vigente_desde, fecha_creacion, fecha_actualizacion
        )
        SELECT
            candidate.avance_id,
            candidate.personal_id,
            'RESPONSABLE',
            'PENDIENTE',
            NULL,
            now(),
            now()
        FROM candidates candidate
        WHERE candidate.person_matches = 1
          AND candidate.progress_matches = 1
        ON CONFLICT DO NOTHING;

        WITH snapshots AS (
            SELECT
                progress.id AS avance_id,
                packing.ot_id,
                process.codigo,
                progress.cantidad_completada AS normalized_value,
                CASE lower(process.codigo)
                    WHEN 'hab' THEN component.hab_real
                    WHEN 'arm' THEN component.arm_real
                    WHEN 'sol' THEN component.sol_real
                    WHEN 'lim' THEN component.lim_real
                    WHEN 'lib' THEN component.lib_real
                    WHEN 'gal' THEN component.gal_real
                    WHEN 'are' THEN component.are_real
                    WHEN 'pin' THEN component.pin_real
                    WHEN 'des' THEN component.des_real
                END AS legacy_value,
                component.cantidad
            FROM avance_elemento_proceso progress
            JOIN componentes_ot component ON component.id = progress.componente_id
            JOIN packing_lists packing ON packing.id = component.pl_id
            JOIN procesos_produccion process ON process.id = progress.proceso_id
        )
        INSERT INTO eventos_produccion (
            ot_id, avance_id, tipo_evento, cantidad_delta, motivo,
            payload_json, actor_nombre, idempotency_key, fecha_hora
        )
        SELECT
            snapshot.ot_id,
            snapshot.avance_id,
            'MIGRATION_SNAPSHOT',
            NULL,
            'V4 production state snapshot',
            jsonb_build_object(
                'source', 'V4_SNAPSHOT',
                'process_code', snapshot.codigo,
                'legacy_value', snapshot.legacy_value,
                'normalized_value', snapshot.normalized_value,
                'required_quantity', snapshot.cantidad,
                'classification', CASE
                    WHEN snapshot.legacy_value IS NOT NULL
                         AND (snapshot.legacy_value < 0
                              OR snapshot.legacy_value > snapshot.cantidad)
                        THEN 'INVALID'
                    WHEN snapshot.normalized_value IS NOT NULL
                         AND (snapshot.normalized_value < 0
                              OR snapshot.normalized_value > snapshot.cantidad)
                        THEN 'INVALID'
                    WHEN snapshot.legacy_value IS NULL
                         AND snapshot.normalized_value IS NOT NULL
                        THEN 'NORMALIZED_ONLY'
                    WHEN snapshot.legacy_value IS NOT NULL
                         AND snapshot.normalized_value IS NULL
                        THEN 'LEGACY_ONLY'
                    WHEN snapshot.legacy_value = snapshot.normalized_value
                        THEN 'MATCH'
                    ELSE 'MISMATCH'
                END
            ),
            'Database migration',
            'V5.6:MIGRATION_SNAPSHOT:' || snapshot.avance_id,
            now()
        FROM snapshots snapshot
        WHERE snapshot.legacy_value IS NOT NULL
           OR snapshot.normalized_value IS NOT NULL
        ON CONFLICT (idempotency_key) DO NOTHING;
    """


def upgrade():
    op.execute(_backfill_sql())


def downgrade():
    # Snapshot facts and inherited links are intentionally retained.  A
    # destructive historical rewrite requires separate authorization.
    pass
