"""Revocable Flask-Login cookies; credentials never leave the server.

The browser still receives Flask's signed, HttpOnly session cookie. A random
nonce binds it to one database row, so logout revokes that cookie across web
workers. Its credential fingerprint also invalidates cookies after a password
reset. Cookie lifetime and renewal remain owned by Flask's session interface.
"""
import hashlib
import hmac
import secrets
from datetime import datetime, timezone

from flask import current_app, session
from sqlalchemy import update

from db_config import db
from models.auth_security import AuthSession


def utc_now():
    return datetime.now(timezone.utc)

NONCE_KEY = '_auth_nonce'
CREDENTIAL_KEY = '_auth_credential'


def _digest(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def credential_fingerprint(user):
    # The stored password hash is never included in a cookie or a log.
    return _digest(user.password_hash)


def revoke_current():
    """Stage revocation in the caller's transaction, before clearing a cookie."""
    nonce = session.get(NONCE_KEY)
    if isinstance(nonce, str) and len(nonce) == 64:
        db.session.execute(update(AuthSession).where(
            AuthSession.token_hash == _digest(nonce), AuthSession.revoked_at.is_(None),
        ).values(revoked_at=utc_now()))


def start(user, *, verified_fingerprint):
    """Persist the new binding before issuing the authenticated cookie."""
    from models.usuario import Usuario
    user = db.session.get(Usuario, user.id, populate_existing=True)
    if user is None or not user.activo or not hmac.compare_digest(verified_fingerprint, credential_fingerprint(user)):
        raise ValueError('Credentials changed during authentication.')
    revoke_current()
    nonce = secrets.token_hex(32)
    db.session.add(AuthSession(token_hash=_digest(nonce), user_id=user.id, created_at=utc_now()))
    db.session.commit()
    session.clear()
    session[NONCE_KEY] = nonce
    session[CREDENTIAL_KEY] = verified_fingerprint


def refresh_credential(user, *, verified_fingerprint):
    """Keep only the password-changing browser authenticated after a commit."""
    if session.get(NONCE_KEY):
        # Never re-read a password after commit: an administrator may have
        # reset it in between, and that reset must invalidate this browser.
        session[CREDENTIAL_KEY] = verified_fingerprint


def valid(user):
    nonce, fingerprint = session.get(NONCE_KEY), session.get(CREDENTIAL_KEY)
    if nonce is None and fingerprint is None:
        # Local test fixtures may inject Flask-Login IDs. Production accepts
        # only bindings actually issued by login; old cookies require login.
        return bool(current_app.testing and not current_app.config['REQUIRE_BOUND_SESSIONS'])
    if not isinstance(nonce, str) or len(nonce) != 64 or not isinstance(fingerprint, str):
        return False
    if not hmac.compare_digest(fingerprint, credential_fingerprint(user)):
        return False
    row = db.session.get(AuthSession, _digest(nonce))
    return bool(row and row.user_id == user.id and row.revoked_at is None)
