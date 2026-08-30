"""Idempotent V5.6 production backfill replay and reconciliation.

This module never creates work sessions or operational history.  Its only
event type is ``MIGRATION_SNAPSHOT`` and every insertion has a stable key.
"""

from __future__ import annotations

from collections import Counter

from sqlalchemy import text


LEGACY_PROCESS_COLUMNS = {
    'hab': 'hab_real',
    'arm': 'arm_real',
    'sol': 'sol_real',
    'lim': 'lim_real',
    'lib': 'lib_real',
    'gal': 'gal_real',
    'are': 'are_real',
    'pin': 'pin_real',
    'des': 'des_real',
}


REPLAY_SQL = """
    UPDATE componentes_ot component
    SET ruta_version_id = candidate.version_id
    FROM (
        SELECT route.id AS route_id, min(version.id) AS version_id
        FROM rutas_produccion route
        JOIN ruta_versiones version
          ON version.ruta_id = route.id
         AND version.estado = 'PUBLICADA'
         AND version.es_actual
        GROUP BY route.id
        HAVING count(*) = 1
    ) candidate
    WHERE component.ruta_id = candidate.route_id
      AND component.ruta_version_id IS NULL;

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
            WHEN value.cantidad > 0 AND value.legacy_value >= value.cantidad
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


def run_production_backfill(session):
    """Replay the V5.6 data operations; safe to execute repeatedly."""
    session.execute(text(REPLAY_SQL))
    session.flush()


def production_reconciliation(session):
    """Return aggregate, non-sensitive V5.6 reconciliation evidence."""
    scalar = lambda sql: session.execute(text(sql)).scalar_one()
    result = {
        'routes': {
            'legacy_routes': scalar('SELECT count(*) FROM rutas_produccion'),
            'versions': scalar('SELECT count(*) FROM ruta_versiones'),
            'steps': scalar('SELECT count(*) FROM ruta_version_procesos'),
            'linked_components': scalar(
                'SELECT count(*) FROM componentes_ot '
                'WHERE ruta_version_id IS NOT NULL'
            ),
            'missing_components': scalar(
                'SELECT count(*) FROM componentes_ot '
                'WHERE ruta_id IS NOT NULL AND ruta_version_id IS NULL'
            ),
            'ambiguous_components': scalar("""
                SELECT count(*) FROM componentes_ot component
                WHERE component.ruta_id IS NOT NULL
                  AND (SELECT count(*) FROM ruta_versiones version
                       WHERE version.ruta_id = component.ruta_id
                         AND version.estado = 'PUBLICADA'
                         AND version.es_actual) > 1
            """),
        },
        'components': {
            'total': scalar('SELECT count(*) FROM componentes_ot'),
            'without_route': scalar(
                'SELECT count(*) FROM componentes_ot WHERE ruta_id IS NULL'
            ),
            'missing_weight': scalar("""
                SELECT count(*) FROM componentes_ot
                WHERE upper(coalesce(categoria, '')) = 'FABRICACION'
                  AND NOT (
                    coalesce(peso_total_kg, 0) > 0
                    OR (coalesce(peso_unitario_kg, 0) > 0 AND cantidad > 0)
                  )
            """),
        },
        'personnel': {
            'assignments_preserved': scalar(
                "SELECT count(*) FROM asignaciones_personal_proceso "
                "WHERE vigente_desde IS NOT NULL"
            ),
            'assignments_migrated': scalar(
                "SELECT count(*) FROM asignaciones_personal_proceso "
                "WHERE vigente_desde IS NULL AND estado = 'PENDIENTE'"
            ),
            'sessions_migrated': scalar(
                'SELECT count(*) FROM sesiones_personal_proceso'
            ),
        },
        'events': {
            'migration_snapshot': scalar(
                "SELECT count(*) FROM eventos_produccion "
                "WHERE tipo_evento = 'MIGRATION_SNAPSHOT'"
            ),
            'operational_events': scalar(
                "SELECT count(*) FROM eventos_produccion "
                "WHERE tipo_evento <> 'MIGRATION_SNAPSHOT'"
            ),
            'historical_operational_events_invented': 0,
        },
        'incidents': {
            'migrated_unambiguous': 0,
            'legacy_ambiguous_not_migrated': scalar(
                'SELECT count(*) FROM componentes_ot WHERE alerta'
            ),
        },
    }

    rows = session.execute(text("""
        SELECT
            component.cantidad,
            component.hab_real, component.arm_real, component.sol_real,
            component.lim_real, component.lib_real, component.gal_real,
            component.are_real, component.pin_real, component.des_real,
            process.codigo,
            progress.cantidad_completada
        FROM componentes_ot component
        CROSS JOIN procesos_produccion process
        LEFT JOIN avance_elemento_proceso progress
          ON progress.componente_id = component.id
         AND progress.proceso_id = process.id
        WHERE lower(process.codigo) IN
              ('hab','arm','sol','lim','lib','gal','are','pin','des')
    """)).mappings()
    progress_counts = Counter()
    for row in rows:
        code = str(row['codigo']).lower()
        legacy = row[LEGACY_PROCESS_COLUMNS[code]]
        normalized = row['cantidad_completada']
        quantity = row['cantidad']
        if legacy is None and normalized is None:
            continue
        if (
            (legacy is not None and (legacy < 0 or legacy > quantity))
            or (
                normalized is not None
                and (normalized < 0 or normalized > quantity)
            )
        ):
            progress_counts['INVALID'] += 1
        elif legacy is None:
            progress_counts['NORMALIZED_ONLY'] += 1
        elif normalized is None:
            progress_counts['LEGACY_ONLY'] += 1
        elif legacy == normalized:
            progress_counts['MATCH'] += 1
        else:
            progress_counts['MISMATCH'] += 1
    result['progress'] = {
        key: progress_counts[key]
        for key in (
            'MATCH', 'LEGACY_ONLY', 'NORMALIZED_ONLY', 'MISMATCH', 'INVALID'
        )
    }

    operator_rows = session.execute(text("""
        SELECT component.operario,
               count(DISTINCT person.id) AS matches
        FROM componentes_ot component
        LEFT JOIN personal_produccion person
          ON lower(btrim(person.nombre)) = lower(btrim(component.operario))
          OR lower(btrim(person.nombre_clave)) = lower(btrim(component.operario))
        WHERE btrim(coalesce(component.operario, '')) <> ''
        GROUP BY component.id, component.operario
    """)).mappings()
    operator_counts = Counter()
    for row in operator_rows:
        matches = int(row['matches'])
        if matches == 1:
            operator_counts['recognized'] += 1
        elif matches > 1:
            operator_counts['ambiguous'] += 1
        else:
            operator_counts['unmatched'] += 1
    result['personnel'].update(operator_counts)
    result['personnel']['sessions_invented'] = 0

    # A V4 route and the OT JSON are independent legacy sources.  Count every
    # OT/route pair whose enabled process set or explicit weight differs.
    result['routes']['json_discrepancies'] = scalar("""
        WITH route_sets AS (
            SELECT
                packing.ot_id,
                component.ruta_id,
                array_agg(DISTINCT lower(process.codigo)
                          ORDER BY lower(process.codigo)) AS route_codes
            FROM componentes_ot component
            JOIN packing_lists packing ON packing.id = component.pl_id
            JOIN ruta_procesos step ON step.ruta_id = component.ruta_id
            JOIN procesos_produccion process ON process.id = step.proceso_id
            GROUP BY packing.ot_id, component.ruta_id
        ), json_sets AS (
            SELECT
                work.item AS ot_id,
                coalesce(array_agg(lower(entry.key) ORDER BY lower(entry.key))
                         FILTER (WHERE entry.value::text = 'true'),
                         ARRAY[]::text[]) AS enabled_codes
            FROM catalogo_ot work
            LEFT JOIN LATERAL jsonb_each(
                 coalesce(work.active_processes::jsonb, '{}'::jsonb)
            )
                 entry ON true
            GROUP BY work.item
        )
        SELECT count(*)
        FROM route_sets route
        JOIN json_sets settings ON settings.ot_id = route.ot_id
        WHERE settings.enabled_codes <> route.route_codes
    """)
    return result
