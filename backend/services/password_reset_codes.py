"""«¿Olvidaste tu contraseña?» con un código de 6 dígitos enviado al correo.

El usuario escribe su usuario o su correo; si la cuenta está activa y tiene
correo registrado, le llega un código que vence en ``CODE_TTL`` y sirve una
vez. Con él elige su contraseña nueva, sin pasar por el administrador. Las
respuestas nunca revelan si la cuenta existe ni si tiene correo.

Sin la migración 20261210_0109 o sin cuenta de correo configurada, no está
disponible y el ingreso ofrece la solicitud al administrador de siempre.
"""
import re
import secrets
from datetime import timedelta

from sqlalchemy import func
from werkzeug.security import check_password_hash, generate_password_hash

from db_config import db
from models.auth_security import AuthLoginState, AuthPasswordResetCode, AuthUserEmail
from models.usuario import Usuario
from services import mail_service
from services.auth_security_service import (
    _get_or_create_state,
    _record_event,
    normalize_username,
    utc_now,
    validate_password,
)
from utils.schema_capabilities import get_schema_capabilities

CODE_TTL = timedelta(minutes=15)
RESEND_WAIT = timedelta(minutes=1)
CODES_PER_HOUR = 5
ATTEMPTS_PER_CODE = 5

#: Marca el cambio hecho con el código. Cuenta como un nuevo comienzo para el
#: bloqueo por dirección: los fallos anteriores ya no lo bloquean.
CODE_RESET_EVENT = 'PASSWORD_RESET_CODE_USED'
CODE_REQUESTED_EVENT = 'PASSWORD_RESET_CODE_REQUESTED'
CODE_FAILED_EVENT = 'PASSWORD_RESET_CODE_FAILED'

INVALID_CODE_MESSAGE = 'El código no es correcto o ya venció. Pide uno nuevo.'

_EMAIL_PATTERN = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')


def schema_ready():
    return bool(getattr(get_schema_capabilities(), 'supports_password_reset_codes', False))


def available():
    return schema_ready() and mail_service.configured()


# ---------------------------------------------------------------------------
# Correo de la cuenta
# ---------------------------------------------------------------------------

def normalize_email(value):
    return (value or '').strip().lower() if isinstance(value, str) else ''


def email_error(value):
    """Mensaje si el correo no sirve; ``None`` si está bien o viene vacío."""
    email = normalize_email(value)
    if not email:
        return None
    if len(email) > 120 or not _EMAIL_PATTERN.fullmatch(email):
        return 'El correo no es válido.'
    return None


def emails_by_user(user_ids):
    if not schema_ready():
        return {}
    user_ids = list(user_ids)
    if not user_ids:
        return {}
    rows = AuthUserEmail.query.filter(AuthUserEmail.user_id.in_(user_ids)).all()
    return {row.user_id: row.email for row in rows}


def email_in_use_by_other(email, user_id):
    email = normalize_email(email)
    if not email or not schema_ready():
        return False
    query = AuthUserEmail.query.filter(AuthUserEmail.email == email)
    if user_id is not None:
        query = query.filter(AuthUserEmail.user_id != user_id)
    return query.first() is not None


def set_email(user, value):
    """Guarda o borra el correo; el llamador valida y hace el commit."""
    if not schema_ready():
        return
    email = normalize_email(value)
    row = db.session.get(AuthUserEmail, user.id)
    if not email:
        if row is not None:
            db.session.delete(row)
        return
    if row is None:
        db.session.add(AuthUserEmail(user_id=user.id, email=email, updated_at=utc_now()))
    elif row.email != email:
        row.email = email
        row.updated_at = utc_now()


# ---------------------------------------------------------------------------
# Código
# ---------------------------------------------------------------------------

def _find_account(identifier):
    """Cuenta activa con correo, por usuario o por correo."""
    if not isinstance(identifier, str) or not identifier.strip():
        return None, None
    value = identifier.strip()
    user = Usuario.get_by_username(normalize_username(value))
    if user is None and '@' in value:
        row = AuthUserEmail.query.filter(AuthUserEmail.email == normalize_email(value)).first()
        user = db.session.get(Usuario, row.user_id) if row is not None else None
    if user is None or not user.activo:
        return None, None
    row = db.session.get(AuthUserEmail, user.id)
    return (user, row.email) if row is not None else (None, None)


def _message(user, code):
    minutes = int(CODE_TTL.total_seconds() // 60)
    return (
        f'Hola, {user.nombre}:\n\n'
        f'Tu código para cambiar la contraseña del MES de TSM Core es:\n\n'
        f'    {code}\n\n'
        f'Escríbelo en la pantalla de ingreso, en «¿Olvidaste tu contraseña?». '
        f'Vence en {minutes} minutos y sirve una sola vez.\n\n'
        f'Si no lo pediste, ignora este correo: tu contraseña sigue igual.\n\n'
        f'TSM Core · mes.tsmcore.com\n'
    )


def request_code(identifier):
    """Envía un código si corresponde. No devuelve nada que revele la cuenta."""
    if not available():
        return
    now = utc_now()
    user, email = _find_account(identifier)
    label = normalize_username(identifier if isinstance(identifier, str) else '')[:50] or 'desconocido'
    if user is None:
        _record_event(CODE_REQUESTED_EVENT, label, None, now)
        db.session.commit()
        return
    label = normalize_username(user.username)
    last = (
        AuthPasswordResetCode.query.filter_by(user_id=user.id)
        .order_by(AuthPasswordResetCode.created_at.desc())
        .first()
    )
    recent = (
        db.session.query(func.count(AuthPasswordResetCode.id))
        .filter(AuthPasswordResetCode.user_id == user.id,
                AuthPasswordResetCode.created_at > now - timedelta(hours=1))
        .scalar()
    ) or 0
    if (last is not None and _aware(last.created_at) + RESEND_WAIT > now) or recent >= CODES_PER_HOUR:
        _record_event(CODE_REQUESTED_EVENT, label, user.id, now)
        db.session.commit()
        return
    (
        AuthPasswordResetCode.query
        .filter(AuthPasswordResetCode.user_id == user.id,
                AuthPasswordResetCode.used_at.is_(None),
                AuthPasswordResetCode.expires_at > now)
        .update({AuthPasswordResetCode.expires_at: now}, synchronize_session=False)
    )
    code = f'{secrets.randbelow(1_000_000):06d}'
    db.session.add(AuthPasswordResetCode(
        user_id=user.id,
        code_hash=generate_password_hash(code),
        created_at=now,
        expires_at=now + CODE_TTL,
        attempts=0,
    ))
    _record_event(CODE_REQUESTED_EVENT, label, user.id, now)
    db.session.commit()
    mail_service.send(email, 'Tu código para cambiar la contraseña del MES', _message(user, code))


def reset_with_code(identifier, code, password, confirmation):
    """``('success'|'invalid'|'validation', mensaje)``."""
    if not available():
        return 'invalid', INVALID_CODE_MESSAGE
    now = utc_now()
    user, _email = _find_account(identifier)
    if user is None:
        return 'invalid', INVALID_CODE_MESSAGE
    entry = (
        AuthPasswordResetCode.query.filter_by(user_id=user.id)
        .order_by(AuthPasswordResetCode.created_at.desc())
        .with_for_update()
        .first()
    )
    if (entry is None or entry.used_at is not None or _aware(entry.expires_at) <= now
            or entry.attempts >= ATTEMPTS_PER_CODE):
        return 'invalid', INVALID_CODE_MESSAGE
    code = re.sub(r'\D', '', code) if isinstance(code, str) else ''
    if len(code) != 6 or not check_password_hash(entry.code_hash, code):
        entry.attempts += 1
        _record_event(CODE_FAILED_EVENT, normalize_username(user.username), user.id, now)
        db.session.commit()
        return 'invalid', INVALID_CODE_MESSAGE
    validation_error = validate_password(password, confirmation)
    if validation_error:
        return 'validation', validation_error

    user = db.session.get(Usuario, user.id, with_for_update=True, populate_existing=True)
    user.password_hash = generate_password_hash(password)
    entry.used_at = now
    normalized = normalize_username(user.username)
    state = _get_or_create_state(normalized, user.id)
    state.failed_attempts = 0
    state.first_failed_at = None
    state.last_failed_at = None
    state.locked_until = None
    AuthLoginState.query.filter_by(user_id=user.id, must_change_password=True).update(
        {AuthLoginState.must_change_password: False}, synchronize_session=False,
    )
    _record_event(CODE_RESET_EVENT, normalized, user.id, now)
    from services import audit_trail
    audit_trail.record(
        'USUARIO_CONTRASENA_RESTABLECIDA', entidad_tipo='usuario', entidad_id=user.id,
        actor=user, metadata={'via': 'codigo_por_correo'},
    )
    db.session.commit()
    return 'success', None


def _aware(moment):
    from services.auth_security_service import _aware_utc
    return _aware_utc(moment)
