"""Administrative OT cover, independent of the frozen catalog and photo gallery."""

from datetime import datetime, timezone

from sqlalchemy.orm import deferred

from db_config import db


class OTHeaderPhoto(db.Model):
    __tablename__ = 'ot_foto_cabecera'
    __table_args__ = (
        db.CheckConstraint("kind IN ('photo', 'illustration', 'none')", name='ck_ot_cover_kind'),
        db.CheckConstraint('x >= 0 AND x <= 100 AND y >= 0 AND y <= 100', name='ck_ot_cover_position'),
        db.CheckConstraint('zoom >= 100 AND zoom <= 160', name='ck_ot_cover_zoom'),
        db.CheckConstraint('version >= 1', name='ck_ot_cover_version'),
    )
    ot_id = db.Column(db.Integer, db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'), primary_key=True)
    kind = db.Column(db.String(20), nullable=False)
    name = db.Column(db.String(240), nullable=False, default='')
    mime_type = db.Column(db.String(30))
    size = db.Column(db.Integer)
    content = deferred(db.Column(db.LargeBinary))
    # Deferred so the 0085 read path remains usable before 0086 is applied.
    drive_file_id = deferred(db.Column(db.String(200)))
    x = db.Column(db.Integer, nullable=False, default=50)
    y = db.Column(db.Integer, nullable=False, default=50)
    zoom = db.Column(db.Integer, nullable=False, default=100)
    version = db.Column(db.Integer, nullable=False, default=1)
    updated_by_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'))
    updated_by = db.Column(db.String(160))
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
