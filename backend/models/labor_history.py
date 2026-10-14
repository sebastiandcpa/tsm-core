"""Imported source workbooks and an explicitly separate historical ledger."""
from db_config import db
from models.produccion import utc_now


class LaborHistoryFile(db.Model):
    __tablename__ = 'archivos_historico_tareo'
    id = db.Column(db.Integer, primary_key=True)
    sha256 = db.Column(db.String(64), nullable=False, unique=True)
    nombre = db.Column(db.String(200), nullable=False)
    original = db.deferred(db.Column(db.LargeBinary, nullable=False))
    tamano = db.Column(db.Integer, nullable=False)
    hojas = db.Column(db.JSON, nullable=False)
    creado_por_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'))
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)


class LaborHistoryBatch(db.Model):
    __tablename__ = 'lotes_historico_tareo'
    __table_args__ = (
        db.UniqueConstraint('archivo_id', 'hoja', name='uq_lote_historico_archivo_hoja'),
        db.CheckConstraint("estado IN ('BORRADOR','IMPORTADO','REVERTIDO')", name='ck_lote_historico_estado'),
        db.CheckConstraint('version > 0', name='ck_lote_historico_version'),
    )
    id = db.Column(db.Integer, primary_key=True)
    archivo_id = db.Column(db.Integer, db.ForeignKey('archivos_historico_tareo.id', ondelete='RESTRICT'), nullable=False)
    hoja = db.Column(db.String(100), nullable=False)
    configuracion = db.Column(db.JSON, nullable=False)
    resumen = db.Column(db.JSON, nullable=False)
    huella_revision = db.Column(db.String(64), nullable=False)
    estado = db.Column(db.String(16), nullable=False, default='BORRADOR')
    version = db.Column(db.Integer, nullable=False, default=1)
    auditoria = db.Column(db.JSON, nullable=False, default=list)
    creado_por_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'))
    confirmado_por_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'))
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_confirmacion = db.Column(db.DateTime)
    __mapper_args__ = {'version_id_col': version}


class LaborHistoryRow(db.Model):
    __tablename__ = 'filas_historico_tareo'
    __table_args__ = (
        db.UniqueConstraint('lote_id', 'fila_origen', name='uq_fila_historico_origen'),
        db.CheckConstraint("estado IN ('LISTA','PENDIENTE','IMPORTADA')", name='ck_fila_historico_estado'),
        db.Index('ix_historico_tareo_firma', 'firma'),
        db.Index('ix_historico_tareo_ot_fecha', 'ot_id', 'fecha_trabajo'),
    )
    id = db.Column(db.Integer, primary_key=True)
    lote_id = db.Column(db.Integer, db.ForeignKey('lotes_historico_tareo.id', ondelete='RESTRICT'), nullable=False)
    fila_origen = db.Column(db.Integer, nullable=False)
    original = db.Column(db.JSON, nullable=False)
    datos_origen = db.Column(db.JSON, nullable=False)
    estado = db.Column(db.String(16), nullable=False)
    pendientes = db.Column(db.JSON, nullable=False)
    advertencias = db.Column(db.JSON, nullable=False)
    firma = db.Column(db.String(64), nullable=False)
    fecha_trabajo = db.Column(db.Date)
    personal_id = db.Column(db.Integer, db.ForeignKey('personal_produccion.id', ondelete='RESTRICT'))
    ot_id = db.Column(db.Integer, db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'))
    centro_costo = db.Column(db.String(20))
    proceso_id = db.Column(db.Integer, db.ForeignKey('procesos_produccion.id', ondelete='RESTRICT'))
    tipo_hora = db.Column(db.String(12))
    horas = db.Column(db.Numeric(12, 3))
    importe = db.Column(db.Numeric(16, 2))
    moneda = db.Column(db.String(3))
