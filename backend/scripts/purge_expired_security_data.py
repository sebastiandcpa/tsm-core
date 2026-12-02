# -*- coding: utf-8 -*-
"""Purga datos de seguridad y de acceso vencidos (TSM-DB-002).

Borra sólo telemetría de inicio de sesión, sesiones revocadas, solicitudes de
contraseña resueltas y visitas por enlace de invitado, según los plazos de
``services/data_retention.py``. No toca órdenes, avances, bitácora ni
``eventos_auditoria``.

**Simula por defecto.** Ejecutarlo con ``--commit`` sobre la base real
requiere aprobar antes los plazos en ``docs/DATA_RETENTION.md`` y un respaldo
reciente.

Uso (desde ``backend/``)::

    python scripts/purge_expired_security_data.py             # simula
    python scripts/purge_expired_security_data.py --commit    # borra
"""

from __future__ import annotations

import argparse
import os
import pathlib
import sys

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from services.data_retention import purge  # noqa: E402
from utils.clock import utc_now_aware  # noqa: E402
from utils.database_settings import apply_ssl_defaults, sanitized_target  # noqa: E402


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database-url', default=None)
    parser.add_argument('--commit', action='store_true')
    args = parser.parse_args(argv)

    url = args.database_url or os.environ.get('DATABASE_URL')
    if not url:
        parser.error('Falta --database-url o la variable DATABASE_URL.')

    print(f'Destino : {sanitized_target(url)}')
    print('Modo    : ' + ('BORRAR' if args.commit else 'simulación (nada se borra)'))
    engine = create_engine(apply_ssl_defaults(url))
    with Session(engine) as session:
        results = purge(session, utc_now_aware(), apply=args.commit)
        for name, count in results:
            print(f'  {count:>8}  {name}')
        if args.commit:
            session.commit()
            print('Borrado confirmado.')
        else:
            session.rollback()
            print('Simulación: no se borró nada. Usa --commit para borrar.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
