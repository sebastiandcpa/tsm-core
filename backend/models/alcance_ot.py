"""Alcance operativo de la OT: qué se fabrica y a dónde va.

La OT sigue siendo la raíz. Estas tablas no reemplazan nada de lo que ya
existe —documento de origen, Packing List, componentes, avance, tareo—: le dan
identidad a lo que hasta ahora sólo era texto.

* ``ot_alcances`` es una preparación de fabricación: una Sub-OT (o la OT
  directamente, si no tiene Sub-OT) con su granularidad y la cantidad
  operativa confirmada, con unidad. La cantidad del documento no se toca: vive
  en ``ot_sub_ot``/``ot_origen`` y aquí se guarda al lado, no encima.
* ``ot_alcance_aclaraciones`` es el rastro de cada confirmación o aclaración:
  qué decía el documento, qué se confirmó, por qué y con qué respaldo. Es
  append-only.
* ``ot_estructuras`` son las unidades físicas identificables (torre T01, poste
  P03). Su ``id`` es la identidad; el código, el diseño o el site pueden
  cambiar sin que la estructura se duplique.
* ``sites`` son ubicaciones de destino. El nombre no es una clave global: dos
  clientes pueden tener un «Site Norte».
* ``ot_estructura_sites`` es el historial de destinos de cada estructura,
  append-only: cambiar el site no borra el anterior.

Ninguna de estas tablas mueve avance, fechas reales, tareo ni estado de la OT.
"""

from sqlalchemy import event

from db_config import db
from models.catalogo_ot import utc_now


GRANULARIDADES = ('ESTRUCTURAS', 'CANTIDAD')
ESTADOS_ALCANCE = ('BORRADOR', 'CONFIRMADO', 'RETIRADO')
ESTADOS_ESTRUCTURA = ('ACTIVA', 'RETIRADA')


def _iso(value):
    return value.isoformat() + 'Z' if value is not None else None


def _numero(value):
    if value is None:
        return None
    entero = int(value)
    return entero if entero == value else float(value)


class Site(db.Model):
    """Una ubicación de destino que puede recibir estructuras de varias OT."""

    __tablename__ = 'sites'
    __table_args__ = (
        db.CheckConstraint('length(trim(nombre)) > 0', name='ck_sites_nombre'),
        db.CheckConstraint('version >= 1', name='ck_sites_version'),
        db.Index('ix_sites_nombre', 'nombre'),
        db.Index('ix_sites_cliente', 'cliente'),
    )

    id = db.Column(db.Integer, primary_key=True)
    nombre = db.Column(db.String(150), nullable=False)
    #: Código del site según el cliente, cuando lo informa.
    codigo = db.Column(db.String(60), nullable=True)
    #: Contexto para distinguir homónimos. Texto, como ``catalogo_ot.cliente``.
    cliente = db.Column(db.String(100), nullable=True)
    #: Dirección, región o coordenadas tal como las da quien la registra.
    referencia = db.Column(db.String(300), nullable=True)
    activo = db.Column(
        db.Boolean, nullable=False, default=True, server_default='true',
    )
    version = db.Column(db.Integer, nullable=False, default=1, server_default='1')
    creado_por_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True,
    )
    creado_por_nombre = db.Column(db.String(160), nullable=True)
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now,
    )

    def to_dict(self):
        return {
            'id': self.id,
            'nombre': self.nombre,
            'codigo': self.codigo,
            'cliente': self.cliente,
            'referencia': self.referencia,
            'activo': bool(self.activo),
        }


# Un mismo cliente no repite el código de un site. Sin código no hay nada que
# comparar: el nombre solo no identifica, y los homónimos se resuelven al
# registrarlos, no con una restricción.
db.Index(
    'uq_sites_cliente_codigo',
    db.func.lower(db.func.coalesce(Site.__table__.c.cliente, '')),
    db.func.lower(Site.__table__.c.codigo),
    unique=True,
    postgresql_where=db.text('codigo IS NOT NULL'),
    sqlite_where=db.text('codigo IS NOT NULL'),
)


class OTAlcance(db.Model):
    """La preparación de fabricación de una Sub-OT, o de la OT sin Sub-OT."""

    __tablename__ = 'ot_alcances'
    __table_args__ = (
        db.CheckConstraint(
            "granularidad IN ('ESTRUCTURAS','CANTIDAD')",
            name='ck_ot_alcances_granularidad',
        ),
        db.CheckConstraint(
            "estado IN ('BORRADOR','CONFIRMADO','RETIRADO')",
            name='ck_ot_alcances_estado',
        ),
        db.CheckConstraint(
            'cantidad_confirmada IS NULL OR cantidad_confirmada > 0',
            name='ck_ot_alcances_cantidad',
        ),
        db.CheckConstraint(
            "estado <> 'CONFIRMADO' OR (cantidad_confirmada IS NOT NULL "
            'AND fecha_confirmacion IS NOT NULL)',
            name='ck_ot_alcances_confirmado',
        ),
        db.CheckConstraint(
            "(estado = 'RETIRADO' AND fecha_retiro IS NOT NULL) OR "
            "(estado <> 'RETIRADO' AND fecha_retiro IS NULL)",
            name='ck_ot_alcances_retiro',
        ),
        db.CheckConstraint(
            'length(trim(unidad)) > 0', name='ck_ot_alcances_unidad',
        ),
        db.CheckConstraint('version >= 1', name='ck_ot_alcances_version'),
        # La Sub-OT tiene que ser de la misma OT. NO ACTION y no RESTRICT: al
        # borrar una OT entera la cascada llega a las dos tablas en la misma
        # sentencia y la comprobación se hace al final.
        db.ForeignKeyConstraint(
            ['sub_ot_id', 'ot_id'], ['ot_sub_ot.id', 'ot_sub_ot.ot_id'],
            name='fk_ot_alcances_sub_ot',
        ),
        db.UniqueConstraint('id', 'ot_id', name='uq_ot_alcances_id_ot'),
        db.Index('ix_ot_alcances_ot', 'ot_id'),
        db.Index('ix_ot_alcances_sub_ot', 'sub_ot_id'),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
    )
    sub_ot_id = db.Column(db.Integer, nullable=True)
    granularidad = db.Column(db.String(12), nullable=False)
    descripcion = db.Column(db.String(500), nullable=True)
    #: Unidad de la cantidad operativa: TORRE, POSTE, UND, KG… Explícita
    #: siempre, porque «40» sin unidad es justamente lo que no se sabe.
    unidad = db.Column(db.String(20), nullable=False)
    #: NULL mientras el alcance no se haya confirmado. Nunca cero.
    cantidad_confirmada = db.Column(db.Numeric(14, 3), nullable=True)
    estado = db.Column(db.String(12), nullable=False, default='BORRADOR')
    version = db.Column(db.Integer, nullable=False, default=1, server_default='1')
    creado_por_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True,
    )
    creado_por_nombre = db.Column(db.String(160), nullable=True)
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now,
    )
    confirmado_por_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True,
    )
    confirmado_por_nombre = db.Column(db.String(160), nullable=True)
    fecha_confirmacion = db.Column(db.DateTime, nullable=True)
    motivo_retiro = db.Column(db.Text, nullable=True)
    fecha_retiro = db.Column(db.DateTime, nullable=True)

    def to_dict(self):
        return {
            'id': self.id,
            'ot_id': self.ot_id,
            'sub_ot_id': self.sub_ot_id,
            'granularidad': self.granularidad,
            'descripcion': self.descripcion,
            'unidad': self.unidad,
            'cantidad_confirmada': _numero(self.cantidad_confirmada),
            'estado': self.estado,
            'version': self.version,
            'creado_por': self.creado_por_nombre,
            'fecha_creacion': _iso(self.fecha_creacion),
            'confirmado_por': self.confirmado_por_nombre,
            'fecha_confirmacion': _iso(self.fecha_confirmacion),
            'motivo_retiro': self.motivo_retiro,
            'fecha_retiro': _iso(self.fecha_retiro),
        }


class OTAlcanceAclaracion(db.Model):
    """Una confirmación o aclaración del alcance, con su fuente. Append-only.

    Guarda lo que decía el documento en ese momento junto a lo confirmado:
    confirmar 20 torres no borra que la tabla decía 40.
    """

    __tablename__ = 'ot_alcance_aclaraciones'
    __table_args__ = (
        db.CheckConstraint(
            'length(trim(motivo)) > 0', name='ck_ot_alcance_aclaraciones_motivo',
        ),
        db.CheckConstraint(
            'NOT confirma OR (cantidad_confirmada IS NOT NULL '
            'AND unidad IS NOT NULL AND referencia IS NOT NULL)',
            name='ck_ot_alcance_aclaraciones_confirma',
        ),
        db.CheckConstraint(
            'cantidad_confirmada IS NULL OR cantidad_confirmada > 0',
            name='ck_ot_alcance_aclaraciones_cantidad',
        ),
        db.ForeignKeyConstraint(
            ['alcance_id', 'ot_id'], ['ot_alcances.id', 'ot_alcances.ot_id'],
            name='fk_ot_alcance_aclaraciones_alcance',
        ),
        db.Index('ix_ot_alcance_aclaraciones_alcance', 'alcance_id', 'fecha'),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
    )
    alcance_id = db.Column(db.Integer, nullable=False)
    #: Si esta aclaración confirmó (o reconfirmó) la cantidad operativa.
    confirma = db.Column(db.Boolean, nullable=False, default=False)
    #: Lo que decía el documento al registrarla: cantidad y texto de la Sub-OT
    #: o del origen. Sin unidad, porque el documento no la declara.
    cantidad_documental = db.Column(db.Integer, nullable=True)
    texto_documental = db.Column(db.String(1000), nullable=True)
    cantidad_confirmada = db.Column(db.Numeric(14, 3), nullable=True)
    unidad = db.Column(db.String(20), nullable=True)
    motivo = db.Column(db.Text, nullable=False)
    #: De dónde sale la decisión: correo, acta, llamada, O/C…
    referencia = db.Column(db.String(300), nullable=True)
    registrada_por_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True,
    )
    registrada_por_nombre = db.Column(db.String(160), nullable=True)
    fecha = db.Column(db.DateTime, nullable=False, default=utc_now)

    def to_dict(self):
        return {
            'id': self.id,
            'alcance_id': self.alcance_id,
            'confirma': bool(self.confirma),
            'cantidad_documental': self.cantidad_documental,
            'texto_documental': self.texto_documental,
            'cantidad_confirmada': _numero(self.cantidad_confirmada),
            'unidad': self.unidad,
            'motivo': self.motivo,
            'referencia': self.referencia,
            'registrada_por': self.registrada_por_nombre,
            'fecha': _iso(self.fecha),
        }


class OTEstructura(db.Model):
    """Una unidad física identificable de la OT: torre, poste, plataforma."""

    __tablename__ = 'ot_estructuras'
    __table_args__ = (
        # Un código no se repite dentro de la OT, tampoco el de una estructura
        # retirada: reutilizarlo haría ambiguo cualquier registro que lo cite.
        db.UniqueConstraint('ot_id', 'codigo', name='uq_ot_estructuras_codigo'),
        db.CheckConstraint(
            'length(trim(codigo)) > 0', name='ck_ot_estructuras_codigo',
        ),
        db.CheckConstraint(
            "estado IN ('ACTIVA','RETIRADA')", name='ck_ot_estructuras_estado',
        ),
        db.CheckConstraint(
            "(estado = 'ACTIVA' AND fecha_retiro IS NULL) OR "
            "(estado = 'RETIRADA' AND fecha_retiro IS NOT NULL "
            'AND motivo_retiro IS NOT NULL)',
            name='ck_ot_estructuras_retiro',
        ),
        db.CheckConstraint('version >= 1', name='ck_ot_estructuras_version'),
        db.ForeignKeyConstraint(
            ['alcance_id', 'ot_id'], ['ot_alcances.id', 'ot_alcances.ot_id'],
            name='fk_ot_estructuras_alcance',
        ),
        db.UniqueConstraint('id', 'ot_id', name='uq_ot_estructuras_id_ot'),
        db.Index('ix_ot_estructuras_alcance', 'alcance_id'),
        db.Index('ix_ot_estructuras_site', 'site_id'),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
    )
    alcance_id = db.Column(db.Integer, nullable=False)
    #: Código interno en la OT (T01). No cambia al cambiar el site.
    codigo = db.Column(db.String(40), nullable=False)
    #: Identificador que usa el cliente, si lo aporta. Se guarda aparte.
    codigo_cliente = db.Column(db.String(80), nullable=True)
    #: Diseño o tipo compartido con estructuras similares. No comparte avance.
    tipo_diseno = db.Column(db.String(120), nullable=True)
    #: Destino vigente. NULL es «site pendiente», nunca una ubicación inventada.
    site_id = db.Column(
        db.Integer, db.ForeignKey('sites.id', name='fk_ot_estructuras_site'),
        nullable=True,
    )
    estado = db.Column(db.String(12), nullable=False, default='ACTIVA')
    motivo_retiro = db.Column(db.Text, nullable=True)
    fecha_retiro = db.Column(db.DateTime, nullable=True)
    version = db.Column(db.Integer, nullable=False, default=1, server_default='1')
    creado_por_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True,
    )
    creado_por_nombre = db.Column(db.String(160), nullable=True)
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now,
    )

    # selectin y no joined: un JOIN al lado anulable impide el FOR UPDATE con
    # que se bloquean las estructuras antes de cambiarlas (ver ComponenteOT.ruta).
    site = db.relationship('Site', lazy='selectin')

    def to_dict(self):
        return {
            'id': self.id,
            'alcance_id': self.alcance_id,
            'codigo': self.codigo,
            'codigo_cliente': self.codigo_cliente,
            'tipo_diseno': self.tipo_diseno,
            'site': self.site.to_dict() if self.site is not None else None,
            'estado': self.estado,
            'motivo_retiro': self.motivo_retiro,
            'fecha_retiro': _iso(self.fecha_retiro),
            'version': self.version,
        }


class OTEstructuraSite(db.Model):
    """Un cambio de destino de una estructura. Append-only."""

    __tablename__ = 'ot_estructura_sites'
    __table_args__ = (
        db.CheckConstraint(
            'site_anterior_id IS NOT NULL OR site_nuevo_id IS NOT NULL',
            name='ck_ot_estructura_sites_cambio',
        ),
        db.ForeignKeyConstraint(
            ['estructura_id', 'ot_id'],
            ['ot_estructuras.id', 'ot_estructuras.ot_id'],
            name='fk_ot_estructura_sites_estructura',
        ),
        db.Index('ix_ot_estructura_sites_estructura', 'estructura_id', 'fecha'),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
    )
    estructura_id = db.Column(db.Integer, nullable=False)
    site_anterior_id = db.Column(
        db.Integer,
        db.ForeignKey('sites.id', name='fk_ot_estructura_sites_anterior'),
        nullable=True,
    )
    site_nuevo_id = db.Column(
        db.Integer,
        db.ForeignKey('sites.id', name='fk_ot_estructura_sites_nuevo'),
        nullable=True,
    )
    motivo = db.Column(db.Text, nullable=True)
    registrado_por_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True,
    )
    registrado_por_nombre = db.Column(db.String(160), nullable=True)
    fecha = db.Column(db.DateTime, nullable=False, default=utc_now)


@event.listens_for(OTAlcanceAclaracion, 'before_update')
@event.listens_for(OTAlcanceAclaracion, 'before_delete')
@event.listens_for(OTEstructuraSite, 'before_update')
@event.listens_for(OTEstructuraSite, 'before_delete')
def _append_only(_mapper, _connection, target):
    """Una aclaración o un cambio de destino corregido deja de ser evidencia."""
    raise ValueError(
        f'{target.__tablename__} es append-only: registra un hecho nuevo '
        'en lugar de modificar el anterior.'
    )
