"""Read-only schema/data preflight; never imports local database credentials.

Set MES_READINESS_DATABASE_URL explicitly. PostgreSQL enforces read-only
connections even if a future edit accidentally tries to write. The output is
aggregate counts, never business rows, names, hashes or connection secrets.
Exit 0: schema/invariants checked here pass; 1: defects; 2: configuration.
This does not test Drive, ingress, container operation or representative load.
"""
import json
import os
from pathlib import Path
import sys

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))


def main():
    from sqlalchemy import create_engine, inspect, text
    from sqlalchemy.engine import make_url
    raw = (os.environ.get('MES_READINESS_DATABASE_URL') or
           os.environ.get('PILOT_READINESS_DATABASE_URL', '')).strip()
    try:
        url = make_url(raw)
        if url.get_backend_name() != 'postgresql':
            raise ValueError
    except Exception:
        print('CONFIGURATION_REQUIRED: set an explicit PostgreSQL MES_READINESS_DATABASE_URL.')
        return 2

    # Metadata only: declare the same tables as the application, without
    # importing app.py, dotenv, startup repair or external service clients.
    import importlib
    import pkgutil
    import models
    from db_config import db
    for module in pkgutil.iter_modules(models.__path__):
        importlib.import_module(f'models.{module.name}')
    from utils.schema_capabilities import MINIMUM_SUPPORTED_REVISION, migration_graph
    from utils.database_settings import apply_ssl_defaults

    url = make_url(apply_ssl_defaults(url.render_as_string(hide_password=False)))

    engine = create_engine(url, hide_parameters=True, connect_args={
        'connect_timeout': 10,
        'application_name': 'tsm-mes-readiness-read-only',
        'options': '-c default_transaction_read_only=on -c timezone=UTC -c statement_timeout=15000',
    })
    result = {'schema': {}, 'checks': {}, 'warnings': {}, 'limitations': [
        'Does not validate external storage, proxy configuration, container lifecycle or representative load.',
    ]}
    try:
        with engine.connect() as connection:
            inspector = inspect(connection)
            tables = set(inspector.get_table_names())
            missing = []
            for table in db.metadata.sorted_tables:
                if table.name not in tables:
                    missing.append(table.name)
                    continue
                columns = {c['name'] for c in inspector.get_columns(table.name)}
                missing.extend(f'{table.name}.{c.name}' for c in table.columns if c.name not in columns)
            revisions = connection.execute(text('SELECT version_num FROM alembic_version')).scalars().all() if 'alembic_version' in tables else []
            heads, _ = migration_graph()
            result['schema'] = {'revisions': revisions, 'expected_heads': sorted(heads),
                'minimum_revision': MINIMUM_SUPPORTED_REVISION, 'missing': missing,
                'server_version': connection.execute(text('SHOW server_version')).scalar_one(),
                'read_only': connection.execute(text('SHOW transaction_read_only')).scalar_one() == 'on'}
            if missing or set(revisions) != set(heads):
                print(json.dumps(result, ensure_ascii=False, indent=2))
                return 1
            queries = {
                'duplicate_login_names': "SELECT count(*) FROM (SELECT lower(username) FROM usuarios GROUP BY lower(username) HAVING count(*) > 1) q",
                'negative_component_quantities': 'SELECT count(*) FROM componentes_ot WHERE cantidad < 0',
                'invalid_normalized_quantities': '''SELECT count(*) FROM avance_elemento_proceso a
                    JOIN componentes_ot c ON c.id = a.componente_id
                    WHERE a.cantidad_completada < 0 OR a.cantidad_completada > c.cantidad''',
                'nonfinite_component_weights': '''SELECT count(*) FROM componentes_ot
                    WHERE peso_total_kg::text IN ('NaN','Infinity','-Infinity')
                    OR peso_unitario_kg::text IN ('NaN','Infinity','-Infinity')''',
                'overlapping_active_labor_intervals': '''SELECT count(*) FROM tramos_tareo_produccion a
                    JOIN tramos_tareo_produccion b ON a.personal_id = b.personal_id AND a.id < b.id
                    AND a.inicio < b.fin AND b.inicio < a.fin WHERE a.activo AND b.activo''',
                'unvalidated_constraints': '''SELECT count(*) FROM pg_constraint c
                    JOIN pg_namespace n ON n.oid = c.connamespace
                    WHERE n.nspname = current_schema() AND c.contype IN ('f','c') AND NOT c.convalidated''',
                'manual_dispatches_missing_audit': '''SELECT count(*) FROM ot_despacho d WHERE NOT EXISTS (
                    SELECT 1 FROM eventos_auditoria e WHERE e.ot_id=d.ot_id
                    AND e.entidad_tipo='ot_despacho' AND e.accion='OT_DESPACHO_REGISTRADO')''',
            }
            for name, query in queries.items():
                result['checks'][name] = int(connection.execute(text(query)).scalar_one())
            result['warnings']['legacy_notes_without_dates'] = int(connection.execute(text(
                'SELECT count(*) FROM bitacora_ot WHERE fecha_creacion IS NULL')).scalar_one())
            result['warnings']['fabrication_components_without_positive_weight'] = int(connection.execute(text('''
                SELECT count(*) FROM componentes_ot WHERE upper(coalesce(categoria,'FABRICACION')) = 'FABRICACION'
                AND coalesce(peso_total_kg, 0) <= 0 AND coalesce(peso_unitario_kg * cantidad, 0) <= 0''')).scalar_one())
            result['schema']['read_only'] = connection.execute(text('SHOW transaction_read_only')).scalar_one() == 'on'
            print(json.dumps(result, ensure_ascii=False, indent=2))
            return int(any(result['checks'].values()))
    except Exception as error:
        # Operator diagnostics without URL, SQL values or failing business rows.
        print(json.dumps({'error': type(error).__name__,
                          'sqlstate': getattr(getattr(error, 'orig', None), 'pgcode', None)}))
        return 1
    finally:
        engine.dispose()


if __name__ == '__main__':
    sys.exit(main())
