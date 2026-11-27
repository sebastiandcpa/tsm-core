"""One customer link per work order and the access granted through it."""
from db_config import db
from models.produccion import utc_now


class OrderProgressLink(db.Model):
    __tablename__ = 'order_progress_links'
    ot_id = db.Column(db.Integer, db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'), primary_key=True)
    nonce = db.Column(db.String(43), nullable=False)
    names = db.Column(db.JSON, nullable=False)
    created_by = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utc_now)
    revoked_at = db.Column(db.DateTime, nullable=True)


class OrderProgressSession(db.Model):
    __tablename__ = 'order_progress_sessions'
    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(db.Integer, db.ForeignKey('order_progress_links.ot_id', ondelete='RESTRICT'), nullable=False)
    token_digest = db.Column(db.String(64), unique=True, nullable=False)
    link_nonce = db.Column(db.String(43), nullable=False)
    name_key = db.Column(db.String(200), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    ip = db.Column(db.String(45), nullable=True)
    user_agent = db.Column(db.String(400), nullable=False)
    started_at = db.Column(db.DateTime, nullable=False)
    expires_at = db.Column(db.DateTime, nullable=False)
    ended_at = db.Column(db.DateTime, nullable=True)
    __table_args__ = (db.Index('ix_order_progress_sessions_order_start', 'ot_id', 'started_at'),)
