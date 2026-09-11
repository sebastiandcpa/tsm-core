"""Requerimientos operativos de Compra y Servicio ligados a la OT.

Un único agregado cubre los dos tipos. La cabecera es idéntica y el detalle
comparte tabla: un requerimiento de Servicio simplemente deja `cantidad` y
`unidad` en NULL, porque en un servicio esas columnas no describen nada. Dos
tablas paralelas habrían duplicado búsqueda, paginación, permisos y estado
general para ganar únicamente dos columnas nullable.
"""

from datetime import datetime, timezone

from db_config import db


def utc_now():
    """UTC sin zona, igual que el resto de columnas de tiempo del proyecto."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


#: Tipos de requerimiento.
TIPO_COMPRA = 'COMPRA'
TIPO_SERVICIO = 'SERVICIO'
TIPOS = (TIPO_COMPRA, TIPO_SERVICIO)

#: Estados de un detalle. El estado final depende del tipo: una compra se
#: entrega y un servicio se completa. El resto del ciclo es común.
ESTADO_PENDIENTE = 'PENDIENTE'
ESTADO_EN_PROCESO = 'EN_PROCESO'
ESTADO_ENTREGADO = 'ENTREGADO'
ESTADO_COMPLETADO = 'COMPLETADO'

ESTADOS_COMPRA = (ESTADO_PENDIENTE, ESTADO_EN_PROCESO, ESTADO_ENTREGADO)
ESTADOS_SERVICIO = (ESTADO_PENDIENTE, ESTADO_EN_PROCESO, ESTADO_COMPLETADO)
ESTADOS_DETALLE = (
    ESTADO_PENDIENTE, ESTADO_EN_PROCESO, ESTADO_ENTREGADO, ESTADO_COMPLETADO,
)

#: Estado general del requerimiento, derivado de sus detalles. No existe
#: "Aprobado": en esta versión el módulo no tiene flujo de aprobación.
ESTADO_GENERAL_PENDIENTE = 'PENDIENTE'
ESTADO_GENERAL_EN_PROCESO = 'EN_PROCESO'
ESTADO_GENERAL_COMPLETADO = 'COMPLETADO'


def estado_final_de(tipo):
    """Estado terminal del detalle según el tipo de requerimiento."""
    return ESTADO_ENTREGADO if tipo == TIPO_COMPRA else ESTADO_COMPLETADO


def estados_validos_de(tipo):
    return ESTADOS_COMPRA if tipo == TIPO_COMPRA else ESTADOS_SERVICIO


class Requerimiento(db.Model):
    """Cabecera del requerimiento."""

    __tablename__ = 'requerimientos'
    __table_args__ = (
        db.CheckConstraint(
            "tipo IN ('COMPRA', 'SERVICIO')",
            name='ck_requerimientos_tipo',
        ),
        db.Index('ix_requerimientos_tipo_fecha', 'tipo', 'fecha'),
    )

    id = db.Column(db.Integer, primary_key=True)
    #: Lo teclea el usuario. La unicidad la garantiza la base, no el formulario.
    numero = db.Column(db.String(50), unique=True, nullable=False, index=True)
    #: DATE real; la implementación anterior guardaba texto y eso impedía
    #: ordenar, filtrar por rango y exportar la fecha como fecha.
    fecha = db.Column(db.Date, nullable=False, index=True)
    tipo = db.Column(db.String(10), nullable=False, index=True)

    #: FK real a la OT. `catalogo_ot` tiene PK propia (`item`), así que el
    #: requerimiento la referencia en vez de copiar su número.
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'),
        nullable=True,
        index=True,
    )
    #: FK real al usuario solicitante.
    solicitante_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='RESTRICT'),
        nullable=True,
        index=True,
    )
    #: Nombre con el que se registró la solicitud. Se conserva junto a la FK
    #: porque el requerimiento es un documento operativo: si mañana la persona
    #: cambia de nombre, el papel ya emitido no debe reescribirse solo.
    solicitante_nombre = db.Column(db.String(160), nullable=True)

    observaciones = db.Column(db.Text, nullable=True)

    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now,
    )

    ot = db.relationship('CatalogoOT', lazy='joined')
    solicitante = db.relationship('Usuario', lazy='joined')
    detalles = db.relationship(
        'RequerimientoDetalle',
        back_populates='requerimiento',
        cascade='all, delete-orphan',
        order_by='RequerimientoDetalle.id',
        lazy='selectin',
    )

    @property
    def estado(self):
        """Estado general derivado de los detalles.

        Sin detalles el requerimiento está PENDIENTE: todavía no hay nada que
        atender, y no tendría sentido nacer completado.
        """
        if not self.detalles:
            return ESTADO_GENERAL_PENDIENTE
        final = estado_final_de(self.tipo)
        estados = {detalle.estatus for detalle in self.detalles}
        if estados == {ESTADO_PENDIENTE}:
            return ESTADO_GENERAL_PENDIENTE
        if estados == {final}:
            return ESTADO_GENERAL_COMPLETADO
        return ESTADO_GENERAL_EN_PROCESO

    @property
    def ot_numero(self):
        return self.ot.ot if self.ot else None


class RequerimientoDetalle(db.Model):
    """Línea del requerimiento: un producto (Compra) o un servicio (Servicio)."""

    __tablename__ = 'requerimiento_detalle'
    __table_args__ = (
        db.CheckConstraint(
            "estatus IN ('PENDIENTE', 'EN_PROCESO', 'ENTREGADO', 'COMPLETADO')",
            name='ck_requerimiento_detalle_estatus',
        ),
        db.CheckConstraint(
            'cantidad IS NULL OR cantidad > 0',
            name='ck_requerimiento_detalle_cantidad_positiva',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    requerimiento_id = db.Column(
        db.Integer,
        db.ForeignKey('requerimientos.id', ondelete='CASCADE'),
        nullable=False,
        index=True,
    )
    #: Producto para Compra, tipo de servicio para Servicio.
    nombre = db.Column(db.String(255), nullable=False)
    #: Especificación (Compra) o alcance (Servicio).
    descripcion = db.Column(db.Text, nullable=True)
    #: NUMERIC y no INTEGER: en planta se pide 2.5 m, 13.75 kg o media plancha.
    #: Queda NULL en Servicio.
    cantidad = db.Column(db.Numeric(12, 3), nullable=True)
    unidad = db.Column(db.String(20), nullable=True)
    estatus = db.Column(
        db.String(20), nullable=False, default=ESTADO_PENDIENTE,
    )

    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now,
    )

    requerimiento = db.relationship('Requerimiento', back_populates='detalles')
