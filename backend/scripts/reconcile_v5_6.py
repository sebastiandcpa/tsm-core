"""Print non-sensitive V5.6 production reconciliation for a local lab DB."""

import argparse
from pathlib import Path
import sys

from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

PROJECT_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from services.production_backfill import production_reconciliation

ALLOWED_DATABASES = {
    'tsm_core_v5_migration_test',
    'tsm_core_v5_restore_test',
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--database', required=True, choices=sorted(ALLOWED_DATABASES))
    args = parser.parse_args()
    values = dotenv_values(REPO_ROOT / '.env')
    target = make_url(values['MIGRATIONS_DATABASE_URL']).set(database=args.database)
    if target.host not in {'localhost', '127.0.0.1'}:
        raise RuntimeError('Reconciliation only accepts a local target.')
    engine = create_engine(target)
    with Session(engine) as session:
        revision = session.execute(
            text('SELECT version_num FROM alembic_version')
        ).scalar_one()
        report = production_reconciliation(session)
    engine.dispose()
    print(f'TARGET_DB_HOST={target.host}')
    print(f'TARGET_DB_NAME={target.database}')
    print('IS_PRODUCTION_OR_PRIMARY_DB=False')
    print(f'ALEMBIC_REVISION={revision}')
    for domain, values in report.items():
        for key, value in values.items():
            print(f'{domain.upper()}_{key.upper()}={value}')


if __name__ == '__main__':
    main()
