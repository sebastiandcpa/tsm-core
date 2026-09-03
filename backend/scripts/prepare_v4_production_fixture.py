"""Add a representative, synthetic production fixture to the isolated V4 DB.

The script is deliberately locked to localhost/tsm_core_v5_restore_test and
never prints credentials or connection strings.
"""

from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url


REPO_ROOT = Path(__file__).resolve().parents[2]
EXPECTED_REVISION = '20260828_0019'


def _restore_url():
    values = dotenv_values(REPO_ROOT / '.env')
    source = make_url(values['MIGRATIONS_DATABASE_URL'])
    target = source.set(database='tsm_core_v5_restore_test')
    if target.host not in {'localhost', '127.0.0.1'}:
        raise RuntimeError('The V4 fixture target must be local.')
    if target.database != 'tsm_core_v5_restore_test':
        raise RuntimeError('Unexpected V4 fixture database.')
    return target


def main():
    engine = create_engine(_restore_url())
    with engine.begin() as connection:
        revision = connection.execute(
            text('SELECT version_num FROM alembic_version')
        ).scalar_one()
        if revision != EXPECTED_REVISION:
            raise RuntimeError(
                f'Expected V4 revision {EXPECTED_REVISION}; found {revision}.'
            )
        existing = connection.execute(text("""
            SELECT count(*) FROM componentes_ot WHERE marca LIKE 'V5FIX-%'
        """)).scalar_one()
        if existing:
            print('V4_REPRESENTATIVE_FIXTURE=ALREADY_PRESENT')
            return

        pl_id = connection.execute(
            text('SELECT id FROM packing_lists ORDER BY id LIMIT 1')
        ).scalar_one()
        ot_id = connection.execute(
            text('SELECT ot_id FROM packing_lists WHERE id = :pl_id'),
            {'pl_id': pl_id},
        ).scalar_one()
        processes = dict(connection.execute(text("""
            SELECT lower(codigo), id FROM procesos_produccion
        """)).all())
        galvanized_route = connection.execute(text("""
            SELECT id FROM rutas_produccion
            WHERE codigo = 'GALVANIZADO'
            ORDER BY id LIMIT 1
        """)).scalar_one()

        single_route = connection.execute(text("""
            INSERT INTO rutas_produccion
                (codigo, nombre, activo, fecha_creacion, fecha_actualizacion)
            VALUES
                ('V5FIX-SINGLE', 'Synthetic single-step route', true, now(), now())
            RETURNING id
        """)).scalar_one()
        connection.execute(text("""
            INSERT INTO ruta_procesos
                (ruta_id, proceso_id, orden, obligatorio, peso)
            VALUES (:route_id, :process_id, 0, true, 100)
        """), {'route_id': single_route, 'process_id': processes['hab']})

        connection.execute(text("""
            UPDATE catalogo_ot
            SET active_processes = json_build_object(
                    'hab', true, 'arm', false, 'sol', true,
                    'lim', false, 'lib', true, 'gal', false, 'des', false
                ),
                process_weights = json_build_object(
                    'hab', 50, 'sol', 25, 'lib', 25
                )
            WHERE item = :ot_id
        """), {'ot_id': ot_id})

        exact_person = connection.execute(text("""
            INSERT INTO personal_produccion
                (nombre, nombre_clave, activo, fecha_creacion, fecha_actualizacion)
            VALUES
                ('Operario Exacto', 'operario exacto', true, now(), now())
            RETURNING id
        """)).scalar_one()
        connection.execute(text("""
            INSERT INTO personal_produccion
                (nombre, nombre_clave, activo, fecha_creacion, fecha_actualizacion)
            VALUES
                ('Operario Ambiguo', 'operario ambiguo a', true, now(), now()),
                ('Persona Alterna', 'operario ambiguo', true, now(), now())
        """))

        component_sql = text("""
            INSERT INTO componentes_ot (
                pl_id, marca, cantidad, descripcion, categoria, unidad,
                ruta_id, tipo, estado_suministro, operario,
                hab_real, arm_real, sol_real, lim_real, lib_real,
                gal_real, are_real, pin_real, des_real, alerta,
                peso_unitario_kg, peso_total_kg
            ) VALUES (
                :pl_id, :marca, :cantidad, :description, 'FABRICACION', 'UND',
                :route_id, 'fabricacion', 'No requerido', :operator,
                :hab, :arm, :sol, :lim, :lib,
                :gal, :are, :pin, :des, :alert,
                :unit_weight, :total_weight
            ) RETURNING id
        """)

        def add_component(
            mark,
            *,
            route_id=galvanized_route,
            operator='',
            alert=False,
            unit_weight=1,
            total_weight=10,
            **legacy,
        ):
            params = {
                'pl_id': pl_id,
                'marca': mark,
                'cantidad': 10,
                'description': 'Synthetic V4 production migration fixture',
                'route_id': route_id,
                'operator': operator,
                'alert': alert,
                'unit_weight': unit_weight,
                'total_weight': total_weight,
                'hab': None,
                'arm': None,
                'sol': None,
                'lim': None,
                'lib': None,
                'gal': None,
                'are': None,
                'pin': None,
                'des': 0,
            }
            params.update(legacy)
            return connection.execute(component_sql, params).scalar_one()

        match_id = add_component('V5FIX-MATCH', hab=5)
        mismatch_id = add_component('V5FIX-MISMATCH', hab=8)
        add_component('V5FIX-LEGACY-ONLY', arm=4)
        normalized_id = add_component('V5FIX-NORMALIZED-ONLY')
        exact_id = add_component(
            'V5FIX-OPERATOR-EXACT',
            route_id=single_route,
            operator='Operario Exacto',
            hab=1,
        )
        add_component(
            'V5FIX-OPERATOR-UNKNOWN',
            route_id=single_route,
            operator='No Existe',
            hab=1,
        )
        add_component(
            'V5FIX-OPERATOR-AMBIGUOUS',
            route_id=single_route,
            operator='Operario Ambiguo',
            hab=1,
        )
        omitted_id = add_component('V5FIX-OMITTED')
        invalid_id = add_component('V5FIX-INVALID-NORMALIZED')
        add_component(
            'V5FIX-MISSING-WEIGHT',
            unit_weight=None,
            total_weight=None,
            alert=True,
        )

        progress_sql = text("""
            INSERT INTO avance_elemento_proceso (
                componente_id, proceso_id, orden, aplica,
                cantidad_completada, fecha_actualizacion
            ) VALUES (
                :component_id, :process_id, :order, :applies,
                :completed, now()
            )
        """)
        for component_id, code, order, applies, completed in (
            (match_id, 'hab', 0, True, 5),
            (mismatch_id, 'hab', 0, True, 6),
            (normalized_id, 'sol', 2, True, 3),
            (omitted_id, 'hab', 0, False, None),
            (invalid_id, 'hab', 0, True, 15),
        ):
            connection.execute(progress_sql, {
                'component_id': component_id,
                'process_id': processes[code],
                'order': order,
                'applies': applies,
                'completed': completed,
            })

        # The exact operator has one unambiguous target step.  This variable
        # is intentionally referenced only to assert the fixture row exists.
        assert exact_person and exact_id

    engine.dispose()
    print('TARGET_DB_HOST=localhost')
    print('TARGET_DB_NAME=tsm_core_v5_restore_test')
    print('IS_PRODUCTION_OR_PRIMARY_DB=False')
    print('V4_REPRESENTATIVE_FIXTURE=PASS')


if __name__ == '__main__':
    main()
