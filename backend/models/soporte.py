"""Buzón de soporte y recorrido de bienvenida.

Ver ``docs/SOPORTE_Y_RECORRIDO_AUDITORIA.md`` y la revisión 20260926_0071.
Ninguna tabla existente cambia: ``usuarios`` sigue congelada y el estado del
recorrido cuelga de ella en un satélite.
"""

from db_config import db
from models.notificacion import utc_now


#: Qué reporta la persona. El orden es el de los botones del formulario.
REPORT_TYPES = ('PROBLEMA', 'LENTITUD', 'MEJORA', 'DUDA')
#: Nuevo → En revisión → Resuelto / Descartado.
REPORT_STATES = ('NUEVO', 'EN_REVISION', 'RESUELTO', 'DESCARTADO')


class SoporteReporte(db.Model):
    """Un reporte, idea o duda enviado desde la aplicación."""

    __tablename__ = 'soporte_reportes'
    __table_args__ = (
        db.CheckConstraint(
            "tipo IN ('PROBLEMA','LENTITUD','MEJORA','DUDA')",
            name='ck_soporte_reportes_tipo',
        ),
        db.CheckConstraint(
            "estado IN ('NUEVO','EN_REVISION','RESUELTO','DESCARTADO')",
            name='ck_soporte_reportes_estado',
        ),
        db.CheckConstraint(
            'length(trim(descripcion)) > 0', name='ck_soporte_reportes_descripcion',
        ),
        db.UniqueConstraint(
            'autor_id', 'clave_idempotencia',
            name='uq_soporte_reportes_idempotencia',
        ),
        db.Index('ix_soporte_reportes_estado', 'estado', 'id'),
        db.Index('ix_soporte_reportes_autor', 'autor_id'),
    )

    id = db.Column(db.Integer, primary_key=True)
    tipo = db.Column(db.String(20), nullable=False)
    estado = db.Column(db.String(20), nullable=False, default='NUEVO')
    descripcion = db.Column(db.Text, nullable=False)
    #: Módulo y ruta donde estaba la persona, sin parámetros de búsqueda.
    modulo = db.Column(db.String(80), nullable=True)
    ruta = db.Column(db.String(300), nullable=True)
    #: Contexto técnico ya depurado (ver ``support_service.clean_context``).
    contexto = db.Column(db.JSON, nullable=False, default=dict)
    autor_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    #: Nombre del autor al enviar; renombrar la cuenta no reescribe el reporte.
    autor_nombre = db.Column(db.String(160), nullable=True)
    clave_idempotencia = db.Column(db.String(80), nullable=True)
    creado_en = db.Column(db.DateTime, nullable=False, default=utc_now)
    actualizado_en = db.Column(db.DateTime, nullable=False, default=utc_now)
    respuesta = db.Column(db.Text, nullable=True)
    respondido_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    respondido_por_nombre = db.Column(db.String(160), nullable=True)
    respondido_en = db.Column(db.DateTime, nullable=True)


class UsuarioRecorrido(db.Model):
    """Un recorrido guiado asignado a una cuenta y cómo terminó.

    Sin fila no hay recorrido pendiente: las cuentas anteriores a la revisión
    0071 no lo reciben solas, aunque pueden repetirlo desde Ayuda.
    """

    __tablename__ = 'usuario_recorridos'

    usuario_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='CASCADE'),
        primary_key=True,
    )
    recorrido = db.Column(db.String(40), primary_key=True)
    version = db.Column(db.Integer, nullable=False)
    pendiente_desde = db.Column(db.DateTime, nullable=False, default=utc_now)
    completado_en = db.Column(db.DateTime, nullable=True)
    omitido_en = db.Column(db.DateTime, nullable=True)
