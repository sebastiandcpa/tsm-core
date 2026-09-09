from db_config import db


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
