# -*- coding: utf-8 -*-
"""Devuelve a su hora real las marcaciones que el reloj del terminal adelantó.

El viernes 25/09/2026, hacia las 17:22, alguien configuró el terminal y su
reloj quedó una hora adelantado. El lunes 28/09, hacia las 08:45, lo pusieron
en hora otra vez (el registro salta de 09:45 a 08:55). Todo lo que se marcó en
medio quedó una hora tarde: la entrada real de las 06:53 figuraba 07:53.

Dos listas, ambas sacadas del propio terminal (número de evento ``serialNo``,
la hora con la que quedó registrado y la real, en UTC):

- ``attendance_dst_fix_20260925.json`` (por defecto): lo marcado con el reloj
  adelantado, eventos 104501–105204. Se resta una hora.
- ``attendance_clock_fix_20260928.json``: lo marcado ya con el reloj en hora
  (desde el evento 105205) que la primera pasada movió por error una hora
  antes. Se devuelve a su hora.

Sólo se toca una marcación si hoy tiene exactamente la hora equivocada:
correrlo dos veces no la mueve dos veces, y lo que no coincida se informa y se
deja como está.

Uso (desde ``backend/``)::

    python scripts/fix_attendance_dst_20260925.py                    # simula
    python scripts/fix_attendance_dst_20260925.py --commit           # corrige
    python scripts/fix_attendance_dst_20260925.py --data attendance_clock_fix_20260928.json --commit
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import sys
from collections import Counter
from datetime import datetime, timedelta

from sqlalchemy import bindparam, create_engine, text

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from utils.database_settings import apply_ssl_defaults, sanitized_target  # noqa: E402

DATA = pathlib.Path(__file__).with_name('attendance_dst_fix_20260925.json')
HERE = pathlib.Path(__file__).parent
PLANT = timedelta(hours=-5)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database-url', default=None)
    parser.add_argument('--device-id', type=int, default=None,
                        help='sólo si hay más de un terminal registrado')
    parser.add_argument('--data', default=DATA.name,
                        help='lista a aplicar, en esta misma carpeta')
    parser.add_argument('--commit', action='store_true')
    args = parser.parse_args(argv)
    data = HERE / pathlib.Path(args.data).name

    url = args.database_url or os.environ.get('DATABASE_URL')
    if not url:
        parser.error('Falta --database-url o la variable DATABASE_URL.')

    plan = {
        row['serial']: (datetime.fromisoformat(row['wrong']), datetime.fromisoformat(row['correct']))
        for row in json.loads(data.read_text(encoding='utf-8'))['events']
    }
    print(f'Destino : {sanitized_target(url)}')
    print(f'Lista   : {data.name}, {len(plan)} marcaciones del terminal')

    engine = create_engine(apply_ssl_defaults(url))
    connection = engine.connect()
    transaction = connection.begin()
    try:
        devices = list(connection.execute(text('SELECT id, name FROM attendance_devices ORDER BY id')))
        if args.device_id is not None:
            devices = [device for device in devices if device.id == args.device_id]
        if len(devices) != 1:
            print('Hay que indicar el terminal con --device-id:')
            for device in connection.execute(text('SELECT id, name FROM attendance_devices ORDER BY id')):
                print(f'  {device.id}  {device.name}')
            transaction.rollback()
            return 2
        device = devices[0]
        print(f'Terminal: {device.id} · {device.name}')

        rows = list(connection.execute(
            text(
                """SELECT id, hikvision_event_id AS serial, occurred_at
                     FROM attendance_events
                    WHERE device_id = :device
                      AND source = 'DEVICE'
                      AND hikvision_event_id IN :serials"""
            ).bindparams(bindparam('serials', expanding=True)),
            {'device': device.id, 'serials': list(plan)},
        ))

        to_fix, done, other = [], 0, []
        for row in rows:
            wrong, correct = plan[row.serial]
            # Postgres devuelve la fecha; SQLite (pruebas), el texto.
            at = row.occurred_at if isinstance(row.occurred_at, datetime) else datetime.fromisoformat(str(row.occurred_at))
            if at == wrong:
                to_fix.append((row.id, correct))
            elif at == correct:
                done += 1
            else:
                other.append(row)

        per_day = Counter((correct + PLANT).date().isoformat() for _, correct in to_fix)
        print(f'\nEn la base      : {len(rows)} de {len(plan)}'
              ' (el resto no son marcaciones de asistencia)')
        print(f'A corregir      : {len(to_fix)}')
        for day, count in sorted(per_day.items()):
            print(f'  {day}: {count}')
        print(f'Ya correctas    : {done}')
        print(f'Con otra hora   : {len(other)} (no se tocan)')
        for row in other[:10]:
            print(f'  evento {row.serial}: registrado {row.occurred_at}')

        if args.commit and to_fix:
            for event_id, correct in to_fix:
                connection.execute(
                    text('UPDATE attendance_events SET occurred_at = :at WHERE id = :id'),
                    {'at': correct, 'id': event_id},
                )
            transaction.commit()
            print(f'\nCorregidas {len(to_fix)} marcaciones.')
        else:
            transaction.rollback()
    finally:
        connection.close()

    if not args.commit:
        print('\nSIMULACIÓN: no se escribió nada. Repite con --commit.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
