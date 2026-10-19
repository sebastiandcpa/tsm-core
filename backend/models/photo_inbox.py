"""Unassigned evidence with stable worker identities and audited resolution."""
from sqlalchemy import event
from db_config import db
from models.produccion import utc_now


class PhotoInbox(db.Model):
    __tablename__ = 'bandeja_fotografias'
    id = db.Column(db.Integer, primary_key=True)
    token = db.Column(db.String(36), nullable=False, unique=True)
    sha256 = db.Column(db.String(64), nullable=False, unique=True)
    nombre = db.Column(db.String(255), nullable=False)
    mime_type = db.Column(db.String(40), nullable=False)
    captura = db.Column(db.DateTime)
    origen_captura = db.Column(db.String(24), nullable=False)
    dia_carpeta = db.Column(db.Date)
    carpeta_origen_id = db.Column(db.String(150))
    envio_autorizado = db.Column(db.Boolean, nullable=False, default=True, server_default='true')
    drive_file_id = db.Column(db.String(150), unique=True)
    drive_parent_id = db.Column(db.String(150))
    almacenada = db.Column(db.Boolean, nullable=False, default=False, server_default='false')
    revisar_pendiente = db.Column(db.Boolean, nullable=False, default=True, server_default='true')
    estado = db.Column(db.String(24), nullable=False, default='PENDIENTE')
    motivo = db.Column(db.Text)
    version = db.Column(db.Integer, nullable=False, default=1, server_default='1')
    ot_id = db.Column(db.Integer, db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'))
    proceso_id = db.Column(db.Integer, db.ForeignKey('procesos_produccion.id', ondelete='RESTRICT'))
    foto_publicada_id = db.Column(db.Integer, db.ForeignKey('fotos_seguimiento.id', ondelete='SET NULL'), unique=True)
    tramos = db.Column(db.JSON, nullable=False, default=list)
    subido_por_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'))
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(db.DateTime, nullable=False, default=utc_now, onupdate=utc_now)
    participantes = db.relationship('PhotoInboxPerson', lazy='selectin', cascade='all, delete-orphan', order_by='PhotoInboxPerson.personal_id')
    __table_args__ = (
        db.CheckConstraint('version > 0', name='ck_bandeja_foto_version'),
        db.Index('ix_bandeja_fotos_captura', 'captura'),
        db.Index('ix_bandeja_fotos_estado', 'estado'),
        db.Index('ix_bandeja_fotos_dia', 'dia_carpeta'),
    )

    def to_dict(self):
        from services.photo_dates import to_utc_iso
        from models.catalogo_ot import CatalogoOT
        from models.produccion import PersonalProduccion, ProcesoProduccion
        order = db.session.get(CatalogoOT, self.ot_id) if self.ot_id else None
        process = db.session.get(ProcesoProduccion, self.proceso_id) if self.proceso_id else None
        people = [db.session.get(PersonalProduccion, link.personal_id) for link in self.participantes]
        lot_ids = {row.get('packing_list_id') for row in (self.tramos or [])}
        lot_id = next(iter(lot_ids)) if len(lot_ids) == 1 and None not in lot_ids else None
        from models.produccion import PackingList
        lot = db.session.get(PackingList, lot_id) if lot_id else None
        from services.production_labor_scope import common_photo_structures
        source = drive_source(self)
        from models.photo_delivery import delivery_mode, movement_available
        material = material_destination(self)
        manual = manual_destination(self)
        from models.production_labor_intervals import ProductionLaborInterval
        intervals = []
        for evidence in self.tramos or []:
            interval = db.session.get(ProductionLaborInterval, evidence.get('tramo_id'))
            if interval and interval.activo and interval.version == evidence.get('version'):
                intervals.append({'personal_id': interval.personal_id, 'inicio': to_utc_iso(interval.inicio),
                                  'fin': to_utc_iso(interval.fin), 'horas': str(interval.horas)})
        return {
            'id': self.id, 'nombre': self.nombre, 'captura': to_utc_iso(self.captura),
            'origen_captura': self.origen_captura, 'almacenada': self.almacenada,
            'dia_carpeta': self.dia_carpeta.isoformat() if self.dia_carpeta else None,
            'envio_autorizado': self.envio_autorizado,
            'es_material': material is not None,
            'ot_material_id': material.ot_id if material else None,
            'supports_material': bool(source and self.dia_carpeta and material_schema_available()),
            'supports_manual_destination': manual_schema_available(),
            'destino_manual': manual is not None,
            'ot_manual_id': manual.ot_id if manual else None,
            'proceso_manual_id': manual.proceso_id if manual else None,
            'revisar_pendiente': self.revisar_pendiente,
            'estado': self.estado, 'motivo': self.motivo, 'version': self.version,
            'personal': [{'id': person.id, 'nombre': person.nombre} for person in people if person],
            'ot_id': self.ot_id, 'ot': order.ot if order else None,
            'proceso_id': self.proceso_id, 'proceso': process.nombre if process else None,
            'packing_list_id': lot.id if lot and lot.ot_id == self.ot_id else None,
            'packing_list_nombre': lot.nombre if lot and lot.ot_id == self.ot_id else None,
            'estructuras': common_photo_structures(self.tramos or []),
            'tramos': self.tramos, 'foto_publicada_id': self.foto_publicada_id,
            'miniatura_url': f'/api/v1/production/photo-inbox/{self.id}/thumbnail' if self.almacenada else None,
            'tipo_envio': delivery_mode(self, source),
            'supports_movement': movement_available(),
            'original_url': f'https://drive.google.com/file/d/{self.drive_file_id}/view' if self.drive_file_id else None,
            'carpeta_url': f'https://drive.google.com/drive/folders/{self.drive_parent_id or self.carpeta_origen_id}' if self.drive_parent_id or self.carpeta_origen_id else None,
            'tramos_detalle': intervals,
        }


class PhotoInboxPerson(db.Model):
    __tablename__ = 'personal_fotografia_bandeja'
    foto_id = db.Column(db.Integer, db.ForeignKey('bandeja_fotografias.id', ondelete='CASCADE'), primary_key=True)
    personal_id = db.Column(db.Integer, db.ForeignKey('personal_produccion.id', ondelete='RESTRICT'), primary_key=True)


class PhotoDriveSource(db.Model):
    __tablename__ = 'origen_drive_fotografia_bandeja'
    foto_id = db.Column(db.Integer, db.ForeignKey('bandeja_fotografias.id', ondelete='CASCADE'), primary_key=True)
    importada = db.Column(db.Boolean, nullable=False, default=False, server_default='false')
    md5 = db.Column(db.String(32))
    copia_drive_id = db.Column(db.String(150), nullable=False, unique=True)
    copia_parent_id = db.Column(db.String(150))


class PhotoMaterialDestination(db.Model):

    __tablename__ = 'destino_material_fotografia_bandeja'
    foto_id = db.Column(db.Integer, db.ForeignKey('bandeja_fotografias.id', ondelete='CASCADE'), primary_key=True)
    ot_id = db.Column(db.Integer, db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'), nullable=False)


class PhotoManualDestination(db.Model):
    __tablename__ = 'destino_manual_fotografia_bandeja'
    foto_id = db.Column(db.Integer, db.ForeignKey('bandeja_fotografias.id', ondelete='CASCADE'), primary_key=True)
    ot_id = db.Column(db.Integer, db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'), nullable=False)
    proceso_id = db.Column(db.Integer, db.ForeignKey('procesos_produccion.id', ondelete='RESTRICT'), nullable=False)


def manual_schema_available():
    from utils.schema_capabilities import get_schema_capabilities
    return getattr(get_schema_capabilities(), 'supports_photo_manual_destinations', False)


def manual_destination(photo):
    if not manual_schema_available():
        return None
    return db.session.get(PhotoManualDestination, photo.id, populate_existing=True)


def material_schema_available():
    from utils.schema_capabilities import get_schema_capabilities
    return getattr(get_schema_capabilities(), 'supports_photo_material_destinations', False)


def material_destination(photo):
    if not material_schema_available():
        return None
    return db.session.get(PhotoMaterialDestination, photo.id, populate_existing=True)


def drive_source(photo):
    from utils.schema_capabilities import get_schema_capabilities
    if not getattr(get_schema_capabilities(), 'supports_photo_drive_sources', False):
        return None
    return db.session.get(PhotoDriveSource, photo.id)


class PhotoInboxChange(db.Model):
    __tablename__ = 'cambios_fotografia_bandeja'
    id = db.Column(db.Integer, primary_key=True)
    foto_id = db.Column(db.Integer, db.ForeignKey('bandeja_fotografias.id', ondelete='RESTRICT'), nullable=False, index=True)
    actor_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'))
    evento = db.Column(db.String(40), nullable=False)
    antes = db.Column(db.JSON)
    despues = db.Column(db.JSON, nullable=False)
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)


@event.listens_for(PhotoInboxChange, 'before_update')
@event.listens_for(PhotoInboxChange, 'before_delete')
def immutable_photo_history(_mapper, _connection, _target):
    raise ValueError('El historial fotográfico no se modifica: registra una nueva corrección.')


class PhotoQueueRetry(db.Model):
    """Reintentos automáticos de una foto de la bandeja (20261002_0084).

    Tabla aparte para no cambiar el mapeo de ``bandeja_fotografias``: una base
    sin esta revisión sigue sirviendo la galería, sólo sin espera creciente.
    """
    __tablename__ = 'reintentos_fotografia_bandeja'
    foto_id = db.Column(db.Integer, db.ForeignKey('bandeja_fotografias.id', ondelete='CASCADE'), primary_key=True)
    intentos = db.Column(db.Integer, nullable=False, default=0, server_default='0')
    proximo_intento = db.Column(db.DateTime, nullable=False, default=utc_now)
    ultimo_error = db.Column(db.String(120))
    detenida = db.Column(db.Boolean, nullable=False, default=False, server_default='false')
    fecha_actualizacion = db.Column(db.DateTime, nullable=False, default=utc_now, onupdate=utc_now)
    __table_args__ = (
        db.CheckConstraint('intentos >= 0', name='ck_reintentos_foto_intentos'),
        db.Index('ix_reintentos_foto_proximo', 'detenida', 'proximo_intento'),
    )


class QueueConsumer(db.Model):
    __tablename__ = 'consumidores_cola'
    nombre = db.Column(db.String(60), primary_key=True)
    ultima_vuelta = db.Column(db.DateTime, nullable=False, default=utc_now)
    ultima_vuelta_ok = db.Column(db.DateTime)
    procesadas = db.Column(db.Integer, nullable=False, default=0, server_default='0')
    errores = db.Column(db.Integer, nullable=False, default=0, server_default='0')
    ultimo_error = db.Column(db.String(200))
    proceso = db.Column(db.String(120))
