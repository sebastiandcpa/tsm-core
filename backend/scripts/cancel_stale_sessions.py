# -*- coding: utf-8 -*-
"""Anula las sesiones de trabajo que quedaron abiertas y no miden nada.

Una sesión nace de un inicio real y se cierra al terminar. La que lleva días
abierta no dice cuántas horas trabajó nadie: dice que alguien olvidó cerrarla.
Mientras siga abierta ensucia las alertas del tareo y esconde las diferencias
que sí importan.

Se anulan, no se borran. ``ANULADA`` es exactamente lo que ocurrió —una sesión
que nunca midió trabajo— y deja el rastro de que existió; borrarla fingiría
que nadie apretó nunca ese botón. Las horas pagadas no dependen de esto: viven
en el tareo, que es otra cosa.

Uso (desde ``backend/``)::

    python scripts/cancel_stale_sessions.py                  # simula
    python scripts/cancel_stale_sessions.py --commit         # anula
    python scripts/cancel_stale_sessions.py --hours 48       # sólo las peores
"""

from __future__ import annotations

import argparse
import os
import pathlib
import sys
from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine, text

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from utils.database_settings import apply_ssl_defaults, sanitized_target  # noqa: E402

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]

#: Una jornada larga cabe en doce horas; más que eso es un olvido, no un turno.
DEFAULT_STALE_HOURS = 12

OBSERVATION = 'Anulada por limpieza: quedó abierta y no midió trabajo real.'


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
    parser.add_argument('--hours', type=int, default=DEFAULT_STALE_HOURS)
    parser.add_argument('--commit', action='store_true')
    args = parser.parse_args(argv)

    _load_env()
    url = args.database_url or os.environ.get('DATABASE_URL')
    if not url:
        parser.error('Falta --database-url o la variable DATABASE_URL.')

    cutoff = datetime.now(timezone.utc) - timedelta(hours=args.hours)
    print(f'Destino : {sanitized_target(url)}')
    print(f'Anula las sesiones abiertas antes de {cutoff.isoformat()}')

    engine = create_engine(apply_ssl_defaults(url))
    connection = engine.connect()
    transaction = connection.begin()
    try:
        stale = list(connection.execute(
            text(
                """SELECT s.id, s.estado, s.inicio, p.nombre, o.ot
                     FROM sesiones_personal_proceso s
                     JOIN asignaciones_personal_proceso a ON a.id = s.asignacion_id
                     JOIN personal_produccion p ON p.id = a.personal_id
                     LEFT JOIN avance_elemento_proceso av ON av.id = a.avance_id
                     LEFT JOIN componentes_ot c ON c.id = av.componente_id
                     LEFT JOIN packing_lists pl ON pl.id = c.pl_id
                     LEFT JOIN catalogo_ot o ON o.item = pl.ot_id
                    WHERE s.estado IN ('ABIERTA', 'PAUSADA')
                      AND s.inicio < :cutoff
                    ORDER BY s.inicio"""
            ),
            {'cutoff': cutoff},
        ))
        print(f'\nSesiones a anular: {len(stale)}')
        for row in stale:
            age = (datetime.now(timezone.utc) - row.inicio).total_seconds() / 3600
            print(f'  {row.id:>5}  {row.nombre:<38} OT {row.ot or "—":<12} '
                  f'{age:7.1f} h abierta')

        if args.commit and stale:
            connection.execute(
                text(
                    'UPDATE sesiones_personal_proceso SET '
                    "  estado = 'ANULADA', fin = :fin, "
                    '  observacion = COALESCE(observacion, :nota) '
                    'WHERE id = ANY(:ids)'
                ),
                {
                    'ids': [row.id for row in stale],
                    # El fin es el momento de la anulación, no una hora
                    # inventada de término: nadie sabe cuándo dejó de trabajar.
                    'fin': datetime.now(timezone.utc),
                    'nota': OBSERVATION,
                },
            )
            transaction.commit()
        else:
            transaction.rollback()
    finally:
        connection.close()

    if not args.commit:
        print('\nSIMULACIÓN: no se escribió nada. Repite con --commit.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
