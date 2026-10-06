"""Explicit delivery choice and independently uploaded daily backups."""
from db_config import db
from utils.schema_capabilities import get_schema_capabilities


class PhotoDelivery(db.Model):
    __tablename__ = 'envio_fotografia_bandeja'
    foto_id = db.Column(db.Integer, db.ForeignKey('bandeja_fotografias.id', ondelete='CASCADE'), primary_key=True)
    modo = db.Column(db.String(16), nullable=False)
    __table_args__ = (db.CheckConstraint("modo IN ('copia', 'movimiento')", name='ck_envio_foto_modo'),)


class PhotoDayBackup(db.Model):
    __tablename__ = 'respaldo_diario_fotografia'
    drive_file_id = db.Column(db.String(150), primary_key=True)
    foto_id = db.Column(db.Integer, db.ForeignKey('bandeja_fotografias.id', ondelete='RESTRICT'), nullable=False)
    carpeta_id = db.Column(db.String(150), nullable=False)
    md5 = db.Column(db.String(32), nullable=False)


def movement_available():
    return getattr(get_schema_capabilities(), 'supports_photo_movement', False)


def delivery_mode(photo, source):
    if movement_available():
        delivery = db.session.get(PhotoDelivery, photo.id)
        if delivery:
            return delivery.modo
        if photo.dia_carpeta and not photo.envio_autorizado and not photo.foto_publicada_id:
            return 'movimiento'
    return 'copia' if source else 'movimiento'
