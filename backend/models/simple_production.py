"""Deliverable-based production, separate from detailed component/process facts."""
from db_config import db
from models.catalogo_ot import utc_now


class SimpleProduction(db.Model):
    __tablename__ = 'ot_produccion_simple'
    ot_id = db.Column(db.Integer, db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'), primary_key=True)
    responsible_id = db.Column(db.Integer, db.ForeignKey('personal_produccion.id', ondelete='RESTRICT'))
    started_on = db.Column(db.Date)
    finished_on = db.Column(db.Date)
    __table_args__ = (db.CheckConstraint('finished_on IS NULL OR (started_on IS NOT NULL AND finished_on >= started_on)', name='ck_simple_period'),)


class SimpleDeliverable(db.Model):
    __tablename__ = 'ot_entregables'
    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(db.Integer, db.ForeignKey('ot_produccion_simple.ot_id', ondelete='RESTRICT'), nullable=False, index=True)
    description = db.Column(db.String(500), nullable=False)
    unit = db.Column(db.String(30), nullable=False)
    planned = db.Column(db.Numeric(14, 3), nullable=False)
    completed = db.Column(db.Numeric(14, 3), nullable=False, default=0, server_default='0')
    retired = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    __table_args__ = (
        db.CheckConstraint('planned > 0 AND completed >= 0 AND completed <= planned', name='ck_simple_quantities'),
        db.CheckConstraint('NOT retired OR completed = 0', name='ck_simple_retired'),
    )


class SimpleProductionEvent(db.Model):
    __tablename__ = 'ot_produccion_simple_eventos'
    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(db.Integer, db.ForeignKey('ot_produccion_simple.ot_id', ondelete='RESTRICT'), nullable=False)
    command = db.Column(db.String(30), nullable=False)
    retry_key = db.Column(db.String(120), nullable=False)
    fingerprint = db.Column(db.String(64), nullable=False)
    actor_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=False)
    actor_name = db.Column(db.String(160), nullable=False)
    registered_at = db.Column(db.DateTime, nullable=False, default=utc_now)
    payload = db.Column(db.JSON, nullable=False)
    __table_args__ = (db.UniqueConstraint('ot_id', 'retry_key', name='uq_simple_retry'), db.Index('ix_simple_events_ot', 'ot_id', 'id'))
