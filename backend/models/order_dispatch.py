"""Explicit OT dispatch day; never fabricates production quantities/dates."""
from db_config import db
from models.catalogo_ot import utc_now


class OrderDispatch(db.Model):
    __tablename__ = 'ot_despacho'
    ot_id = db.Column(db.Integer, db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'), primary_key=True)
    fecha_despacho = db.Column(db.Date, nullable=False)
    modo_registro = db.Column(db.String(32), nullable=False)
    registrado_por_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='RESTRICT'), nullable=False)
    registrado_por_nombre = db.Column(db.String(160), nullable=False)
    fecha_registro = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)
    __table_args__ = (
        db.CheckConstraint("modo_registro IN ('CON_PACKING_LIST','SIN_PACKING_LIST')", name='ck_ot_despacho_modo'),
        db.Index('ix_ot_despacho_fecha', 'fecha_despacho'),
    )

    def to_dict(self):
        return {'fecha_despacho': self.fecha_despacho.isoformat(), 'modo_registro': self.modo_registro,
                'registrado_por': self.registrado_por_nombre}
