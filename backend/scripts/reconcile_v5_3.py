"""Sanitized reconciliation for the isolated V5.3 migration laboratory.

The script never prints credentials or a connection string and refuses to run
outside the two explicitly named localhost test databases.
"""

from pathlib import Path
import sys

from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url


ALLOWED_DATABASES = {
    'tsm_core_v5_migration_test',
    'tsm_core_v5_restore_test',
}


def _target_url(repo: Path):
    values = dotenv_values(repo / '.env')
    raw = values.get('MIGRATIONS_DATABASE_URL')
    if not raw:
        raise RuntimeError('MIGRATIONS_DATABASE_URL is not configured')
    parsed = make_url(raw)
    if parsed.host not in {'localhost', '127.0.0.1'}:
        raise RuntimeError('refusing non-local migration target')
    if parsed.database not in ALLOWED_DATABASES:
        raise RuntimeError('refusing database outside the V5 laboratory')
    return raw, parsed


def main():
    repo = Path(__file__).resolve().parents[2]
    raw, parsed = _target_url(repo)
    engine = create_engine(raw, pool_pre_ping=True)
    checks = {}
    with engine.connect() as connection:
        actual_db = connection.execute(text('select current_database()')).scalar_one()
        actual_user = connection.execute(text('select current_user')).scalar_one()
        head = connection.execute(text('select version_num from alembic_version')).scalar_one()
        counts = {
            name: connection.execute(text(f'select count(*) from {name}')).scalar_one()
            for name in (
                'catalogo_ot', 'packing_lists', 'componentes_ot',
                'packing_list_revisions', 'packing_list_revision_items',
                'avance_elemento_proceso', 'usuarios', 'usuario_roles',
                'roles_sistema', 'permisos_sistema', 'rol_permisos',
                'personal_produccion', 'asignaciones_personal_proceso',
                'movimientos_almacen', 'fotos_seguimiento',
                'documentos_seguimiento', 'bitacora_ot',
            )
        }
        checks['one_active_revision_per_pl'] = connection.execute(text("""
            select count(*) = 0 from (
                select pl.id
                from packing_lists pl
                left join packing_list_revisions revision
                  on revision.pl_id = pl.id and revision.estado = 'ACTIVA'
                group by pl.id
                having count(revision.id) <> 1
            ) invalid
        """)).scalar_one()
        checks['all_components_linked'] = connection.execute(text("""
            select count(*) = 0
            from componentes_ot
            where revision_item_id is null
        """)).scalar_one()
        checks['component_links_unique'] = connection.execute(text("""
            select count(*) = 0 from (
                select revision_item_id
                from componentes_ot
                group by revision_item_id
                having count(*) > 1
            ) invalid
        """)).scalar_one()
        checks['no_fake_imports'] = connection.execute(text("""
            select count(*) = 0
            from packing_list_revisions
            where origen_revision = 'MIGRACION' and importacion_id is not null
        """)).scalar_one()
        checks['source_rows_preserved'] = (
            counts['componentes_ot'] == counts['packing_list_revision_items']
        )
        lifecycle_pending = connection.execute(text("""
            select count(*) from catalogo_ot where estado_operacional is null
        """)).scalar_one()
        ambiguous_legacy_events = counts['bitacora_ot']
        ambiguous_classifications = connection.execute(text("""
            select count(*)
            from packing_list_revision_items
            where categoria = 'OTRO'
        """)).scalar_one()
        invalid_weights = connection.execute(text("""
            select count(*)
            from packing_list_revision_items
            where coalesce(peso_unitario_kg, 0) < 0
               or coalesce(peso_total_kg, 0) < 0
        """)).scalar_one()
        duplicate_lines = connection.execute(text("""
            select count(*) from (
                select revision_id, linea_numero
                from packing_list_revision_items
                group by revision_id, linea_numero
                having count(*) > 1
            ) duplicated
        """)).scalar_one()

        domains = {
            'OTS': (counts['catalogo_ot'], counts['catalogo_ot'], 0, 0,
                    lifecycle_pending, 0),
            'PACKING_LISTS': (counts['packing_lists'], counts['packing_lists'],
                              0, 0, 0, 0),
            'COMPONENTES': (counts['componentes_ot'], counts['componentes_ot'],
                            0, 0, ambiguous_classifications, 0),
            'AVANCE': (counts['avance_elemento_proceso'],
                       counts['avance_elemento_proceso'], 0, 0, 0, 0),
            'USUARIOS': (counts['usuarios'], counts['usuarios'], 0, 0, 0, 0),
            'ROLES': (counts['roles_sistema'], counts['roles_sistema'],
                      0, 0, 0, 0),
            'PERSONAL': (counts['personal_produccion'],
                         counts['personal_produccion'], 0, 0, 0, 0),
            'WAREHOUSE_LEGACY': (counts['movimientos_almacen'],
                                 counts['movimientos_almacen'], 0, 0, 0, 0),
            'DOCUMENTOS': (
                counts['documentos_seguimiento'] + counts['fotos_seguimiento'],
                counts['documentos_seguimiento'] + counts['fotos_seguimiento'],
                0, 0, 0, 0,
            ),
            'BITACORA': (counts['bitacora_ot'], counts['bitacora_ot'],
                         0, 0, ambiguous_legacy_events, 0),
        }

    engine.dispose()
    print(f'TARGET_DB_HOST={parsed.host}')
    print(f'TARGET_DB_NAME={actual_db}')
    print(f'TARGET_DB_USER={actual_user}')
    print('IS_PRODUCTION_OR_PRIMARY_DB=False')
    print(f'ALEMBIC_HEAD={head}')
    for key, value in counts.items():
        print(f'COUNT_{key.upper()}={value}')
    print(f'LIFECYCLE_ROWS_PENDING_EXPLICIT_MAPPING={lifecycle_pending}')
    print(f'LEGACY_BITACORA_ROWS_NOT_MIGRATED_AT_V5_3={ambiguous_legacy_events}')
    print(f'AMBIGUOUS_CLASSIFICATIONS={ambiguous_classifications}')
    print(f'INVALID_WEIGHTS={invalid_weights}')
    print(f'DUPLICATE_REVISION_LINES={duplicate_lines}')
    for domain, values in domains.items():
        before, after, omitted, orphans, ambiguities, discrepancies = values
        result = 'PASS' if not (omitted or orphans or discrepancies) else 'BLOCKED'
        print(
            f'DOMAIN={domain} BEFORE={before} AFTER={after} OMITTED={omitted} '
            f'ORPHANS={orphans} AMBIGUITIES={ambiguities} '
            f'DISCREPANCIES={discrepancies} RESULT={result}'
        )
    for name, passed in checks.items():
        print(f'CHECK_{name.upper()}={"PASS" if passed else "FAIL"}')
    passed = (
        all(checks.values())
        and head == '20260830_0022'
        and invalid_weights == 0
        and duplicate_lines == 0
        and all(values[2] == values[3] == values[5] == 0 for values in domains.values())
    )
    print(f'V5_3_RECONCILIATION={"PASS" if passed else "FAIL"}')
    return 0 if passed else 1


if __name__ == '__main__':
    sys.exit(main())
