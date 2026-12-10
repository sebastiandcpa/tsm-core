from db_config import db


class AuthSession(db.Model):
    """One revocable cookie binding; only a digest of the nonce is stored."""

    __tablename__ = 'auth_sessions'

    token_hash = db.Column(db.String(64), primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='CASCADE'),
                        nullable=False, index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False)
    revoked_at = db.Column(db.DateTime(timezone=True), nullable=True)


class AuthLoginState(db.Model):
    """Persistent authentication state kept outside the frozen user table."""

    __tablename__ = 'auth_login_state'

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
        index=True,
    )
    normalized_username = db.Column(db.String(50), nullable=False, unique=True)
    failed_attempts = db.Column(db.Integer, nullable=False, default=0, server_default='0')
    first_failed_at = db.Column(db.DateTime(timezone=True), nullable=True)
    last_failed_at = db.Column(db.DateTime(timezone=True), nullable=True)
    locked_until = db.Column(db.DateTime(timezone=True), nullable=True)
    must_change_password = db.Column(
        db.Boolean,
        nullable=False,
        default=False,
        server_default='false',
    )


class AuthPasswordResetRequest(db.Model):
    """Internal password recovery request; no email delivery is implied."""

    __tablename__ = 'auth_password_reset_requests'

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
        index=True,
    )
    normalized_username = db.Column(db.String(50), nullable=False, index=True)
    status = db.Column(
        db.String(20),
        nullable=False,
        default='PENDING',
        server_default='PENDING',
        index=True,
    )
    requested_at = db.Column(db.DateTime(timezone=True), nullable=False, index=True)
    completed_at = db.Column(db.DateTime(timezone=True), nullable=True)
    completed_by_user_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )


class AuthSecurityEvent(db.Model):
    """Append-only security telemetry without credentials or reset tokens."""

    __tablename__ = 'auth_security_events'

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
        index=True,
    )
    normalized_username = db.Column(db.String(50), nullable=False, index=True)
    ip_address = db.Column(db.String(45), nullable=True)
    user_agent_summary = db.Column(db.String(255), nullable=True)
    event_type = db.Column(db.String(50), nullable=False, index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, index=True)


class AuthUserPresence(db.Model):
    """Última señal de vida de la aplicación abierta por cada usuario.

    Una sola fila por usuario que se sobrescribe; no es un historial. La
    escribe el pulso liviano del SPA (``POST /api/v1/auth/presence``) y sólo
    sirve para que Administración distinga quién está usando el sistema de
    quién dejó la pestaña abierta.
    """

    __tablename__ = 'auth_user_presence'

    user_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='CASCADE'),
        primary_key=True,
    )
    last_seen_at = db.Column(db.DateTime(timezone=True), nullable=False)
    last_interaction_at = db.Column(db.DateTime(timezone=True), nullable=True)
    tab_visible = db.Column(
        db.Boolean,
        nullable=False,
        default=True,
        server_default='true',
    )
    signed_out_at = db.Column(db.DateTime(timezone=True), nullable=True)


class AuthMfaFactor(db.Model):
    """Segundo factor TOTP (RFC 6238) de una cuenta (TSM-SEC-004).

    Un factor por usuario. Mientras ``confirmed_at`` es nulo el factor está en
    alta y no se exige al entrar. ``last_used_step`` impide reutilizar el mismo
    código; ``failed_attempts``/``locked_until`` frenan la adivinación del
    código en el servidor (la cookie de sesión podría reenviarse).
    """

    __tablename__ = 'auth_mfa_factors'

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='CASCADE'),
        nullable=False,
        unique=True,
    )
    secret = db.Column(db.String(64), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False)
    confirmed_at = db.Column(db.DateTime(timezone=True), nullable=True)
    last_used_step = db.Column(db.BigInteger, nullable=True)
    failed_attempts = db.Column(db.Integer, nullable=False, default=0, server_default='0')
    locked_until = db.Column(db.DateTime(timezone=True), nullable=True)


class AuthUserEmail(db.Model):
    """Correo de la cuenta, sólo para recuperar la contraseña.

    Vive fuera de ``usuarios`` (tabla congelada), igual que el resto del
    estado de autenticación. Un correo pertenece a una sola cuenta.
    """

    __tablename__ = 'auth_user_emails'

    user_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='CASCADE'),
        primary_key=True,
    )
    email = db.Column(db.String(120), nullable=False, unique=True)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False)


class AuthPasswordResetCode(db.Model):
    """Código de un solo uso enviado al correo; sólo se guarda su hash."""

    __tablename__ = 'auth_password_reset_codes'

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='CASCADE'),
        nullable=False,
        index=True,
    )
    code_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False)
    attempts = db.Column(db.Integer, nullable=False, default=0, server_default='0')
    used_at = db.Column(db.DateTime(timezone=True), nullable=True)
