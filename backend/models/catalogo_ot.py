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
    # Cuándo ocurrió cada final. El estado dice en cuál está la OT; estas dos
    # dicen desde cuándo, que es lo que hace falta para medir un plazo. Sin
    # ellas «producción terminó tarde» sólo se podía contestar leyendo la
    # bitácora a ojo, y «se cerró tarde» no se podía contestar en absoluto.
    #
    # Las escribe únicamente ``production_lifecycle.transition()``: son la
    # marca del momento en que la transición ocurrió, no un dato que alguien
    # teclee. Se guardan en UTC como ``fecha_cancelacion``, y el día de planta
    # se deriva al mostrarlas.
    #
    # Sin CHECK que las ate al estado a propósito: la reapertura todavía no
    # existe, y el día que exista una OT reabierta conservará la fecha en que
    # su producción terminó la primera vez, que es justamente el dato que no
    # queremos perder.
    fecha_produccion_terminada = db.Column(db.DateTime, nullable=True)
    fecha_cierre = db.Column(db.DateTime, nullable=True)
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


class PrioridadNivel(db.Model):
    """Catálogo de prioridades. Las etiquetas son datos, no un enum.

    Pasar de dos niveles a cuatro —o al revés— es insertar o borrar filas, no
    alterar un CHECK ni migrar nada. El orden lo da el propio ``nivel``: menor
    ordena primero, como una cola de planificador.
    """

    __tablename__ = 'prioridad_niveles'
    __table_args__ = (
        db.UniqueConstraint('etiqueta', name='uq_prioridad_niveles_etiqueta'),
    )

    nivel = db.Column(db.SmallInteger, primary_key=True)
    etiqueta = db.Column(db.String(40), nullable=False)
    tono = db.Column(db.String(20), nullable=False)

    def to_dict(self):
        return {'nivel': self.nivel, 'etiqueta': self.etiqueta, 'tono': self.tono}


#: Prioridad de una OT que nadie ha priorizado. Vive aquí y no en el catálogo
#: para que el código no dependa de qué filas estén sembradas.
PRIORIDAD_POR_DEFECTO = 40


class OTPlanificacion(db.Model):
    """Lo que la planta decide hacer con la OT: cuándo, y con qué prioridad.

    Antes se llamaba ``ot_produccion_meta`` y sus dos fechas no declaraban su
    significado: el endpoint era ``fabrication-dates`` a secas. Su único
    consumidor —el filtro de periodo del Dashboard— las usa como la ventana en
    la que se espera fabricar, y funcionan antes de que exista ningún avance.
    Eso es un plan, y el nombre ahora lo dice.

    ``comp_termino_vigente`` es el compromiso reprogramado. Queda NULL mientras
    no haya reprogramación, de modo que «esta OT nunca se reprogramó» sea un
    hecho consultable y no una comparación de igualdad con el original.
    """

    __tablename__ = 'ot_planificacion'
    __table_args__ = (
        db.CheckConstraint(
            'plan_termino_fabricacion IS NULL OR plan_inicio_fabricacion IS NULL '
            'OR plan_termino_fabricacion >= plan_inicio_fabricacion',
            name='ck_ot_planificacion_periodo',
        ),
        db.CheckConstraint(
            'horas_hombre_previstas IS NULL OR horas_hombre_previstas > 0',
            name='ck_ot_plan_hh_previstas_positive',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
        unique=True,
    )
    plan_inicio_fabricacion = db.Column(db.Date, nullable=True)
    plan_termino_fabricacion = db.Column(db.Date, nullable=True)
    comp_termino_vigente = db.Column(db.Date, nullable=True)
    plan_despacho = db.Column(db.Date, nullable=True)
    #: HH con que se cotizó la OT, cuando se conocen. Nula mientras nadie las
    #: cargue: sin este dato no hay contra qué comparar, y no se supone uno.
    horas_hombre_previstas = db.Column(db.Numeric(12, 2), nullable=True)
    prioridad_nivel = db.Column(
        db.SmallInteger,
        db.ForeignKey('prioridad_niveles.nivel', ondelete='RESTRICT'),
        nullable=False,
        default=PRIORIDAD_POR_DEFECTO,
        server_default=str(PRIORIDAD_POR_DEFECTO),
    )
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now
    )


class OTPlanProceso(db.Model):
    """El plan de fabricación de una OT, proceso a proceso.

    ``ot_planificacion`` dice entre qué fechas se espera fabricar la OT
    entera. Eso alcanza para filtrar un periodo, pero no para planificar: la
    pregunta de taller es «¿qué entra a soldadura el lunes?», y la ventana
    global de la OT no la contesta.

    Nivel
    -----

    Una fila por **OT y proceso**: unas ocho por OT. Planificar por componente
    serían entre 2.000 y 3.500 filas por OT —hay entre 252 y 442 componentes—
    que nadie mantendría al día, y un plan que nadie mantiene es peor que no
    tener plan. Si algún día hace falta bajar de nivel, se añade ``pl_id`` o
    ``componente_id`` anulable sin migrar lo ya escrito.

    Lo que deliberadamente NO guarda
    --------------------------------

    **La secuencia.** El orden de los procesos ya vive en
    ``ruta_procesos.orden``. Copiarlo aquí crearía el día en que la ruta dice
    una cosa y el plan otra sin que ninguna regla diga cuál manda. Se deriva al
    leer.

    **Los kg, como caso normal.** El peso del alcance sale del Packing List y
    se calcula con la misma suma que ya usa el avance ponderado; persistirlo
    sería una segunda cifra que se desincroniza en cuanto se corrige el PL. La
    columna existe anulable porque la carga planificada lleva en la práctica un
    margen sobre el peso nominal: NULL significa «todo el alcance del PL», y un
    valor significa «se planificó esta carga», margen incluido.
    """

    __tablename__ = 'ot_plan_proceso'
    __table_args__ = (
        db.UniqueConstraint('ot_id', 'proceso_id', name='uq_ot_plan_proceso'),
        db.CheckConstraint(
            'plan_fin IS NULL OR plan_inicio IS NULL OR plan_fin >= plan_inicio',
            name='ck_ot_plan_proceso_periodo',
        ),
        db.CheckConstraint(
            'kg_planificados IS NULL OR kg_planificados >= 0',
            name='ck_ot_plan_proceso_kg',
        ),
        db.Index('ix_ot_plan_proceso_inicio', 'plan_inicio'),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
    )
    proceso_id = db.Column(
        db.Integer,
        db.ForeignKey('procesos_produccion.id', ondelete='RESTRICT'),
        nullable=False,
    )
    plan_inicio = db.Column(db.Date, nullable=True)
    plan_fin = db.Column(db.Date, nullable=True)
    #: NULL = todo el alcance del Packing List. Ver la nota de la clase.
    kg_planificados = db.Column(db.Numeric(14, 4), nullable=True)
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now
    )

    def to_dict(self):
        return {
            'plan_inicio': self.plan_inicio.isoformat() if self.plan_inicio else None,
            'plan_fin': self.plan_fin.isoformat() if self.plan_fin else None,
            'kg_planificados': (
                float(self.kg_planificados)
                if self.kg_planificados is not None else None
            ),
        }


class OTNotaOperativa(db.Model):
    """La nota operativa vigente de una OT: qué está pasando ahora mismo.

    Una frase corta —«Esperando perfiles de 3", se continúa con soportes»— que
    se lee desde el listado sin entrar al detalle.

    No es un estado: guardarla no cambia el estado, la prioridad, las fechas ni
    el avance, y nada se infiere de lo que diga. Tampoco es la bitácora, que es
    conversación que se acumula: aquí hay un único valor vigente. La historia
    no se pierde, vive en ``eventos_auditoria`` con el texto anterior y el
    nuevo. Sin nota, no hay fila.

    Satélite 1:1 de la tabla congelada, como ``ot_ciclo_vida``. El nombre de
    quien la escribió se guarda junto al id para que el listado no tenga que
    unirse a ``usuarios`` por cada fila.
    """

    __tablename__ = 'ot_nota_operativa'
    __table_args__ = (
        # trim() existe igual en PostgreSQL y en SQLite; btrim() no.
        db.CheckConstraint(
            'length(trim(texto)) > 0', name='ck_ot_nota_operativa_texto',
        ),
    )

    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        primary_key=True,
    )
    texto = db.Column(db.String(500), nullable=False)
    actualizado_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    actualizado_por_nombre = db.Column(db.String(160), nullable=True)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now
    )

    def to_dict(self):
        momento = self.fecha_actualizacion
        return {
            'texto': self.texto,
            'actualizada_por': self.actualizado_por_nombre,
            # Instante UTC explícito: la pantalla lo muestra en hora de Lima.
            'actualizada_en': (
                momento.replace(tzinfo=timezone.utc).isoformat().replace('+00:00', 'Z')
                if momento is not None else None
            ),
        }


class OTOrigen(db.Model):
    """De dónde viene la OT: cuándo se creó, qué documento la originó, qué prometió.

    Satélite 1:1 de la tabla congelada, como ``ot_ciclo_vida``. Una fila
    ausente significa «origen no registrado», que es lo que valía para todas
    las OT anteriores a esta tabla.

    ``comp_termino_original`` es inmutable a propósito: es la única fecha
    contra la que se puede medir el cumplimiento frente al cliente sin que una
    reprogramación lo mejore por decreto. El compromiso que sí se mueve vive
    aparte.
    """

    __tablename__ = 'ot_origen'
    __table_args__ = (
        db.Index('ix_ot_origen_doc_numero', 'doc_numero'),
    )

    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        primary_key=True,
    )
    fecha_creacion_ot = db.Column(db.DateTime, nullable=True)
    #: La fecha se dedujo de un rastro indirecto y es posterior a la real.
    #: Vale más la marca que el valor: un indicador calculado sobre una fecha
    #: estimada debe poder decir que lo es.
    fecha_creacion_estimada = db.Column(
        db.Boolean, nullable=False, default=False, server_default='false',
    )
    doc_tipo = db.Column(db.String(40), nullable=True)
    doc_numero = db.Column(db.String(80), nullable=True)
    doc_fecha_emision = db.Column(db.Date, nullable=True)
    comp_termino_original = db.Column(db.Date, nullable=True)
    #: La OT ya había sido reprogramada antes de que existiera esta tabla, así
    #: que lo copiado es el compromiso vigente y el original se perdió.
    comp_termino_incierto = db.Column(
        db.Boolean, nullable=False, default=False, server_default='false',
    )
    area_responsable = db.Column(db.String(60), nullable=True)
    lugar_entrega = db.Column(db.String(120), nullable=True)
    documento_id = db.Column(
        db.Integer,
        db.ForeignKey('documentos_seguimiento.id', ondelete='SET NULL'),
        nullable=True,
    )
    # --- 20260913_0045: el resto de lo que declara el documento ------------
    # Todo es transcripción documental, revisada por una persona antes de
    # guardarse. Ninguna columna de aquí mueve planificación, avance, estado ni
    # fechas reales: el término del documento y el término real coexisten.
    #: El cliente tal como lo escribe el documento. Nunca sustituye a
    #: ``catalogo_ot.cliente``, que es el cliente operativo.
    cliente_documental = db.Column(db.String(160), nullable=True)
    ruc_cliente = db.Column(db.String(20), nullable=True)
    doc_presupuesto = db.Column(db.String(60), nullable=True)
    doc_orden_compra = db.Column(db.String(80), nullable=True)
    cantidad = db.Column(db.Integer, nullable=True)
    suministro = db.Column(db.String(1000), nullable=True)
    doc_fecha_inicio = db.Column(db.Date, nullable=True)
    #: Alcance declarado. Tres estados: NULL es «el documento no lo dice»,
    #: que no es lo mismo que NO.
    alcance_tratamiento = db.Column(db.Boolean, nullable=True)
    alcance_accesorios = db.Column(db.Boolean, nullable=True)
    alcance_perneria = db.Column(db.Boolean, nullable=True)
    alcance_plantilla = db.Column(db.Boolean, nullable=True)
    alcance_pintura = db.Column(db.Boolean, nullable=True)
    alcance_sistema = db.Column(db.Boolean, nullable=True)
    alcance_montaje = db.Column(db.Boolean, nullable=True)
    alcance_transporte = db.Column(db.Boolean, nullable=True)
    #: NULL cuando el documento no lo informa; nunca cero.
    peso_acero_kg = db.Column(db.Numeric(12, 2), nullable=True)
    peso_perneria_kg = db.Column(db.Numeric(12, 2), nullable=True)
    documento_cargado_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    documento_cargado_por_nombre = db.Column(db.String(160), nullable=True)
    documento_cargado_en = db.Column(db.DateTime, nullable=True)
    #: Versión del analizador que propuso los datos confirmados.
    analizador_version = db.Column(db.String(10), nullable=True)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now,
    )

    def to_dict(self):
        return {
            'ot_id': self.ot_id,
            'fecha_creacion_ot': (
                self.fecha_creacion_ot.isoformat()
                if self.fecha_creacion_ot else None
            ),
            'fecha_creacion_estimada': bool(self.fecha_creacion_estimada),
            'doc_tipo': self.doc_tipo,
            'doc_numero': self.doc_numero,
            'doc_fecha_emision': (
                self.doc_fecha_emision.isoformat()
                if self.doc_fecha_emision else None
            ),
            'comp_termino_original': (
                self.comp_termino_original.isoformat()
                if self.comp_termino_original else None
            ),
            'comp_termino_incierto': bool(self.comp_termino_incierto),
            'area_responsable': self.area_responsable,
            'lugar_entrega': self.lugar_entrega,
            'documento_id': self.documento_id,
        }

    def documental_dict(self):
        """Los campos documentales ampliados (revisión 0045)."""
        def _day(value):
            return value.isoformat() if value else None

        def _kg(value):
            return float(value) if value is not None else None

        return {
            'cliente_documental': self.cliente_documental,
            'ruc_cliente': self.ruc_cliente,
            'doc_presupuesto': self.doc_presupuesto,
            'doc_orden_compra': self.doc_orden_compra,
            'cantidad': self.cantidad,
            'suministro': self.suministro,
            'doc_fecha_inicio': _day(self.doc_fecha_inicio),
            'doc_fecha_termino': _day(self.comp_termino_original),
            'caracteristicas': {
                nombre: getattr(self, f'alcance_{nombre}')
                for nombre in ALCANCE_DOCUMENTAL
            },
            'peso_acero_kg': _kg(self.peso_acero_kg),
            'peso_perneria_kg': _kg(self.peso_perneria_kg),
            'documento_cargado_por': self.documento_cargado_por_nombre,
            'documento_cargado_en': (
                self.documento_cargado_en.isoformat() + 'Z'
                if self.documento_cargado_en else None
            ),
            'analizador_version': self.analizador_version,
        }


#: Los indicadores de alcance del documento, en el orden en que los dibuja.
ALCANCE_DOCUMENTAL = (
    'tratamiento', 'accesorios', 'perneria', 'plantilla',
    'pintura', 'sistema', 'montaje', 'transporte',
)


class OTSubOT(db.Model):
    """Una fila de la tabla «Sub-OT» del documento de origen.

    Es transcripción documental: no crea componentes, rutas ni avance.
    """

    __tablename__ = 'ot_sub_ot'
    __table_args__ = (
        db.UniqueConstraint('ot_id', 'orden', name='uq_ot_sub_ot_orden'),
        db.CheckConstraint('orden >= 1', name='ck_ot_sub_ot_orden'),
        db.CheckConstraint(
            'cantidad IS NULL OR cantidad >= 0', name='ck_ot_sub_ot_cantidad',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
    )
    orden = db.Column(db.Integer, nullable=False)
    numero = db.Column(db.String(40), nullable=True)
    descripcion = db.Column(db.String(500), nullable=True)
    cantidad = db.Column(db.Integer, nullable=True)

    def to_dict(self):
        return {
            'numero': self.numero,
            'descripcion': self.descripcion,
            'cantidad': self.cantidad,
        }


# --- 20260928_0073: la Sub-OT conserva su identidad -------------------------
# Hasta la 0072 confirmar otra vez el documento borraba y recreaba las Sub-OT.
# Ahora se actualizan por identidad y, si algo del alcance operativo las
# referencia, se retiran en lugar de borrarse. Las columnas se agregan a la
# tabla sin mapearlas en ``OTSubOT`` para que una base anterior a la revisión
# siga leyéndose; ``OTSubOTEstado`` es la vista completa.
for _column in (
    db.Column(
        'estado', db.String(12), nullable=False, server_default='VIGENTE',
    ),
    db.Column('fecha_retiro', db.DateTime, nullable=True),
):
    OTSubOT.__table__.append_column(_column)
for _constraint in (
    db.CheckConstraint(
        "estado IN ('VIGENTE','RETIRADA')", name='ck_ot_sub_ot_estado',
    ),
    db.CheckConstraint(
        "(estado = 'VIGENTE' AND fecha_retiro IS NULL) OR "
        "(estado = 'RETIRADA' AND fecha_retiro IS NOT NULL)",
        name='ck_ot_sub_ot_retiro',
    ),
    # Destino de la clave compuesta de ``ot_alcances``: una Sub-OT sólo puede
    # prepararse dentro de su propia OT, y eso lo garantiza la base.
    db.UniqueConstraint('id', 'ot_id', name='uq_ot_sub_ot_id_ot'),
):
    OTSubOT.__table__.append_constraint(_constraint)


class OTSubOTEstado(db.Model):
    """``ot_sub_ot`` con su estado. Sólo con ``supports_ot_scope``."""

    __table__ = OTSubOT.__table__

    def to_dict(self):
        return {
            'id': self.id,
            'numero': self.numero,
            'descripcion': self.descripcion,
            'cantidad': self.cantidad,
        }


class OTDocumentoAnalisis(db.Model):
    """Un PDF analizado y todavía sin confirmar.

    Guarda el archivo y la propuesta mientras una persona la revisa. No es un
    documento de la OT: caduca, y al confirmarse el PDF pasa a Drive y a
    ``documentos_seguimiento`` y esta fila se borra.
    """

    __tablename__ = 'ot_documento_analisis'
    __table_args__ = (
        db.Index('ix_ot_documento_analisis_expira_en', 'expira_en'),
    )

    id = db.Column(db.String(36), primary_key=True)
    usuario_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='CASCADE'),
        nullable=False,
    )
    #: La OT existente contra la que se comparó, o NULL en el alta.
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=True,
    )
    nombre_archivo = db.Column(db.String(255), nullable=False)
    tamano = db.Column(db.Integer, nullable=False)
    sha256 = db.Column(db.String(64), nullable=False)
    contenido = db.Column(db.LargeBinary, nullable=False)
    estado = db.Column(db.String(20), nullable=False)
    resultado = db.Column(db.JSON, nullable=False)
    creado_en = db.Column(db.DateTime, nullable=False, default=utc_now)
    expira_en = db.Column(db.DateTime, nullable=False)


@event.listens_for(OTOrigen, 'before_update')
def _keep_the_original_commitment(_mapper, _connection, target):
    """El compromiso original y la fecha de creación no se reescriben.

    Es toda la razón de ser de esta tabla: si se pudieran corregir volveríamos
    a no poder demostrar contra qué fecha se midió el cumplimiento, y con una
    tabla más. El resto de columnas —documento, área, lugar de entrega— sí
    admiten corrección, porque son transcripción y una transcripción se puede
    hacer mal.
    """
    from sqlalchemy import inspect as sa_inspect

    state = sa_inspect(target)
    for column in ('comp_termino_original', 'fecha_creacion_ot'):
        history = state.attrs[column].history
        if history.has_changes() and history.deleted and history.deleted[0] is not None:
            raise ValueError(
                f'{column} es inmutable: registra el cambio como evento de '
                f'auditoría en lugar de sobrescribirla.'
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
        # Parcial: sirve a «¿esta OT está detenida ahora?», que es la consulta
        # caliente. El índice completo de arriba sirve a la otra, «lista todas
        # sus paradas por fecha». Lo creó la revisión 0020 y el modelo no lo
        # declaraba, así que create_all() construía una tabla sin él.
        db.Index(
            'ix_bloqueos_ot_activos', 'ot_id', db.text('fecha_bloqueo DESC'),
            postgresql_where=db.text('NOT resuelto'),
            sqlite_where=db.text('NOT resuelto'),
        ),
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
