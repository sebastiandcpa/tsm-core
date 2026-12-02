"""Segundo factor TOTP (RFC 6238) para entrar a TSM Core (TSM-SEC-004).

Sin dependencias nuevas: HMAC-SHA1, pasos de 30 s y códigos de 6 dígitos,
lo que aceptan Google Authenticator, Microsoft Authenticator, Authy y 1Password.

Reglas:

* Se acepta el paso actual y uno a cada lado (reloj del teléfono desfasado).
* Un código ya usado no vuelve a servir (``last_used_step``).
* Cinco códigos errados bloquean el segundo factor 15 minutos. El contador
  vive en la base, no en la cookie, para que reenviar una cookie vieja no
  reinicie los intentos.
* El secreto se guarda en claro en ``auth_mfa_factors``: protege contra el
  robo de la contraseña, no contra quien ya leyó la base. Riesgo aceptado y
  documentado en docs/SECURITY_AND_RBAC.md.
"""
import base64
import hashlib
import hmac
import os
import secrets
import struct
from datetime import timedelta, timezone
from urllib.parse import quote

from db_config import db
from models.auth_security import AuthMfaFactor
from utils.clock import utc_now_aware
from utils.schema_capabilities import get_schema_capabilities

STEP_SECONDS = 30
DIGITS = 6
VALID_WINDOW = 1
MAX_FAILED_ATTEMPTS = 5
LOCK_DURATION = timedelta(minutes=15)
ISSUER = 'TSM Core'


def required_for_admins():
    """MFA_REQUIRED_FOR_ADMINS=true obliga a los administradores a usarlo.

    Apagado por omisión: encenderlo sin que el administrador haya dado de alta
    su factor lo llevaría a la pantalla de alta en su próximo ingreso.
    """
    return os.environ.get('MFA_REQUIRED_FOR_ADMINS', '').strip().lower() in {'1', 'true', 'yes', 'on'}


def generate_secret():
    return base64.b32encode(secrets.token_bytes(20)).decode('ascii').rstrip('=')


def _key(secret):
    padded = secret + '=' * (-len(secret) % 8)
    return base64.b32decode(padded.upper())


def code_at(secret, step):
    digest = hmac.new(_key(secret), struct.pack('>Q', step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack('>I', digest[offset:offset + 4])[0] & 0x7FFFFFFF
    return str(value % (10 ** DIGITS)).zfill(DIGITS)


def current_step(now=None):
    return int((now or utc_now_aware()).timestamp()) // STEP_SECONDS


def provisioning_uri(secret, username):
    label = quote(f'{ISSUER}:{username}')
    return (
        f'otpauth://totp/{label}?secret={secret}&issuer={quote(ISSUER)}'
        f'&algorithm=SHA1&digits={DIGITS}&period={STEP_SECONDS}'
    )


def _normalize_code(code):
    if not isinstance(code, str):
        return None
    digits = ''.join(code.split())
    if len(digits) != DIGITS or not digits.isdigit():
        return None
    return digits


def _matching_step(secret, code, now):
    step = current_step(now)
    for candidate in range(step - VALID_WINDOW, step + VALID_WINDOW + 1):
        if hmac.compare_digest(code_at(secret, candidate), code):
            return candidate
    return None


def available():
    """La base ya tiene ``auth_mfa_factors`` (migración 20261202_0107).

    Sin ella nadie tiene segundo factor y el ingreso sigue con la contraseña:
    la imagen nueva puede servir antes de que se aplique la migración.
    """
    return bool(getattr(get_schema_capabilities(), 'supports_mfa', False))


def factor_for(user_id):
    if not available():
        return None
    return AuthMfaFactor.query.filter_by(user_id=user_id).one_or_none()


def is_enabled(user_id):
    factor = factor_for(user_id)
    return factor is not None and factor.confirmed_at is not None


def is_admin(user):
    # has_role('admin') también reconoce administrador_sistema.
    return bool(user.has_role('admin'))


def enrollment_required(user):
    """El administrador debe dar de alta su factor antes de seguir."""
    return required_for_admins() and available() and is_admin(user) and not is_enabled(user.id)


def _aware(value):
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def retry_after_seconds(factor, now=None):
    now = now or utc_now_aware()
    locked_until = _aware(factor.locked_until)
    if locked_until is None or locked_until <= now:
        return 0
    return max(1, int((locked_until - now).total_seconds()))


def verify(factor, code, now=None):
    """Devuelve ``'ok'``, ``'invalid'`` o ``'locked'`` y deja el cambio en la sesión.

    El llamador hace el commit. Un código válido reinicia el contador y
    registra el paso usado para que no pueda repetirse.
    """
    now = now or utc_now_aware()
    if retry_after_seconds(factor, now):
        return 'locked'
    normalized = _normalize_code(code)
    step = _matching_step(factor.secret, normalized, now) if normalized else None
    if step is None or (factor.last_used_step is not None and step <= factor.last_used_step):
        factor.failed_attempts = (factor.failed_attempts or 0) + 1
        if factor.failed_attempts >= MAX_FAILED_ATTEMPTS:
            factor.failed_attempts = 0
            factor.locked_until = now + LOCK_DURATION
            return 'locked'
        return 'invalid'
    factor.last_used_step = step
    factor.failed_attempts = 0
    factor.locked_until = None
    return 'ok'


def start_enrollment(user, now=None):
    """Crea (o reemplaza, si aún no se confirmó) el secreto en alta."""
    now = now or utc_now_aware()
    factor = factor_for(user.id)
    if factor is not None and factor.confirmed_at is not None:
        return None
    if factor is None:
        factor = AuthMfaFactor(user_id=user.id, created_at=now)
        db.session.add(factor)
    factor.secret = generate_secret()
    factor.created_at = now
    factor.last_used_step = None
    factor.failed_attempts = 0
    factor.locked_until = None
    return factor


def confirm_enrollment(user, code, now=None):
    """``'ok'``, ``'invalid'``, ``'locked'`` o ``'not_started'``."""
    now = now or utc_now_aware()
    factor = factor_for(user.id)
    if factor is None or factor.confirmed_at is not None:
        return 'not_started'
    result = verify(factor, code, now)
    if result == 'ok':
        factor.confirmed_at = now
    return result


def remove(user_id):
    factor = factor_for(user_id)
    if factor is None:
        return False
    db.session.delete(factor)
    return True
