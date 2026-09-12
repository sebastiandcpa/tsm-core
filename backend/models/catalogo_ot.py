from datetime import datetime, timezone

from sqlalchemy import event

from db_config import db
from utils.schema_capabilities import get_schema_capabilities
from services.production_metrics import (
    DEFAULT_ACTIVE_PROCESSES,
    DEFAULT_PROCESS_WEIGHTS,
    process_settings,
)


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)

class CatalogoOT(db.Model):
    __tablename__ = 'catalogo_ot'
    __table_args__ = (
        db.Index('ix_catalogo_ot_fecha_iniciado', 'fecha_iniciado'),
        db.Index('ix_catalogo_ot_estado', 'estado'),
        db.Index('ix_catalogo_ot_archivado', 'archivado'),
        db.CheckConstraint('version >= 1', name='ck_catalogo_ot_version_positive'),
    )
    # catalogo_ot is structurally frozen: exactly the 14 columns produced by
    # revisions 0001..0014.  The V5 operational lifecycle lives in
    # ``ot_ciclo_vida`` and fabrication dates in ``ot_produccion_meta``; the
    # scheduled period is validated by the application, not by a constraint
    # this table never received.

    item = db.Column(db.Integer, primary_key=True)
    ot = db.Column(db.String(50), unique=True, nullable=False)
    cliente = db.Column(db.String(100), nullable=False)
    fecha_iniciado = db.Column(db.Date, nullable=False)
    fecha_termino = db.Column(db.Date, nullable=True)
    descripcion = db.Column(db.Text)
    estado = db.Column(db.String(30), default='En Proceso')
    # V5 expand: el lifecycle canónico convive con ``estado`` hasta el corte.
    # Los registros V4 se dejan en NULL para no inventar una equivalencia.
    version = db.Column(db.Integer, nullable=False, default=1, server_default='1')
    process_weights = db.Column(
        db.JSON,
        nullable=False,
        default=lambda: dict(DEFAULT_PROCESS_WEIGHTS),
    )
    active_processes = db.Column(
        db.JSON,
        nullable=False,
        default=lambda: dict(DEFAULT_ACTIVE_PROCESSES),
    )
    archivado = db.Column(db.Boolean, nullable=False, default=False, server_default='false')
    fecha_archivado = db.Column(db.DateTime, nullable=True)
    archivado_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    fecha_actualizacion = db.Column(
        db.DateTime,
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
    )

    packing_lists = db.relationship('PackingList', backref='ot_rel', lazy=True, cascade='all, delete-orphan')
    bitacoras = db.relationship('BitacoraOT', backref='ot_rel', lazy=True, cascade='all, delete-orphan')
    fotos_seguimiento = db.relationship(
        'FotoSeguimiento',
        backref='ot_rel',
        lazy=True,
        cascade='all, delete-orphan',
    )
    def to_dict(self):
        weights, active_processes = process_settings(self)
        payload = {
            'item': self.item,
            'ot': self.ot,
            'cliente': self.cliente,
            'fecha_iniciado': self.fecha_iniciado.strftime('%d/%m/%Y') if self.fecha_iniciado else '-',
            'fecha_termino': self.fecha_termino.strftime('%d/%m/%Y') if self.fecha_termino else '-',
            'descripcion': self.descripcion,
            'estado': self.estado,
            'version': self.version,
            'process_weights': weights,
            'active_processes': active_processes,
            'archivado': self.archivado,
        }
        if get_schema_capabilities().supports_v5_foundations:
            v5_state = db.session.get(CatalogoOTV5, self.item)
            payload['estado_operacional'] = (
                v5_state.estado_operacional if v5_state else None
            )
        return payload

    def incrementar_version(self):
        self.version = max(int(self.version or 0), 0) + 1
        self.fecha_actualizacion = utc_now()


class CatalogoOTV5(db.Model):
    """V5 operational lifecycle, normalized out of the frozen ``catalogo_ot``.

    A missing row means "no V5 lifecycle recorded" - exactly what a NULL
    ``estado_operacional`` meant while these columns lived in the work-order
    table.  Use only after ``supports_v5_foundations`` has been validated.
    """

    __tablename__ = 'ot_ciclo_vida'
    __table_args__ = (
        db.CheckConstraint(
            "estado_operacional IS NULL OR estado_operacional IN "
            "('BORRADOR','PREPARACION','EN_EJECUCION','EN_FINALIZACION',"
            "'COMPLETADA','CERRADA','CANCELADA')",
            name='ck_ot_ciclo_vida_estado',
        ),
        db.CheckConstraint(
            "(estado_operacional = 'CANCELADA' AND motivo_cancelacion IS NOT NULL "
            "AND cancelada_por_nombre IS NOT NULL AND fecha_cancelacion IS NOT NULL) "
            "OR (estado_operacional IS DISTINCT FROM 'CANCELADA' "
            "AND motivo_cancelacion IS NULL AND cancelada_por_id IS NULL "
            "AND cancelada_por_nombre IS NULL AND fecha_cancelacion IS NULL)",
            name='ck_ot_ciclo_vida_cancelacion',
        ),
        db.Index('ix_ot_ciclo_vida_estado', 'estado_operacional'),
    )

    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        primary_key=True,
    )
    estado_operacional = db.Column(db.String(25), nullable=True)
    motivo_cancelacion = db.Column(db.Text, nullable=True)
    cancelada_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    cancelada_por_nombre = db.Column(db.String(160), nullable=True)
    fecha_cancelacion = db.Column(db.DateTime, nullable=True)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now
    )


class OTProduccionMeta(db.Model):
    """Optional production dates, deliberately outside the frozen OT table."""

    __tablename__ = 'ot_produccion_meta'
    __table_args__ = (
        db.CheckConstraint(
            'fecha_fin_produccion IS NULL OR fecha_inicio_fabricacion IS NULL '
            'OR fecha_fin_produccion >= fecha_inicio_fabricacion',
            name='ck_ot_produccion_meta_periodo',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
        unique=True,
    )
    fecha_inicio_fabricacion = db.Column(db.Date, nullable=True)
    fecha_fin_produccion = db.Column(db.Date, nullable=True)
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now
    )


class SystemInstallation(db.Model):
    __tablename__ = 'system_installation'
    __table_args__ = (
        db.CheckConstraint('id = 1', name='ck_system_installation_singleton'),
    )

    id = db.Column(db.SmallInteger, primary_key=True, default=1)
    organization_name = db.Column(db.String(160), nullable=False)
    timezone_name = db.Column(
        db.String(80), nullable=False, default='America/Lima'
    )
    locale = db.Column(db.String(20), nullable=False, default='es-PE')
    branding_json = db.Column(db.JSON, nullable=False, default=dict)
    settings_json = db.Column(db.JSON, nullable=False, default=dict)
    updated_at = db.Column(db.DateTime, nullable=False, default=utc_now)


class SystemModule(db.Model):
    __tablename__ = 'system_modules'
    __table_args__ = (
        db.CheckConstraint(
            "classification IN ('CORE','OPTIONAL')",
            name='ck_system_modules_classification',
        ),
        db.CheckConstraint(
            "classification <> 'CORE' OR enabled",
            name='ck_system_modules_core_enabled',
        ),
    )

    installation_id = db.Column(
        db.SmallInteger,
        db.ForeignKey('system_installation.id', ondelete='RESTRICT'),
        primary_key=True,
        default=1,
    )
    module_key = db.Column(db.String(50), primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    classification = db.Column(db.String(12), nullable=False)
    enabled = db.Column(db.Boolean, nullable=False, default=False)
    settings_json = db.Column(db.JSON, nullable=False, default=dict)
    updated_at = db.Column(db.DateTime, nullable=False, default=utc_now)


class BloqueoOT(db.Model):
    __tablename__ = 'bloqueos_ot'
    __table_args__ = (
        db.CheckConstraint(
            "severidad IN ('BAJA','MEDIA','ALTA','CRITICA')",
            name='ck_bloqueos_ot_severidad',
        ),
        db.CheckConstraint(
            '(NOT resuelto AND fecha_resolucion IS NULL) OR '
            '(resuelto AND fecha_resolucion IS NOT NULL AND resolucion IS NOT NULL)',
            name='ck_bloqueos_ot_resolucion',
        ),
        db.Index('ix_bloqueos_ot_ot_fecha', 'ot_id', 'fecha_bloqueo'),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'),
        nullable=False,
    )
    alcance = db.Column(db.String(30), nullable=False, default='OT')
    motivo = db.Column(db.Text, nullable=False)
    severidad = db.Column(db.String(15), nullable=False, default='MEDIA')
    bloqueado_por_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL')
    )
    bloqueado_por_nombre = db.Column(db.String(160), nullable=True)
    #: Quién pide la parada. Sin esto, el análisis de causas puede decir
    #: «falta de material» pero no si lo reportó Almacén, Calidad o Producción.
    area_solicitante = db.Column(db.String(60), nullable=True)
    fecha_bloqueo = db.Column(db.DateTime, nullable=False, default=utc_now)
    resuelto = db.Column(db.Boolean, nullable=False, default=False)
    resolucion = db.Column(db.Text, nullable=True)
    resuelto_por_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL')
    )
    fecha_resolucion = db.Column(db.DateTime, nullable=True)


class EventoAuditoria(db.Model):
    __tablename__ = 'eventos_auditoria'
    __table_args__ = (
        db.Index(
            'ix_auditoria_entidad_fecha',
            'entidad_tipo', 'entidad_id', 'fecha_creacion',
        ),
        db.Index('ix_auditoria_ot_fecha', 'ot_id', 'fecha_creacion'),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer, db.ForeignKey('catalogo_ot.item', ondelete='SET NULL')
    )
    usuario_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL')
    )
    actor_nombre = db.Column(db.String(160), nullable=True)
    accion = db.Column(db.String(100), nullable=False)
    entidad_tipo = db.Column(db.String(100), nullable=False)
    entidad_id = db.Column(db.String(120), nullable=True)
    request_id = db.Column(db.String(100), nullable=True)
    motivo = db.Column(db.Text, nullable=True)
    antes_json = db.Column(db.JSON, nullable=True)
    despues_json = db.Column(db.JSON, nullable=True)
    metadata_json = db.Column(db.JSON, nullable=False, default=dict)
    legacy_source_id = db.Column(db.String(120), nullable=True)
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)


@event.listens_for(EventoAuditoria, 'before_update')
@event.listens_for(EventoAuditoria, 'before_delete')
def _prevent_audit_event_mutation(*_args):
    """Un registro de auditoría editable no es un registro de auditoría.

    ``eventos_produccion`` ya se protege así; esta tabla no lo hacía porque
    nadie escribía en ella todavía. Ahora que es la fuente del historial de
    reprogramaciones, cierres y cambios de prioridad, borrar o corregir una
    fila destruiría exactamente lo que existe para conservar.
    """
    raise ValueError('Los eventos de auditoría son append-only.')
