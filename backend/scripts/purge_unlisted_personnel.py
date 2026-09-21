# -*- coding: utf-8 -*-
"""Borra el personal que no existe en el Excel de tareo, con todo lo que cuelga.

El directorio de planta es el Excel. Quien quedó en la base sin código de
trabajador no vino de ahí: son fichas escritas a mano durante las pruebas,
antes de que existiera el tareo. No representan a nadie de la planta.

Esto BORRA de verdad, y arrastra lo que esas fichas tocaron: sus asignaciones
a procesos y sus sesiones de trabajo. Es irreversible y por eso hay que pedirlo
dos veces.

La frontera es el código de trabajador, no el nombre ni la actividad: alguien
del Excel con OT a cuestas no se toca jamás, por mucho que se le parezca.

Los eventos de producción quedan fuera del alcance. La base los protege con un
disparador que rechaza cualquier borrado: son la bitácora de lo que ocurrió y
ese guardián existe para que nadie la reescriba. Una ficha con eventos se
informa y se deja quieta; desactivar esa protección no es tarea de un script.

Uso (desde ``backend/``)::

    python scripts/purge_unlisted_personnel.py            # simula
    python scripts/purge_unlisted_personnel.py --commit   # borra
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
        targets = list(connection.execute(text(
            """SELECT p.id, p.nombre, p.activo,
                      (SELECT count(*) FROM asignaciones_personal_proceso a
                        WHERE a.personal_id = p.id) AS asignaciones,
                      (SELECT count(*) FROM registros_tareo_produccion t
                        WHERE t.personal_id = p.id) AS tareo,
                      (SELECT count(*) FROM sesiones_personal_proceso s
                         JOIN asignaciones_personal_proceso a ON a.id = s.asignacion_id
                        WHERE a.personal_id = p.id) AS sesiones,
                      (SELECT count(*) FROM eventos_produccion e
                         JOIN asignaciones_personal_proceso a ON a.id = e.asignacion_id
                        WHERE a.personal_id = p.id) AS eventos
                 FROM personal_produccion p
                WHERE p.codigo_trabajador IS NULL
                ORDER BY p.id"""
        )))

        print(f'\nFichas sin código de trabajador: {len(targets)}')
        for row in targets:
            estado = 'activo' if row.activo else 'inactivo'
            print(f'  {row.id:>4}  {row.nombre:<34} {estado:<9} '
                  f'asignaciones {row.asignaciones}, sesiones {row.sesiones}, '
                  f'eventos {row.eventos}, tareo {row.tareo}')

        if not targets:
            print('\nNo hay nada que borrar.')
            transaction.rollback()
            return 0

        # La bitácora manda: una ficha con eventos no se puede desarmar sin
        # reescribir lo que ocurrió, así que se queda.
        blocked = [row for row in targets if row.eventos]
        for row in blocked:
            print(f'\n  SE CONSERVA {row.id} {row.nombre}: tiene '
                  f'{row.eventos} eventos de producción y la bitácora está '
                  f'protegida contra borrados.')

        ids = [row.id for row in targets if not row.eventos]
        if not ids:
            print('\nNada que borrar: todo lo demás tiene bitácora.')
            transaction.rollback()
            return 0

        # En orden de dependencia: lo que apunta a la asignación primero, la
        # asignación después, y la persona al final.
        steps = (
            ('sesiones de trabajo',
             """DELETE FROM sesiones_personal_proceso WHERE asignacion_id IN
                  (SELECT id FROM asignaciones_personal_proceso
                    WHERE personal_id = ANY(:ids))"""),
            ('registros de tareo',
             'DELETE FROM registros_tareo_produccion WHERE personal_id = ANY(:ids)'),
            ('asignaciones',
             'DELETE FROM asignaciones_personal_proceso WHERE personal_id = ANY(:ids)'),
            ('fichas de personal',
             'DELETE FROM personal_produccion WHERE id = ANY(:ids)'),
        )
        print()
        for label, statement in steps:
            result = connection.execute(text(statement), {'ids': ids})
            print(f'  {label:<24} {result.rowcount}')

        if args.commit:
            transaction.commit()
            print('\nBorrado.')
        else:
            transaction.rollback()
            print('\nSIMULACIÓN: no se borró nada. Repite con --commit.')
    finally:
        connection.close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
