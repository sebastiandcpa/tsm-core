# -*- coding: utf-8 -*-
"""Quita el segundo factor de una cuenta que perdió su teléfono (TSM-SEC-004).

Es la vía de recuperación: la persona vuelve a entrar sólo con su contraseña
y, si MFA_REQUIRED_FOR_ADMINS está activo y es administradora, el sistema le
pide dar de alta un factor nuevo. Deja el evento MFA_RESET_BY_OPERATOR en
``auth_security_events``.

Confirma la identidad de la persona por otro canal antes de usarlo.
**Simula por defecto**; sólo borra con ``--commit``.

Uso (desde ``backend/``)::

    python scripts/reset_user_mfa.py --username jperez
    python scripts/reset_user_mfa.py --username jperez --commit
"""

from __future__ import annotations

import argparse
import os
import pathlib
import sys

from sqlalchemy import create_engine, delete, select
from sqlalchemy.orm import Session

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from models.auth_security import AuthMfaFactor, AuthSecurityEvent  # noqa: E402
from models.usuario import Usuario  # noqa: E402
from utils.clock import utc_now_aware  # noqa: E402
from utils.database_settings import apply_ssl_defaults, sanitized_target  # noqa: E402


def reset(session, username, *, apply=False):
    """``'no_user'``, ``'no_factor'`` o ``'reset'`` (borrado sólo si ``apply``)."""
    normalized = username.strip().lower()
    user = session.execute(select(Usuario).where(Usuario.username == normalized)).scalar_one_or_none()
    if user is None:
        return 'no_user'
    factor = session.execute(select(AuthMfaFactor).where(AuthMfaFactor.user_id == user.id)).scalar_one_or_none()
    if factor is None:
        return 'no_factor'
    if apply:
        session.execute(delete(AuthMfaFactor).where(AuthMfaFactor.user_id == user.id))
        session.add(AuthSecurityEvent(
            user_id=user.id,
            normalized_username=normalized,
            event_type='MFA_RESET_BY_OPERATOR',
            created_at=utc_now_aware(),
        ))
    return 'reset'


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--username', required=True)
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
        result = reset(session, args.username, apply=args.commit)
        if result == 'no_user':
            print('No existe esa cuenta.')
            return 1
        if result == 'no_factor':
            print('La cuenta no tiene segundo factor; nada que quitar.')
            return 0
        if args.commit:
            session.commit()
            print('Segundo factor quitado. La cuenta entra sólo con contraseña.')
        else:
            session.rollback()
            print('Simulación: la cuenta tiene segundo factor. Usa --commit para quitarlo.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
