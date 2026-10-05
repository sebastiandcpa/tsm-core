"""Previsualiza o ejecuta exclusivamente la migración de nombres 0087.

Desde backend: python scripts/update_attendance_company_names.py [--apply]
Usa la configuración del repositorio. Nunca recibe ni imprime contraseñas.
"""
import argparse
import os
from pathlib import Path
import subprocess
import sys

from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
from utils.database_settings import apply_ssl_defaults, describe  # noqa: E402

SOURCE = '20261004_0086'
TARGET = '20261004_0087'


def normalize(raw):
    value = (raw or '').strip().strip('\"\'')
    if value.startswith('postgres://'):
        value = value.replace('postgres://', 'postgresql://', 1)
    return apply_ssl_defaults(value)


def identity(raw):
    url = make_url(normalize(raw))
    return (url.host or '', url.port or (5432 if url.drivername.startswith('postgres') else None), url.database)


def preview(engine):
    with engine.connect() as connection:
        if engine.dialect.name == 'postgresql':
            connection.execute(text('SET TRANSACTION READ ONLY'))
        revisions = tuple(connection.execute(text('SELECT version_num FROM alembic_version')).scalars())
        if revisions not in ((SOURCE,), (TARGET,)):
            raise ValueError('La base debe estar en 0086 o 0087. No se aplicarán otras migraciones.')
        count = connection.execute(text(
            'SELECT COUNT(*) FROM attendance_people WHERE report_company = :name'
        ), {'name': 'TSMG SAC'}).scalar_one()
        return revisions[0], count


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='Ejecutar la migración 0087; sin esta opción solo consulta.')
    args = parser.parse_args(argv)
    load_dotenv(BACKEND.parent / '.env')
    if os.environ.get('APP_ENV', '').strip().lower() != 'test':
        load_dotenv(BACKEND.parent / '.env.local', override=True)
    runtime = normalize(os.environ.get('DATABASE_URL'))
    migration = normalize(os.environ.get('MIGRATIONS_DATABASE_URL') or runtime)
    if identity(runtime) != identity(migration):
        raise ValueError('DATABASE_URL y MIGRATIONS_DATABASE_URL apuntan a bases distintas. Corrige la configuración.')
    engine = create_engine(migration)
    try:
        revision, count = preview(engine)
        print(f'Base: {describe(migration)}')
        print(f'Revisión: {revision}. Personas con TSMG SAC: {count}.')
        print('Cambio: TSMG SAC -> TSM GROUP. Los códigos de grupo y las marcaciones se conservan.')
        print('Rótulos de grupos: Oficina SAC, Oficina GROUP, Producción Telecom y Producción Grating.')
        if revision == TARGET:
            if count:
                raise ValueError('0087 ya está registrada pero hay nombres antiguos nuevos; revisa esos registros antes de continuar.')
            print('La migración ya está aplicada. No hay cambios pendientes.')
            return 0
        if not args.apply:
            print('Solo lectura. Para ejecutar, agrega --apply.')
            return 0
        result = subprocess.run([sys.executable, '-m', 'flask', '--app', 'app', 'db', 'upgrade', TARGET],
                                cwd=BACKEND, capture_output=True, text=True)
        if result.returncode:
            # Los mensajes de SQL/Flask pueden contener URLs: no se imprimen.
            raise RuntimeError('Alembic no pudo completar 0087. Revisa la configuración y conexión de la base.')
        after_revision, after_count = preview(engine)
        if after_revision != TARGET or after_count:
            raise RuntimeError('La comprobación posterior no coincide con el resultado esperado.')
        print(f'Listo. {count} personas actualizadas; revisión {TARGET}.')
        return 0
    finally:
        engine.dispose()


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except (ValueError, RuntimeError) as error:
        print(str(error), file=sys.stderr)
        raise SystemExit(1)
    except Exception as error:
        print(f'No se pudo consultar la base ({type(error).__name__}). No se muestran credenciales.', file=sys.stderr)
        raise SystemExit(1)
