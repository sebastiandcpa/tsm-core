"""Recibo de una restauración: ¿la copia restaurada sirve para trabajar?

Sólo lee. Abre la conexión en modo ``READ ONLY`` y no importa la aplicación,
así que puede correr contra cualquier copia restaurada —una restauración a un
punto en el tiempo de Azure, un ``pg_restore`` en una base desechable— sin
escribir nada. Lo que imprime es el recibo que pide la auditoría (A08): fecha,
revisión de esquema, conteos de lo que importa, la actividad más reciente (de
dónde se mide la pérdida de datos) y cuántas referencias apuntan a Drive, que
un respaldo de PostgreSQL no recupera.

Uso (desde backend/):

    RESTORED_DATABASE_URL=postgresql://usuario@host:5432/tsm_core_restore_test \\
        python scripts/verify_restored_database.py [--json recibo.json]

Para comparar con producción, correrlo también contra el origen en el mismo
momento; los dos recibos deben coincidir salvo la actividad posterior al punto
restaurado.

Exit codes: 0 recibo generado, 1 la copia no sirve (sin revisión, sin
administrador activo, tablas faltantes), 2 sin destino.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import create_engine, inspect, text

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from utils.database_settings import sanitized_target  # noqa: E402

#: Tablas cuyo conteo se compara entre origen y copia.
COUNTED = (
    'usuarios', 'roles_sistema', 'catalogo_ot', 'ot_origen', 'packing_lists',
    'componentes_ot', 'avance_elemento_proceso', 'eventos_produccion',
    'registros_tareo_produccion', 'tramos_tareo_produccion', 'bitacora_ot',
    'eventos_auditoria', 'requerimientos', 'requerimiento_detalle',
    'personal_produccion', 'attendance_people', 'attendance_events',
    'fotos_seguimiento', 'documentos_seguimiento', 'bandeja_fotografias',
)
#: Columna de fecha que dice hasta cuándo llega la información de cada tabla.
RECENCY = {
    'eventos_auditoria': 'fecha_creacion',
    'bitacora_ot': 'fecha_creacion',
    'registros_tareo_produccion': 'fecha_creacion',
    'eventos_produccion': 'fecha_hora',
    'attendance_events': 'occurred_at',
}
#: Referencias a archivos que viven en Drive, no en la base.
DRIVE_REFERENCES = {
    'fotos_seguimiento': 'drive_file_id',
    'documentos_seguimiento': 'drive_file_id',
    'bandeja_fotografias': 'drive_file_id',
}


def receipt(url):
    started = time.perf_counter()
    engine = create_engine(url)
    report = {
        'generado': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'destino': sanitized_target(url) if callable(sanitized_target) else None,
        'revision': None,
        'conteos': {},
        'mas_reciente': {},
        'referencias_drive': {},
        'administradores_activos': 0,
        'problemas': [],
    }
    with engine.connect() as connection:
        connection.execute(text('SET TRANSACTION READ ONLY'))
        tables = set(inspect(connection).get_table_names())
        if 'alembic_version' in tables:
            report['revision'] = connection.execute(text('SELECT version_num FROM alembic_version')).scalar()
        else:
            report['problemas'].append('sin alembic_version: no se sabe qué esquema tiene')
        for table in COUNTED:
            if table not in tables:
                report['conteos'][table] = None
                continue
            report['conteos'][table] = connection.execute(text(f'SELECT count(*) FROM {table}')).scalar()
        for table, column in RECENCY.items():
            if table in tables and column in {c['name'] for c in inspect(connection).get_columns(table)}:
                value = connection.execute(text(f'SELECT max({column}) FROM {table}')).scalar()
                report['mas_reciente'][table] = value.isoformat() if value else None
        for table, column in DRIVE_REFERENCES.items():
            if table in tables:
                report['referencias_drive'][table] = connection.execute(text(
                    f'SELECT count(DISTINCT {column}) FROM {table} WHERE {column} IS NOT NULL'
                )).scalar()
        if {'usuarios', 'usuario_roles', 'roles_sistema'} <= tables:
            report['administradores_activos'] = connection.execute(text("""
                SELECT count(DISTINCT u.id) FROM usuarios u
                JOIN usuario_roles ur ON ur.usuario_id = u.id
                JOIN roles_sistema r ON r.id = ur.rol_id
                WHERE u.activo AND r.clave = 'administrador_sistema'
            """)).scalar()
        connection.rollback()
    engine.dispose()
    missing = [table for table in ('usuarios', 'catalogo_ot', 'packing_lists', 'componentes_ot')
               if report['conteos'].get(table) is None]
    if missing:
        report['problemas'].append(f'faltan tablas esenciales: {", ".join(missing)}')
    if not report['administradores_activos']:
        report['problemas'].append('ningún administrador activo: nadie podría entrar a administrar')
    report['segundos_verificacion'] = round(time.perf_counter() - started, 2)
    return report


def main():
    parser = argparse.ArgumentParser(description='Recibo de solo lectura de una base restaurada.')
    parser.add_argument('--json', help='Guardar el recibo en este archivo.')
    options = parser.parse_args()
    url = os.environ.get('RESTORED_DATABASE_URL', '').strip()
    if not url:
        print('Falta RESTORED_DATABASE_URL.')
        return 2
    report = receipt(url)
    text_report = json.dumps(report, ensure_ascii=False, indent=2)
    print(text_report)
    if options.json:
        Path(options.json).write_text(text_report, encoding='utf-8')
    return 1 if report['problemas'] else 0


if __name__ == '__main__':
    raise SystemExit(main())
