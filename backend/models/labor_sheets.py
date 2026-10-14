"""Source sheets and revisions, deliberately outside official labor accounting."""
from db_config import db
from models.produccion import utc_now


class LaborSheet(db.Model):
    __tablename__ = 'hojas_tareo'
    __table_args__ = (
        db.UniqueConstraint('fecha_trabajo', 'sha256', name='uq_hoja_tareo_fecha_archivo'),
        db.CheckConstraint('version > 0', name='ck_hoja_tareo_version'),
        db.CheckConstraint("estado IN ('RECIBIDA', 'BORRADOR', 'CON_OBSERVACIONES')", name='ck_hoja_tareo_estado'),
        db.Index('ix_hojas_tareo_fecha', 'fecha_trabajo', 'id'),
    )

    id = db.Column(db.Integer, primary_key=True)
    fecha_trabajo = db.Column(db.Date, nullable=False)
    sha256 = db.Column(db.String(64), nullable=False)
    nombre = db.Column(db.String(200), nullable=False)
    mime_type = db.Column(db.String(40), nullable=False)
    # Deferred: listing drafts never reads the photographs into memory.
    original = db.deferred(db.Column(db.LargeBinary, nullable=False))
    tamano = db.Column(db.Integer, nullable=False)
    origen = db.Column(db.String(20), nullable=False, default='MES')
    remitente_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'))
    estado = db.Column(db.String(24), nullable=False, default='RECIBIDA')
    borrador = db.Column(db.JSON, nullable=False, default=dict)
    version = db.Column(db.Integer, nullable=False, default=1)
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(db.DateTime, nullable=False, default=utc_now, onupdate=utc_now)
    __mapper_args__ = {'version_id_col': version}


class LaborSheetRevision(db.Model):
    __tablename__ = 'revisiones_hoja_tareo'
    __table_args__ = (db.UniqueConstraint('hoja_id', 'version', name='uq_revision_hoja_tareo'),)

    id = db.Column(db.Integer, primary_key=True)
    hoja_id = db.Column(db.Integer, db.ForeignKey('hojas_tareo.id', ondelete='RESTRICT'), nullable=False)
    version = db.Column(db.Integer, nullable=False)
    actor_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'))
    motivo = db.Column(db.String(1000), nullable=False)
    antes = db.Column(db.JSON)
    despues = db.Column(db.JSON, nullable=False)
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
