import math
from datetime import timedelta, timezone

from flask import request
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from db_config import db
from models.auth_security import (
    AuthLoginState,
    AuthPasswordResetRequest,
    AuthSecurityEvent,
)
from models.usuario import Usuario
from utils.clock import utc_now_aware


#: Evento que marca un inicio de sesión válido. Sólo se registra después de
#: verificar la contraseña, así que es la única fuente honesta del último
#: acceso: un intento fallido, un usuario inexistente o una petición normal de
#: la API no lo producen.
LOGIN_SUCCESS_EVENT = 'LOGIN_SUCCESS'
#: Contraseña correcta de una cuenta con segundo factor; falta el código.
MFA_PENDING_EVENT = 'LOGIN_MFA_PENDING'
MFA_FAILED_EVENT = 'LOGIN_MFA_FAILED'

#: Fallos seguidos desde una misma dirección que bloquean esa dirección para
#: ese usuario. Es el bloqueo que ve quien se equivoca de contraseña.
LOCK_THRESHOLD = 3
LOCK_DURATION = timedelta(minutes=15)
#: Fallos acumulados desde cualquier dirección que bloquean la cuenta entera.
#: Es mucho más alto que ``LOCK_THRESHOLD`` a propósito: si tres intentos de
#: cualquiera bastaran, un tercero podría dejar fuera al administrador cuando
#: quisiera (TSM-SEC-003). Sigue frenando la adivinación repartida en IPs.
ACCOUNT_LOCK_THRESHOLD = 20
#: Una dirección desde la que el usuario entró en este plazo es suya: el
#: bloqueo de la cuenta no se aplica allí, sólo el de la propia dirección.
KNOWN_ADDRESS_WINDOW = timedelta(days=30)
#: Hasta dónde se miran los fallos de una dirección. Acota la consulta; un
#: fallo más antiguo ya no cuenta para el bloqueo.
ADDRESS_FAILURE_LOOKBACK = timedelta(days=1)
MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128

# Equalizes the expensive password verification path when no account exists.
# It is generated once at process startup and never persisted or logged.
_DUMMY_PASSWORD_HASH = generate_password_hash('not-a-real-tsm-password')


utc_now = utc_now_aware


def normalize_username(value):
    return str(value or '').strip().lower()[:50]


def _aware_utc(value):
    if value is None or value.tzinfo is not None:
        return value
    # SQLite drops timezone metadata in tests; PostgreSQL preserves it.
    return value.replace(tzinfo=timezone.utc)


def _request_metadata():
    # ProxyFix already resolved the configured trusted hop count. Reading the
    # raw forwarding header again would accept an untrusted client value.
    ip_address = (request.remote_addr or '')[:45] or None
    user_agent = ' '.join(request.headers.get('User-Agent', '').split())[:255] or None
    return ip_address, user_agent


def _record_event(event_type, normalized_username, user_id=None, now=None):
    ip_address, user_agent = _request_metadata()
    db.session.add(AuthSecurityEvent(
        user_id=user_id,
        normalized_username=normalized_username,
        ip_address=ip_address,
        user_agent_summary=user_agent,
        event_type=event_type,
        created_at=now or utc_now(),
    ))


def record_account_event(event_type, user):
    """Account telemetry in the caller's transaction; no credential values."""
    _record_event(event_type, normalize_username(user.username), user.id)


def _state_for_update(normalized_username):
    return (
        AuthLoginState.query
        .filter_by(normalized_username=normalized_username)
        .populate_existing()
        .with_for_update()
        .one_or_none()
    )


def _get_or_create_state(normalized_username, user_id=None):
    state = _state_for_update(normalized_username)
    if state is not None:
        if user_id is not None and state.user_id is None:
            state.user_id = user_id
        return state

    state = AuthLoginState(
        user_id=user_id,
        normalized_username=normalized_username,
    )
    try:
        # Keep a concurrent unique-key collision inside a savepoint so a
        # caller's pending password/reset changes survive the retry.
        with db.session.begin_nested():
            db.session.add(state)
            db.session.flush()
    except IntegrityError:
        # A concurrent worker created the username row first. Retry after the
        # unique constraint resolves the race, without ever trusting memory.
        state = _state_for_update(normalized_username)
        if state is None:  # pragma: no cover - defensive database anomaly
            raise
        if user_id is not None and state.user_id is None:
            state.user_id = user_id
    return state


def _clear_expired_lock(state, now):
    locked_until = _aware_utc(state.locked_until)
    if locked_until is None or locked_until > now:
        return
    state.failed_attempts = 0
    state.first_failed_at = None
    state.last_failed_at = None
    state.locked_until = None


def _retry_after_seconds(locked_until, now):
    """Segundos enteros hasta que termina el bloqueo, nunca menos de 1."""
    return max(1, math.ceil((locked_until - now).total_seconds()))


def _address_events(normalized_username, ip_address, event_type, since):
    return (
        db.session.query(AuthSecurityEvent.created_at)
        .filter(
            AuthSecurityEvent.normalized_username == normalized_username,
            AuthSecurityEvent.ip_address == ip_address,
            AuthSecurityEvent.event_type == event_type,
            AuthSecurityEvent.created_at > since,
        )
    )


def _address_is_known(normalized_username, ip_address, now):
    if not ip_address:
        return False
    return _address_events(
        normalized_username, ip_address, LOGIN_SUCCESS_EVENT,
        now - KNOWN_ADDRESS_WINDOW,
    ).first() is not None


def _address_lock(normalized_username, ip_address, now):
    """``(locked_until, failures)`` del par usuario-dirección.

    Se deriva del registro de seguridad que el login ya escribe, sin otra
    tabla: cuenta los fallos posteriores al último acceso válido desde esa
    dirección. Al llegar a ``LOCK_THRESHOLD`` la dirección queda bloqueada
    ``LOCK_DURATION``; al vencer, el contador vuelve a cero, igual que antes.
    Los intentos durante el bloqueo se registran como ``LOGIN_LOCKED`` y no
    cuentan como fallos. La fila de estado del usuario ya está bloqueada con
    ``FOR UPDATE``, así que dos peticiones concurrentes no cuentan a la vez.
    """
    since = now - ADDRESS_FAILURE_LOOKBACK
    last_success = (
        db.session.query(func.max(AuthSecurityEvent.created_at))
        .filter(
            AuthSecurityEvent.normalized_username == normalized_username,
            AuthSecurityEvent.ip_address == ip_address,
            # Cambiar la contraseña con el código del correo también vuelve a
            # empezar la cuenta de fallos de esa dirección.
            AuthSecurityEvent.event_type.in_((LOGIN_SUCCESS_EVENT, 'PASSWORD_RESET_CODE_USED')),
            AuthSecurityEvent.created_at > since,
        )
        .scalar()
    )
    if last_success is not None:
        since = max(since, _aware_utc(last_success))
    failures = 0
    locked_until = None
    for (moment,) in _address_events(
            normalized_username, ip_address, 'LOGIN_FAILED', since,
    ).order_by(AuthSecurityEvent.created_at.asc()):
        moment = _aware_utc(moment)
        if locked_until is not None:
            if moment < locked_until:
                continue
            failures, locked_until = 0, None
        failures += 1
        if failures >= LOCK_THRESHOLD:
            locked_until = moment + LOCK_DURATION
    if locked_until is not None and locked_until <= now:
        return None, 0
    return locked_until, failures


def _locked(normalized_username, user_id, locked_until, now):
    _record_event('LOGIN_LOCKED', normalized_username, user_id, now)
    db.session.commit()
    return 'locked', None, {'retry_after_seconds': _retry_after_seconds(locked_until, now)}


def authenticate(username, password):
    """Return ``(result, user, info)`` for the authentication decision.

    Failed/locked decisions commit their counters immediately. Success is
    staged: the HTTP caller commits it together with the revocable binding,
    so failure to establish a session cannot leave a successful-login event.

    ``info`` lleva lo que el formulario puede mostrar sin revelar nada de la
    cuenta: ``remaining_attempts`` tras un fallo y ``retry_after_seconds``
    durante un bloqueo. El contador es por nombre de usuario enviado y
    dirección, exista o no la cuenta, así que un usuario inexistente recibe
    exactamente lo mismo.

    Hay dos bloqueos. El de la dirección (``LOCK_THRESHOLD`` fallos desde una
    IP) es el habitual. El de la cuenta (``ACCOUNT_LOCK_THRESHOLD`` fallos
    desde cualquier IP) frena la adivinación repartida, pero no alcanza a las
    direcciones desde las que el usuario ya entró.
    """
    normalized_username = normalize_username(username)
    now = utc_now()
    ip_address, _user_agent = _request_metadata()
    state = _get_or_create_state(normalized_username)
    _clear_expired_lock(state, now)

    address_locked_until, address_failures = _address_lock(
        normalized_username, ip_address, now,
    )
    if address_locked_until is not None:
        return _locked(normalized_username, state.user_id, address_locked_until, now)
    known_address = _address_is_known(normalized_username, ip_address, now)
    account_locked_until = _aware_utc(state.locked_until)
    if account_locked_until is not None and account_locked_until > now and not known_address:
        return _locked(normalized_username, state.user_id, account_locked_until, now)

    user = Usuario.get_by_username(normalized_username)
    if user is not None:
        state.user_id = user.id
    candidate_hash = (
        user.password_hash if user is not None and user.activo
        else _DUMMY_PASSWORD_HASH
    )
    password_valid = check_password_hash(candidate_hash, password)

    if user is None or not user.activo or not password_valid:
        if state.failed_attempts == 0:
            state.first_failed_at = now
        state.failed_attempts += 1
        state.last_failed_at = now
        if state.failed_attempts >= ACCOUNT_LOCK_THRESHOLD and state.locked_until is None:
            state.locked_until = now + LOCK_DURATION
        _record_event('LOGIN_FAILED', normalized_username, state.user_id, now)
        address_failures += 1
        if address_failures >= LOCK_THRESHOLD:
            return _locked(normalized_username, state.user_id, now + LOCK_DURATION, now)
        account_locked_until = _aware_utc(state.locked_until)
        if account_locked_until is not None and not known_address:
            return _locked(normalized_username, state.user_id, account_locked_until, now)
        db.session.commit()
        return 'invalid', None, {
            'remaining_attempts': max(0, LOCK_THRESHOLD - address_failures),
        }

    state.user_id = user.id
    state.failed_attempts = 0
    state.first_failed_at = None
    state.last_failed_at = None
    state.locked_until = None
    from services.auth_sessions import credential_fingerprint
    from services import mfa_service
    verified_fingerprint = credential_fingerprint(user)
    # Sin autoflush: los contadores siguen en la transacción del llamador
    # hasta su commit, como antes de existir el segundo factor.
    with db.session.no_autoflush:
        mfa_enabled = mfa_service.is_enabled(user.id)
    if mfa_enabled:
        # La contraseña sola no abre la sesión ni vuelve "conocida" la
        # dirección: eso espera al código del segundo factor.
        _record_event(MFA_PENDING_EVENT, normalized_username, user.id, now)
        db.session.commit()
        return 'mfa_required', user, {'credential_fingerprint': verified_fingerprint}
    _record_event(LOGIN_SUCCESS_EVENT, normalized_username, user.id, now)
    return 'success', user, {'credential_fingerprint': verified_fingerprint}


def record_mfa_login_success(user):
    """Ingreso completo tras el segundo factor; el llamador hace el commit."""
    _record_event(LOGIN_SUCCESS_EVENT, normalize_username(user.username), user.id)


def record_mfa_failure(user):
    _record_event(MFA_FAILED_EVENT, normalize_username(user.username), user.id)


def last_successful_logins(user_ids=None):
    """Último inicio de sesión de cada usuario, en UTC.

    Se deriva del registro de seguridad que el propio login ya escribe
    (`auth_security_events`), en vez de denormalizar una columna nueva en
    `usuarios`: no hay dos estados que puedan divergir, no hace falta migrar y
    las cuentas que ya iniciaron sesión muestran su fecha real desde el primer
    día en lugar de «Nunca».

    Devuelve `{user_id: datetime}`; quien nunca haya entrado sencillamente no
    aparece en el diccionario. Nunca se inventa una fecha.
    """
    query = db.session.query(
        AuthSecurityEvent.user_id,
        func.max(AuthSecurityEvent.created_at),
    ).filter(
        AuthSecurityEvent.event_type == LOGIN_SUCCESS_EVENT,
        AuthSecurityEvent.user_id.isnot(None),
    )
    if user_ids is not None:
        user_ids = list(user_ids)
        if not user_ids:
            return {}
        query = query.filter(AuthSecurityEvent.user_id.in_(user_ids))
    return {
        user_id: _aware_utc(moment)
        for user_id, moment in query.group_by(AuthSecurityEvent.user_id).all()
        if moment is not None
    }


def last_successful_login(user_id):
    """Último inicio de sesión de un usuario, o `None` si nunca entró."""
    return last_successful_logins([user_id]).get(user_id)


def password_change_required(user_id):
    return AuthLoginState.query.filter_by(
        user_id=user_id,
        must_change_password=True,
    ).first() is not None


def request_password_reset(username):
    normalized_username = normalize_username(username)
    now = utc_now()
    user = Usuario.get_by_username(normalized_username)

    if user is not None:
        AuthPasswordResetRequest.query.filter_by(
            user_id=user.id,
            status='PENDING',
        ).update({
            AuthPasswordResetRequest.status: 'SUPERSEDED',
            AuthPasswordResetRequest.completed_at: now,
        }, synchronize_session=False)
        db.session.add(AuthPasswordResetRequest(
            user_id=user.id,
            normalized_username=normalized_username,
            status='PENDING',
            requested_at=now,
        ))

    _record_event(
        'PASSWORD_RESET_REQUESTED',
        normalized_username,
        user.id if user is not None else None,
        now,
    )
    db.session.commit()


def pending_password_reset_requests():
    requests = (
        AuthPasswordResetRequest.query
        .filter_by(status='PENDING')
        .order_by(AuthPasswordResetRequest.requested_at.asc())
        .all()
    )
    return [{
        'id': item.id,
        'user_id': item.user_id,
        'username': item.normalized_username,
        'requested_at': _aware_utc(item.requested_at).isoformat(),
    } for item in requests]


def validate_password(password, confirmation):
    if not isinstance(password, str) or not isinstance(confirmation, str):
        return 'Las contraseñas deben ser texto.'
    if password != confirmation:
        return 'Las contraseñas no coinciden.'
    if len(password) < MIN_PASSWORD_LENGTH:
        return f'La contraseña debe tener al menos {MIN_PASSWORD_LENGTH} caracteres.'
    if len(password) > MAX_PASSWORD_LENGTH:
        return f'La contraseña admite como máximo {MAX_PASSWORD_LENGTH} caracteres.'
    return None


def complete_admin_password_reset(request_id, password, confirmation, admin_user_id):
    validation_error = validate_password(password, confirmation)
    if validation_error:
        return 'validation', validation_error

    reset_request = (
        AuthPasswordResetRequest.query
        .filter_by(id=request_id)
        .populate_existing()
        .with_for_update()
        .one_or_none()
    )
    if reset_request is None or reset_request.status != 'PENDING':
        return 'not_found', 'La solicitud ya no está pendiente.'

    user = db.session.get(Usuario, reset_request.user_id, with_for_update=True, populate_existing=True)
    if user is None:
        return 'not_found', 'La cuenta asociada ya no está disponible.'

    now = utc_now()
    user.password_hash = generate_password_hash(password)
    state = _get_or_create_state(reset_request.normalized_username, user.id)
    state.failed_attempts = 0
    state.first_failed_at = None
    state.last_failed_at = None
    state.locked_until = None
    state.must_change_password = True
    reset_request.status = 'COMPLETED'
    reset_request.completed_at = now
    reset_request.completed_by_user_id = admin_user_id
    _record_event('PASSWORD_RESET_ADMIN', reset_request.normalized_username, user.id, now)
    from services import audit_trail
    audit_trail.record(
        'USUARIO_CONTRASENA_RESTABLECIDA', entidad_tipo='usuario', entidad_id=user.id,
        actor=db.session.get(Usuario, admin_user_id),
        metadata={'via': 'solicitud_de_restablecimiento', 'solicitud_id': reset_request.id},
    )
    db.session.commit()
    return 'success', None


def complete_required_password_change(user, password, confirmation):
    validation_error = validate_password(password, confirmation)
    if validation_error:
        return 'validation', validation_error

    user = db.session.get(Usuario, user.id, with_for_update=True, populate_existing=True)

    states = (
        AuthLoginState.query
        .filter_by(user_id=user.id, must_change_password=True)
        .order_by(AuthLoginState.id)
        .with_for_update()
        .all()
    )
    if not states:
        return 'not_required', 'No hay un cambio de contraseña pendiente.'

    now = utc_now()
    user.password_hash = generate_password_hash(password)
    from services.auth_sessions import credential_fingerprint
    verified_fingerprint = credential_fingerprint(user)
    # Renaming an account leaves historical username state rows. A completed
    # credential change applies to the account, not only its first old alias.
    for state in states:
        state.must_change_password = False
    _record_event('PASSWORD_RESET_COMPLETED', normalize_username(user.username), user.id, now)
    db.session.commit()
    return 'success', verified_fingerprint
