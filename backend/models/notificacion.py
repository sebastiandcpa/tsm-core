"""Notificaciones globales: eventos persistidos, destinatarios y lecturas.

Ver ``docs/NOTIFICATIONS_CONTRACT.md``. Aquí sólo viven los **eventos**: algo
que ocurrió en un instante, emitido junto con la operación de negocio que lo
produjo. Las **alertas vigentes** (OT por vencer, periodo en revisión, terminal
caído…) no se guardan: se calculan al consultar (services/notification_alerts).

Ninguna tabla existente cambia: ``bitacora_ot`` y ``catalogo_ot`` siguen como
estaban y todo lo nuevo cuelga de ellas en satélites.
"""

from datetime import datetime, timezone

from db_config import db


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


#: Etiquetas con las que un mensaje de OT se destaca como aviso importante.
MESSAGE_LABELS = ('FALTA_MATERIAL', 'CALIDAD', 'SEGURIDAD', 'GENERAL')


class Notificacion(db.Model):
    """Un hecho notificable. Sus destinatarios se fijan al emitirlo."""

    __tablename__ = 'notificaciones'
    __table_args__ = (
        # Emitir dos veces el mismo hecho —un reintento, una reconfirmación—
        # deja una sola notificación.
        db.UniqueConstraint('clave_dedupe', name='uq_notificaciones_clave_dedupe'),
        db.Index('ix_notificaciones_ot', 'ot_id'),
        db.Index('ix_notificaciones_entidad', 'entidad_tipo', 'entidad_id'),
    )

    id = db.Column(db.Integer, primary_key=True)
    tipo = db.Column(db.String(40), nullable=False)
    categoria = db.Column(db.String(40), nullable=False)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=True,
    )
    entidad_tipo = db.Column(db.String(40), nullable=False)
    entidad_id = db.Column(db.String(80), nullable=True)
    clave_dedupe = db.Column(db.String(200), nullable=False)
    actor_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    #: Nombre del actor al emitir; renombrar la cuenta no reescribe el aviso.
    actor_nombre = db.Column(db.String(160), nullable=True)
    #: Lo mínimo para titular el aviso. Nunca el texto de un mensaje, nombres
    #: de archivos ni montos: el contenido se lee de su fuente al consultar.
    datos = db.Column(db.JSON, nullable=False, default=dict)
    creado_en = db.Column(db.DateTime, nullable=False, default=utc_now)
    #: El hecho se retiró (p. ej. el autor eliminó el mensaje). Deja de
    #: mostrarse y de contar para todos.
    retirado_en = db.Column(db.DateTime, nullable=True)
    motivo_retiro = db.Column(db.String(200), nullable=True)


class NotificacionDestinatario(db.Model):
    """Quién recibió el evento y si lo marcó como leído."""

    __tablename__ = 'notificacion_destinatarios'
    __table_args__ = (
        db.Index('ix_notificacion_destinatarios_usuario', 'usuario_id', 'leida_en'),
    )

    notificacion_id = db.Column(
        db.Integer,
        db.ForeignKey('notificaciones.id', ondelete='CASCADE'),
        primary_key=True,
    )
    usuario_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='CASCADE'),
        primary_key=True,
    )
    leida_en = db.Column(db.DateTime, nullable=True)


class NotificacionSuscripcion(db.Model):
    """Override de un usuario sobre el defecto de una categoría.

    Sin ``ot_id`` vale para todas las OT; con ``ot_id``, sólo para esa y manda
    sobre el global. Nunca concede elegibilidad: los permisos se exigen igual.
    """

    __tablename__ = 'notificacion_suscripciones'
    __table_args__ = (
        db.Index(
            'uq_notificacion_suscripciones_ot',
            'usuario_id', 'categoria', 'ot_id',
            unique=True,
            postgresql_where=db.text('ot_id IS NOT NULL'),
            sqlite_where=db.text('ot_id IS NOT NULL'),
        ),
        db.Index(
            'uq_notificacion_suscripciones_global',
            'usuario_id', 'categoria',
            unique=True,
            postgresql_where=db.text('ot_id IS NULL'),
            sqlite_where=db.text('ot_id IS NULL'),
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    usuario_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='CASCADE'),
        nullable=False,
    )
    categoria = db.Column(db.String(40), nullable=False)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=True,
    )
    activa = db.Column(db.Boolean, nullable=False)
    actualizado_en = db.Column(db.DateTime, nullable=False, default=utc_now)


class NotificacionAlertaVista(db.Model):
    """Una alerta vigente que el usuario ya vio, con la forma que tenía.

    Sólo la saca del contador. Si la alerta cambia de forma material cambia su
    huella y vuelve a contar como no vista.
    """

    __tablename__ = 'notificacion_alertas_vistas'

    usuario_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='CASCADE'),
        primary_key=True,
    )
    alerta_clave = db.Column(db.String(120), primary_key=True)
    huella = db.Column(db.String(64), nullable=False)
    visto_en = db.Column(db.DateTime, nullable=False, default=utc_now)


class MensajeOTImportante(db.Model):
    """Un mensaje de la conversación de la OT destacado como aviso importante.

    Satélite 1:1 de ``bitacora_ot``: la conversación no cambia de forma y un
    mensaje sin fila aquí es un mensaje corriente.
    """

    __tablename__ = 'mensajes_ot_importantes'
    __table_args__ = (
        db.CheckConstraint(
            "etiqueta IN ('FALTA_MATERIAL','CALIDAD','SEGURIDAD','GENERAL')",
            name='ck_mensajes_ot_importantes_etiqueta',
        ),
        # Un reintento del mismo envío no crea otro mensaje.
        db.UniqueConstraint(
            'autor_id', 'clave_idempotencia',
            name='uq_mensajes_ot_importantes_idempotencia',
        ),
    )

    bitacora_id = db.Column(
        db.Integer,
        db.ForeignKey('bitacora_ot.id', ondelete='CASCADE'),
        primary_key=True,
    )
    etiqueta = db.Column(db.String(20), nullable=False)
    autor_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    clave_idempotencia = db.Column(db.String(80), nullable=True)
    marcado_en = db.Column(db.DateTime, nullable=False, default=utc_now)


class MensajeOTLectura(db.Model):
    """El contenido de un mensaje importante se mostró a este usuario.

    No es la notificación leída: se registra cuando la conversación de la OT
    muestra el mensaje. Leer no implica aceptar lo que el mensaje pide.
    """

    __tablename__ = 'mensajes_ot_lecturas'

    bitacora_id = db.Column(
        db.Integer,
        db.ForeignKey('bitacora_ot.id', ondelete='CASCADE'),
        primary_key=True,
    )
    usuario_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='CASCADE'),
        primary_key=True,
    )
    leido_en = db.Column(db.DateTime, nullable=False, default=utc_now)


class OTAvisoVencimiento(db.Model):
    """Con cuántos días de anticipación avisar que vence el Fin doc. de la OT.

    Satélite 1:1 de la tabla congelada. Sin fila, o con ``dias`` nulo, rige el
    defecto de la instalación.
    """

    __tablename__ = 'ot_aviso_vencimiento'
    __table_args__ = (
        db.CheckConstraint(
            'dias IS NULL OR (dias >= 0 AND dias <= 60)',
            name='ck_ot_aviso_vencimiento_dias',
        ),
    )

    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        primary_key=True,
    )
    activo = db.Column(
        db.Boolean, nullable=False, default=True, server_default='true',
    )
    dias = db.Column(db.Integer, nullable=True)
    actualizado_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    actualizado_por_nombre = db.Column(db.String(160), nullable=True)
    actualizado_en = db.Column(db.DateTime, nullable=False, default=utc_now)
