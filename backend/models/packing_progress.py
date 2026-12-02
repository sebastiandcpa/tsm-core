"""Exclusive piece distribution, independent of cumulative process operations."""
from db_config import db
from models.produccion import utc_now


class PackingProgress(db.Model):
    __tablename__ = 'packing_progress'
    pl_id = db.Column(db.Integer, db.ForeignKey('packing_lists.id', ondelete='RESTRICT'), primary_key=True)
    version = db.Column(db.Integer, nullable=False, default=1)
    packing_version = db.Column(db.Integer, nullable=False)
    rows = db.Column(db.JSON, nullable=False)
    client = db.Column(db.String(250), nullable=False, default='')
    __table_args__ = (db.CheckConstraint('version > 0', name='ck_packing_progress_version'),)


class PackingProgressEvent(db.Model):
    __tablename__ = 'packing_progress_events'
    id = db.Column(db.Integer, primary_key=True)
    pl_id = db.Column(db.Integer, db.ForeignKey('packing_lists.id', ondelete='RESTRICT'), nullable=False)
    version = db.Column(db.Integer, nullable=False)
    retry_key = db.Column(db.String(100), nullable=False)
    fingerprint = db.Column(db.String(64), nullable=False)
    kind = db.Column(db.String(30), nullable=False)
    effective_date = db.Column(db.Date, nullable=False)
    registered_at = db.Column(db.DateTime, nullable=False, default=utc_now)
    actor_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=True)
    share_link_id = db.Column(db.Integer, db.ForeignKey('packing_progress_links.id', ondelete='RESTRICT'), nullable=True)
    actor_name = db.Column(db.String(160), nullable=False)
    observation = db.Column(db.Text, nullable=False)
    before = db.Column(db.JSON, nullable=True)
    after = db.Column(db.JSON, nullable=False)
    __table_args__ = (
        db.CheckConstraint('(actor_id IS NULL) <> (share_link_id IS NULL)', name='ck_packing_progress_actor'),
        db.UniqueConstraint('pl_id', 'retry_key', name='uq_packing_progress_retry'),
        db.UniqueConstraint('pl_id', 'version', name='uq_packing_progress_event_version'),
        db.Index('ix_packing_progress_history', 'pl_id', 'effective_date', 'version'),
    )


class PackingSourceFile(db.Model):
    __tablename__ = 'packing_source_files'
    id = db.Column(db.Integer, primary_key=True)
    pl_id = db.Column(db.Integer, db.ForeignKey('packing_lists.id', ondelete='RESTRICT'), nullable=False, index=True)
    packing_version = db.Column(db.Integer, nullable=False)
    filename = db.Column(db.String(255), nullable=False)
    sha256 = db.Column(db.String(64), nullable=False)
    content = db.Column(db.LargeBinary, nullable=False)
    imported_rows = db.Column(db.JSON, nullable=False)
    corrections = db.Column(db.JSON, nullable=False)
    scope = db.Column(db.JSON(none_as_null=True), nullable=True)
    actor_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=False)
    registered_at = db.Column(db.DateTime, nullable=False, default=utc_now)


class PackingProgressLink(db.Model):
    __tablename__ = 'packing_progress_links'
    id = db.Column(db.Integer, primary_key=True)
    pl_id = db.Column(db.Integer, db.ForeignKey('packing_progress.pl_id', ondelete='RESTRICT'), nullable=False, index=True)
    token_digest = db.Column(db.String(64), nullable=False, unique=True)
    mode = db.Column(db.String(10), nullable=False)
    label = db.Column(db.String(100), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utc_now)
    created_by = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=False)
    revoked_at = db.Column(db.DateTime, nullable=True)
    __table_args__ = (db.CheckConstraint("mode IN ('plant', 'view')", name='ck_packing_progress_link_mode'),)


class PackingProgressPhotoReport(db.Model):
    __tablename__ = 'packing_progress_photo_reports'
    pl_id = db.Column(db.Integer, db.ForeignKey('packing_progress.pl_id', ondelete='RESTRICT'), primary_key=True)
    report_date = db.Column(db.Date, primary_key=True)
    url = db.Column(db.String(2048), nullable=False)


class ProductionDay(db.Model):
    __tablename__ = 'production_days'
    ot_id = db.Column(db.Integer, db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'), primary_key=True)
    work_date = db.Column(db.Date, primary_key=True)
    version = db.Column(db.Integer, nullable=False)
    drafts = db.Column(db.JSON, nullable=False)
    updated_at = db.Column(db.DateTime, nullable=False)
    closed_at = db.Column(db.DateTime)
    closed_by = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='RESTRICT'))


class ProgressParticipation(db.Model):
    """Quién trabajó en un código del packing list un día y en cuántas piezas.

    Varias personas pueden participar en el mismo código. No es tareo (no
    registra horas) ni mueve el avance: sólo deja constancia de la
    participación declarada. Corregir anula el registro anterior y crea otro,
    de modo que el historial se conserva.
    """
    __tablename__ = 'participaciones_avance'
    id = db.Column(db.Integer, primary_key=True)
    pl_id = db.Column(db.Integer, db.ForeignKey('packing_lists.id', ondelete='RESTRICT'), nullable=False)
    componente_id = db.Column(db.Integer, db.ForeignKey('componentes_ot.id', ondelete='RESTRICT'), nullable=False)
    personal_id = db.Column(db.Integer, db.ForeignKey('personal_produccion.id', ondelete='RESTRICT'), nullable=False)
    work_date = db.Column(db.Date, nullable=False)
    quantity = db.Column(db.Integer, nullable=False)
    registered_at = db.Column(db.DateTime, nullable=False, default=utc_now)
    registered_by = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=False)
    voided_at = db.Column(db.DateTime, nullable=True)
    voided_by = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=True)
    __table_args__ = (
        db.CheckConstraint('quantity > 0', name='ck_participaciones_avance_quantity'),
        db.Index('ix_participaciones_avance_pl_fecha', 'pl_id', 'work_date'),
        db.Index('uq_participaciones_avance_vigente', 'componente_id', 'personal_id', 'work_date', unique=True,
                 postgresql_where=db.text('voided_at IS NULL'), sqlite_where=db.text('voided_at IS NULL')),
    )
