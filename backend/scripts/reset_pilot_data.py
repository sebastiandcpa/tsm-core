# -*- coding: utf-8 -*-
"""Deja las OT limpias para empezar a operar, sin tocar el catálogo ni la gente.

Lo cargado hasta ahora fue prueba. Esto vacía lo que se llenó probando y deja
las OT como el primer día: sin packing list, sin incidencias, sin mensajes ni
historial, y sin una fecha de término que haga parecer terminada una orden que
todavía no empieza.

Lo que NUNCA se toca: el catálogo de OT, los usuarios, los roles, el personal
de producción ni el tareo. Las OT siguen ahí con su número, cliente y
descripción; lo que se borra es lo que colgaba de ellas.

Los eventos de producción son la excepción y no se borran. La base los protege
con un disparador que rechaza cualquier borrado: son la bitácora de lo que
ocurrió. Un packing list cuyo avance tenga eventos se informa y se conserva
entero, porque desarmarlo a medias dejaría una historia que parece completa y
no lo está.

Uso (desde ``backend/``)::

    python scripts/reset_pilot_data.py            # sólo mira e informa
    python scripts/reset_pilot_data.py --commit   # borra
"""

from __future__ import annotations

import argparse
import os
import pathlib
import sys

from sqlalchemy import create_engine, text

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from utils.database_settings import apply_ssl_defaults, sanitized_target  # noqa: E402

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]


def _load_env():
    env_file = REPO_ROOT / '.env'
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding='utf-8').splitlines():
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        key, _, value = line.partition('=')
        os.environ.setdefault(key.strip(), value.strip())


def _scalar(connection, statement):
    return connection.execute(text(statement)).scalar() or 0


def inventory(connection):
    """Lo que hay hoy colgando de las OT, antes de tocar nada."""
    counts = {
        'packing lists': 'SELECT count(*) FROM packing_lists',
        'elementos': 'SELECT count(*) FROM componentes_ot',
        'avances de proceso': 'SELECT count(*) FROM avance_elemento_proceso',
        'asignaciones': 'SELECT count(*) FROM asignaciones_personal_proceso',
        'sesiones de trabajo': 'SELECT count(*) FROM sesiones_personal_proceso',
        'eventos de producción': 'SELECT count(*) FROM eventos_produccion',
        'incidencias': 'SELECT count(*) FROM incidencias_produccion',
        'mensajes e historial': 'SELECT count(*) FROM bitacora_ot',
        'importaciones de packing': 'SELECT count(*) FROM importaciones_packing_list',
        'revisiones de packing': 'SELECT count(*) FROM packing_list_revisions',
        'registros de tareo': 'SELECT count(*) FROM registros_tareo_produccion',
        'OT con fecha de término': (
            'SELECT count(*) FROM catalogo_ot WHERE fecha_termino IS NOT NULL'
        ),
    }
    print('\n--- Lo que hay hoy ---')
    for label, statement in counts.items():
        print(f'  {label:<26} {_scalar(connection, statement)}')


def protected_packing_lists(connection):
    """Packing lists cuyo avance ya tiene bitácora: no se pueden desarmar."""
    return list(connection.execute(text(
        """SELECT pl.id, pl.nombre, o.ot, count(e.id) AS eventos
             FROM packing_lists pl
             JOIN componentes_ot c ON c.pl_id = pl.id
             JOIN avance_elemento_proceso a ON a.componente_id = c.id
             JOIN eventos_produccion e ON e.avance_id = a.id
             LEFT JOIN catalogo_ot o ON o.item = pl.ot_id
            GROUP BY pl.id, pl.nombre, o.ot
            ORDER BY pl.id"""
    )))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database-url', default=None)
    parser.add_argument('--commit', action='store_true')
    args = parser.parse_args(argv)

    _load_env()
    url = args.database_url or os.environ.get('DATABASE_URL')
    if not url:
        parser.error('Falta --database-url o la variable DATABASE_URL.')

    print(f'Destino : {sanitized_target(url)}')
    engine = create_engine(apply_ssl_defaults(url))
    connection = engine.connect()
    transaction = connection.begin()
    try:
        inventory(connection)

        blocked = protected_packing_lists(connection)
        keep_ids = [row.id for row in blocked]
        if blocked:
            print('\n--- Packing lists que se conservan ---')
            for row in blocked:
                print(f'  {row.id:>4}  {(row.nombre or "sin nombre"):<30} '
                      f'OT {row.ot or "—":<12} {row.eventos} eventos')
            print('  Su avance ya tiene bitácora de producción, que la base '
                  'protege contra borrados.')

        # En orden de dependencia. Los elementos y sus avances caen solos por
        # cascada al borrar el packing list; lo que va antes es lo que la base
        # sujeta con RESTRICT.
        steps = (
            ('mensajes e historial', 'DELETE FROM bitacora_ot', {}),
            ('incidencias', 'DELETE FROM incidencias_produccion', {}),
            ('líneas de revisión',
             'DELETE FROM packing_list_revision_items WHERE revision_id IN '
             '  (SELECT id FROM packing_list_revisions '
             '    WHERE pl_id <> ALL(:keep))', {'keep': keep_ids}),
            ('revisiones de packing',
             'DELETE FROM packing_list_revisions WHERE pl_id <> ALL(:keep)',
             {'keep': keep_ids}),
            ('sesiones de trabajo',
             'DELETE FROM sesiones_personal_proceso WHERE asignacion_id IN '
             '  (SELECT a.id FROM asignaciones_personal_proceso a '
             '     JOIN avance_elemento_proceso av ON av.id = a.avance_id '
             '     JOIN componentes_ot c ON c.id = av.componente_id '
             '    WHERE c.pl_id <> ALL(:keep))', {'keep': keep_ids}),
            ('tareo por elemento',
             'DELETE FROM registros_tareo_produccion WHERE avance_id IN '
             '  (SELECT av.id FROM avance_elemento_proceso av '
             '     JOIN componentes_ot c ON c.id = av.componente_id '
             '    WHERE c.pl_id <> ALL(:keep))', {'keep': keep_ids}),
            ('importaciones de packing',
             'DELETE FROM importaciones_packing_list WHERE pl_id <> ALL(:keep)',
             {'keep': keep_ids}),
            ('packing lists',
             'DELETE FROM packing_lists WHERE id <> ALL(:keep)',
             {'keep': keep_ids}),
            # Una OT que todavía no empieza no puede aparecer terminada.
            ('fechas de término de OT',
             'UPDATE catalogo_ot SET fecha_termino = NULL '
             '  WHERE fecha_termino IS NOT NULL', {}),
        )

        print('\n--- Lo que se borra ---')
        for label, statement, params in steps:
            result = connection.execute(text(statement), params or {})
            print(f'  {label:<26} {result.rowcount}')

        if args.commit:
            transaction.commit()
            print('\nHecho.')
        else:
            transaction.rollback()
            print('\nSIMULACIÓN: no se borró nada. Repite con --commit.')
    finally:
        connection.close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
