from datetime import timedelta
from decimal import Decimal

from db_config import db
from sqlalchemy import event
from utils.schema_capabilities import get_schema_capabilities
from utils.clock import utc_now_naive


utc_now = utc_now_naive


def _decimal_value(value):
    """Convierte Numeric a un valor JSON estable sin perder los nulos."""
    if value is None:
        return None
    if isinstance(value, Decimal):
        return float(value)
    return value


class PackingList(db.Model):
    __tablename__ = 'packing_lists'
    __table_args__ = (
        db.UniqueConstraint(
            'ot_id',
            'orden',
            name='uq_packing_lists_ot_orden',
        ),
        db.CheckConstraint(
            'orden >= 0',
            name='ck_packing_lists_orden_nonnegative',
        ),
        db.CheckConstraint(
            'version >= 1',
            name='ck_packing_lists_version_positive',
        ),
        db.CheckConstraint(
            "estado IN ('BORRADOR','ACTIVO','ARCHIVADO')",
            name='ck_packing_lists_estado_v5',
        ),
        db.Index('ix_packing_lists_ot_orden', 'ot_id', 'orden'),
        db.Index('ix_packing_lists_archivado', 'archivado'),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
    )
    nombre = db.Column(db.String(150), nullable=False)
    site = db.Column(db.String(150), nullable=True)
    orden = db.Column(
        db.Integer,
        nullable=False,
        default=0,
        server_default='0',
    )
    version = db.Column(
        db.Integer,
        nullable=False,
        default=1,
        server_default='1',
    )
    # V5 expand: ``archivado`` sigue siendo la lectura legacy temporal.
    archivado = db.Column(
        db.Boolean,
        nullable=False,
        default=False,
        server_default='false',
    )
    fecha_archivado = db.Column(db.DateTime, nullable=True)
    fecha_inicio_real = db.Column(db.Date, nullable=True)
    fecha_termino_real = db.Column(db.Date, nullable=True)
    archivado_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    fecha_creacion = db.Column(
        db.DateTime,
        nullable=False,
        default=utc_now,
    )
    fecha_actualizacion = db.Column(
        db.DateTime,
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
    )

    componentes = db.relationship(
        'ComponenteOT',
        backref='packing_list',
        lazy=True,
        cascade='all, delete-orphan',
        passive_deletes=True,
    )
    revisiones = db.relationship(
        'PackingListRevision',
        back_populates='packing_list',
        lazy=True,
        cascade='save-update, merge',
    )

    def incrementar_version(self):
        """Marca la lista como modificada para detectar importaciones obsoletas."""
        self.version = max(int(self.version or 0), 0) + 1
        self.fecha_actualizacion = utc_now()

    def to_dict(self):
        payload = {
            'id': self.id,
            'ot_id': self.ot_id,
            'nombre': self.nombre,
            'site': self.site,
            'orden': self.orden,
            'version': self.version,
            'archivado': self.archivado,
            'fecha_inicio_real': (
                self.fecha_inicio_real.isoformat()
                if self.fecha_inicio_real
                else None
            ),
            'fecha_termino_real': (
                self.fecha_termino_real.isoformat()
                if self.fecha_termino_real
                else None
            ),
            'fecha_actualizacion': (
                self.fecha_actualizacion.isoformat()
                if self.fecha_actualizacion
                else None
            ),
        }
        if get_schema_capabilities().supports_v5_packing_list_revisions:
            v5_state = db.session.get(PackingListV5, self.id)
            payload['estado_v5'] = v5_state.estado if v5_state else None
        return payload


PackingList.__table__.append_column(db.Column(
    'estado', db.String(15), nullable=False, server_default='BORRADOR'
))


class PackingListV5(db.Model):
    """V5 view of a Packing List; never query it against a V4 schema."""

    __table__ = PackingList.__table__


class ComponenteOT(db.Model):
    __tablename__ = 'componentes_ot'
    __table_args__ = (
        db.CheckConstraint(
            'cantidad >= 0',
            name='ck_componentes_ot_cantidad_nonnegative',
        ),
        db.CheckConstraint(
            'hab_real IS NULL OR (hab_real >= 0 AND hab_real <= cantidad)',
            name='ck_componentes_ot_hab_range',
        ),
        db.CheckConstraint(
            'arm_real IS NULL OR (arm_real >= 0 AND arm_real <= cantidad)',
            name='ck_componentes_ot_arm_range',
        ),
        db.CheckConstraint(
            'sol_real IS NULL OR (sol_real >= 0 AND sol_real <= cantidad)',
            name='ck_componentes_ot_sol_range',
        ),
        db.CheckConstraint(
            'lim_real IS NULL OR (lim_real >= 0 AND lim_real <= cantidad)',
            name='ck_componentes_ot_lim_range',
        ),
        db.CheckConstraint(
            'lib_real IS NULL OR (lib_real >= 0 AND lib_real <= cantidad)',
            name='ck_componentes_ot_lib_range',
        ),
        db.CheckConstraint(
            'gal_real IS NULL OR (gal_real >= 0 AND gal_real <= cantidad)',
            name='ck_componentes_ot_gal_range',
        ),
        db.CheckConstraint(
            'are_real IS NULL OR (are_real >= 0 AND are_real <= cantidad)',
            name='ck_componentes_ot_are_range',
        ),
        db.CheckConstraint(
            'pin_real IS NULL OR (pin_real >= 0 AND pin_real <= cantidad)',
            name='ck_componentes_ot_pin_range',
        ),
        db.CheckConstraint(
            'des_real >= 0 AND des_real <= cantidad',
            name='ck_componentes_ot_des_range',
        ),
        db.CheckConstraint(
            'fecha_inicio_real IS NULL OR fecha_termino_real IS NULL OR '
            'fecha_termino_real >= fecha_inicio_real',
            name='ck_componentes_ot_periodo_real',
        ),
        db.Index('ix_componentes_ot_pl_id', 'pl_id'),
        db.Index('ix_componentes_ot_marca', 'marca'),
        db.Index(
            'ix_componentes_ot_categoria_estado',
            'categoria',
            'estado_suministro',
        ),
        db.Index(
            'ix_componentes_ot_periodo_real',
            'fecha_inicio_real',
            'fecha_termino_real',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    pl_id = db.Column(
        db.Integer,
        db.ForeignKey('packing_lists.id', ondelete='CASCADE'),
        nullable=False,
    )

    marca = db.Column(db.String(100), nullable=False)
    cantidad = db.Column(db.Integer, nullable=False)
    descripcion = db.Column(db.Text)
    longitud = db.Column(db.String(50))

    # V2: ficha técnica general del item. Los campos originales permanecen
    # durante la transición para que la pantalla productiva actual siga activa.
    categoria = db.Column(
        db.String(30),
        nullable=False,
        default='FABRICACION',
        server_default='FABRICACION',
    )
    subcategoria = db.Column(db.String(50), nullable=True)
    unidad = db.Column(
        db.String(20),
        nullable=False,
        default='UND',
        server_default='UND',
    )
    ubicacion = db.Column(db.String(255), nullable=True)
    perfil = db.Column(db.String(150), nullable=True)
    material = db.Column(db.String(150), nullable=True)
    longitud_mm = db.Column(db.Numeric(14, 3), nullable=True)
    area_unitaria_m2 = db.Column(db.Numeric(14, 4), nullable=True)
    area_total_m2 = db.Column(db.Numeric(14, 4), nullable=True)
    peso_unitario_kg = db.Column(db.Numeric(14, 4), nullable=True)
    peso_total_kg = db.Column(db.Numeric(14, 4), nullable=True)
    fila_origen = db.Column(db.Integer, nullable=True)
    ruta_id = db.Column(
        db.Integer,
        db.ForeignKey('rutas_produccion.id', ondelete='SET NULL'),
        nullable=True,
    )
    importacion_id = db.Column(
        db.Integer,
        db.ForeignKey('importaciones_packing_list.id', ondelete='SET NULL'),
        nullable=True,
    )

    tipo = db.Column(db.String(20), nullable=False, default='fabricacion')
    estado_suministro = db.Column(
        db.String(30),
        nullable=False,
        default='Pendiente',
    )
    operario = db.Column(db.String(500), nullable=False, default='')
    fecha_inicio_real = db.Column(db.Date, nullable=True)
    fecha_termino_real = db.Column(db.Date, nullable=True)
    # Compatibilidad temporal con reportes V1; las pantallas nuevas usan el
    # período explícito anterior.
    fecha_realizacion = db.Column(db.Date, nullable=True)

    # NULL significa "aún no registrado". La pertenencia a la ruta se guarda
    # por separado en AvanceElementoProceso.aplica, sin mezclarla con el valor.
    hab_real = db.Column(db.Integer, nullable=True, default=None)
    arm_real = db.Column(db.Integer, nullable=True, default=None)
    sol_real = db.Column(db.Integer, nullable=True, default=None)
    lim_real = db.Column(db.Integer, nullable=True, default=None)
    lib_real = db.Column(db.Integer, nullable=True, default=None)
    gal_real = db.Column(db.Integer, nullable=True, default=None)
    are_real = db.Column(db.Integer, nullable=True, default=None)
    pin_real = db.Column(db.Integer, nullable=True, default=None)
    des_real = db.Column(db.Integer, nullable=False, default=0)
    alerta = db.Column(db.Boolean, nullable=False, default=False)

    # La ruta es opcional. Cargarla con JOIN hacía que PostgreSQL intentara
    # bloquear también el lado nullable de la relación al usar FOR UPDATE.
    # selectin mantiene la carga por lotes sin contaminar el SELECT bloqueado.
    ruta = db.relationship('RutaProduccion', lazy='selectin')
    avances_proceso = db.relationship(
        'AvanceElementoProceso',
        backref='componente',
        lazy=True,
        cascade='all, delete-orphan',
        passive_deletes=True,
    )

    def to_dict(self):
        return {
            'id': self.id,
            'pl_id': self.pl_id,
            'marca': self.marca,
            'cantidad': self.cantidad,
            'descripcion': self.descripcion,
            'longitud': self.longitud,
            'categoria': self.categoria,
            'subcategoria': self.subcategoria,
            'unidad': self.unidad,
            'ubicacion': self.ubicacion,
            'perfil': self.perfil,
            'material': self.material,
            'longitud_mm': _decimal_value(self.longitud_mm),
            'area_unitaria_m2': _decimal_value(self.area_unitaria_m2),
            'area_total_m2': _decimal_value(self.area_total_m2),
            'peso_unitario_kg': _decimal_value(self.peso_unitario_kg),
            'peso_total_kg': _decimal_value(self.peso_total_kg),
            'fila_origen': self.fila_origen,
            'ruta_id': self.ruta_id,
            'ruta_codigo': self.ruta.codigo if self.ruta else None,
            'tipo': self.tipo,
            'estado_suministro': self.estado_suministro,
            'operario': self.operario,
            'fecha_realizacion': (
                self.fecha_realizacion.isoformat()
                if self.fecha_realizacion
                else None
            ),
            'fecha_inicio_real': (
                self.fecha_inicio_real.isoformat()
                if self.fecha_inicio_real
                else None
            ),
            'fecha_termino_real': (
                self.fecha_termino_real.isoformat()
                if self.fecha_termino_real
                else None
            ),
            'hab_real': self.hab_real,
            'arm_real': self.arm_real,
            'sol_real': self.sol_real,
            'lim_real': self.lim_real,
            'lib_real': self.lib_real,
            'gal_real': self.gal_real,
            'are_real': self.are_real,
            'pin_real': self.pin_real,
            'des_real': self.des_real,
            'alerta': self.alerta,
        }


for _column in (
    db.Column(
        'revision_item_id',
        db.Integer,
        db.ForeignKey('packing_list_revision_items.id', ondelete='RESTRICT'),
        nullable=True,
        unique=True,
    ),
    db.Column(
        'ruta_version_id',
        db.Integer,
        db.ForeignKey('ruta_versiones.id', ondelete='RESTRICT'),
        nullable=True,
    ),
):
    ComponenteOT.__table__.append_column(_column)


class ComponenteOTV5(db.Model):
    """V5 view of a component linked to its immutable technical line."""

    __table__ = ComponenteOT.__table__


class PersonalProduccion(db.Model):
    """Directorio único de personal disponible para asignaciones de planta."""

    __tablename__ = 'personal_produccion'
    __table_args__ = (
        db.UniqueConstraint(
            'nombre_clave',
            name='uq_personal_produccion_nombre_clave',
        ),
        db.Index('ix_personal_produccion_activo_nombre', 'activo', 'nombre'),
        db.Index(
            'uq_personal_produccion_codigo', 'codigo_trabajador', unique=True,
        ),
        db.CheckConstraint(
            'jornal_actual IS NULL OR jornal_actual >= 0',
            name='ck_personal_jornal_nonnegative',
        ),
        db.CheckConstraint(
            'horas_base_jornal IS NULL OR horas_base_jornal > 0',
            name='ck_personal_base_positive',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    nombre = db.Column(db.String(120), nullable=False)
    nombre_clave = db.Column(db.String(160), nullable=False)
    #: Clave de negocio estable del trabajador —la que ya usa el tareo en
    #: planta—. Es nula mientras el directorio termina de completarse: el
    #: nombre normalizado no sirve como clave por homónimos y tildes.
    codigo_trabajador = db.Column(db.String(20), nullable=True)
    documento_identidad = db.Column(db.String(20), nullable=True)
    #: Línea a la que pertenece la persona (TELECOM, GRATING). No condiciona a
    #: qué OT puede imputar horas: alguien de una línea puede apoyar a la otra,
    #: y el reporte necesita poder decirlo.
    linea = db.Column(db.String(30), nullable=True)
    activo = db.Column(
        db.Boolean,
        nullable=False,
        default=True,
        server_default='true',
    )
    puesto_principal_id = db.Column(
        db.Integer,
        db.ForeignKey('puestos_produccion.id', ondelete='RESTRICT'),
        nullable=True,
    )
    # These values are deliberately personnel configuration, not payroll.
    # Tareo stores its own immutable monetary snapshot when it is recorded.
    jornal_actual = db.Column(db.Numeric(14, 2), nullable=True)
    horas_base_jornal = db.Column(db.Numeric(8, 3), nullable=True)
    fecha_creacion = db.Column(
        db.DateTime,
        nullable=False,
        default=utc_now,
    )
    fecha_actualizacion = db.Column(
        db.DateTime,
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
    )
    asignaciones_proceso = db.relationship(
        'AsignacionPersonalProceso',
        back_populates='personal',
        lazy=True,
        passive_deletes=True,
    )
    puesto_principal = db.relationship(
        'PuestoProduccion', foreign_keys=[puesto_principal_id], lazy='joined'
    )
    puestos_secundarios = db.relationship(
        'PuestoProduccion',
        secondary='personal_puestos_produccion',
        lazy='select',
    )

    def to_dict(self, *, include_cost=False):
        payload = {
            'id': self.id,
            'nombre': self.nombre,
            'codigo_trabajador': self.codigo_trabajador,
            'documento_identidad': self.documento_identidad,
            'linea': self.linea,
            'activo': self.activo,
            'puesto_principal': (
                self.puesto_principal.to_dict() if self.puesto_principal else None
            ),
            'puestos_secundarios': [
                puesto.to_dict() for puesto in self.puestos_secundarios
            ],
        }
        if include_cost:
            payload.update({
                'jornal_actual': _decimal_string(self.jornal_actual, 2),
                'horas_base_jornal': _decimal_string(self.horas_base_jornal, 3),
            })
        return payload


def _decimal_string(value, places):
    """Serialize money and labor quantities without JSON float conversion."""
    if value is None:
        return None
    quantizer = Decimal('1').scaleb(-places)
    return format(Decimal(value).quantize(quantizer), f'.{places}f')


personal_puestos_produccion = db.Table(
    'personal_puestos_produccion',
    db.Column(
        'personal_id', db.Integer,
        db.ForeignKey('personal_produccion.id', ondelete='CASCADE'),
        primary_key=True,
    ),
    db.Column(
        'puesto_id', db.Integer,
        db.ForeignKey('puestos_produccion.id', ondelete='RESTRICT'),
        primary_key=True,
    ),
)


class PuestoProduccion(db.Model):
    """Extensible personnel-position catalog, intentionally separate from processes."""

    __tablename__ = 'puestos_produccion'
    __table_args__ = (
        db.UniqueConstraint('codigo', name='uq_puestos_produccion_codigo'),
        db.Index('ix_puestos_produccion_activo_nombre', 'activo', 'nombre'),
    )

    id = db.Column(db.Integer, primary_key=True)
    codigo = db.Column(db.String(40), nullable=False)
    nombre = db.Column(db.String(100), nullable=False)
    activo = db.Column(
        db.Boolean, nullable=False, default=True, server_default='true'
    )
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now
    )

    def to_dict(self):
        return {
            'id': self.id,
            'codigo': self.codigo,
            'nombre': self.nombre,
            'activo': self.activo,
        }


class BitacoraOT(db.Model):
    __tablename__ = 'bitacora_ot'
    __table_args__ = (
        db.Index('ix_bitacora_ot_ot_fecha', 'ot_id', 'fecha_creacion'),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
    )
    usuario_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    # Snapshot histórico: el nombre que tenía el autor al publicar. No se
    # deriva de ``usuarios`` al leer, porque renombrar o crear una cuenta no
    # debe reescribir quién firmó un mensaje anterior.
    usuario_nombre = db.Column(db.String(100))
    mensaje = db.Column(db.Text, nullable=False)
    tipo = db.Column(db.String(50), nullable=False, default='manual')
    fecha_creacion = db.Column(
        db.DateTime,
        nullable=False,
        default=utc_now,
    )

    def to_dict(self):
        fecha_local = (
            self.fecha_creacion - timedelta(hours=5)
            if self.fecha_creacion
            else None
        )
        return {
            'id': self.id,
            'ot_id': self.ot_id,
            'usuario_id': self.usuario_id,
            'usuario_nombre': self.usuario_nombre,
            'mensaje': self.mensaje,
            'tipo': self.tipo,
            'fecha': (
                fecha_local.strftime('%d/%m/%Y %I:%M %p')
                if fecha_local
                else '-'
            ),
            # Instante exacto en UTC para quien formatea en el navegador: el
            # texto «dd/mm/aaaa» de arriba se leía como mes/día (01/12 → 12 ene.).
            'fecha_creacion': (
                self.fecha_creacion.isoformat() + 'Z'
                if self.fecha_creacion
                else None
            ),
        }


class MovimientoAlmacen(db.Model):
    """Historial auditable de cambios de abastecimiento por componente."""

    __tablename__ = 'movimientos_almacen'
    __table_args__ = (
        db.Index(
            'ix_movimientos_almacen_ot_fecha',
            'ot_id',
            'fecha_creacion',
        ),
        db.Index(
            'ix_movimientos_almacen_componente_fecha',
            'componente_id',
            'fecha_creacion',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    componente_id = db.Column(
        db.Integer,
        db.ForeignKey('componentes_ot.id', ondelete='SET NULL'),
        nullable=True,
    )
    packing_list_id = db.Column(
        db.Integer,
        db.ForeignKey('packing_lists.id', ondelete='SET NULL'),
        nullable=True,
    )
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
    )
    codigo = db.Column(db.String(100), nullable=False)
    descripcion = db.Column(db.Text, nullable=True)
    cantidad = db.Column(db.Numeric(14, 3), nullable=False, default=0)
    unidad = db.Column(db.String(20), nullable=False, default='UND')
    estado_anterior = db.Column(db.String(30), nullable=False)
    estado_nuevo = db.Column(db.String(30), nullable=False)
    usuario_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    usuario_nombre = db.Column(db.String(100), nullable=True)
    fecha_creacion = db.Column(
        db.DateTime,
        nullable=False,
        default=utc_now,
    )


class FotoSeguimiento(db.Model):
    __tablename__ = 'fotos_seguimiento'
    __table_args__ = (
        db.UniqueConstraint(
            'ot_id',
            'drive_file_id',
            name='uq_fotos_seguimiento_ot_drive',
        ),
        db.CheckConstraint(
            'orden >= 0',
            name='ck_fotos_seguimiento_orden_nonnegative',
        ),
        db.Index('ix_fotos_seguimiento_ot_orden', 'ot_id', 'orden'),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
    )
    drive_file_id = db.Column(db.String(150), nullable=False)
    nombre = db.Column(db.String(255), nullable=False)
    orden = db.Column(db.Integer, nullable=False, default=0)
    actualizado_por_id = db.Column(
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

    def to_dict(self):
        return {
            'id': self.id,
            'drive_file_id': self.drive_file_id,
            'name': self.nombre,
            'order': self.orden,
        }


FotoSeguimiento.__table__.append_column(db.Column(
    # Fecha de captura EXIF leída de Drive al publicar. Vive en el mapper
    # aditivo inferior para que un despliegue previo a 0029 siga leyendo las
    # fotografías sin seleccionar una columna que todavía no existe.
    'fecha_captura',
    db.DateTime,
    nullable=True,
    info={'pending_revision': '20260908_0029'},
))


class FotoSeguimientoCaptura(db.Model):
    """Vista 0029 de una fotografía publicada con su fecha de captura."""

    __table__ = FotoSeguimiento.__table__

    #: Mismo payload que el mapper previo; sólo cambian las columnas legibles.
    to_dict = FotoSeguimiento.to_dict


FotoSeguimiento.__table__.append_column(db.Column(
    'origen_captura', db.String(24), nullable=True,
    info={'pending_revision': '20260930_0076'},
))


class FotoSeguimientoOrigen(db.Model):
    """0076 view: a capture instant includes its provenance."""
    __table__ = FotoSeguimiento.__table__
    to_dict = FotoSeguimiento.to_dict


class ProcesoProduccion(db.Model):
    """Catálogo extensible de procesos productivos de la V2."""

    __tablename__ = 'procesos_produccion'
    __table_args__ = (
        db.CheckConstraint('orden >= 0', name='ck_procesos_produccion_orden'),
        db.CheckConstraint(
            'peso_default >= 0 AND peso_default <= 100',
            name='ck_procesos_produccion_peso',
        ),
        db.Index('ix_procesos_produccion_activo_orden', 'activo', 'orden'),
    )

    id = db.Column(db.Integer, primary_key=True)
    codigo = db.Column(db.String(20), unique=True, nullable=False)
    nombre = db.Column(db.String(80), nullable=False)
    descripcion = db.Column(db.Text, nullable=True)
    orden = db.Column(db.Integer, nullable=False, default=0, server_default='0')
    peso_default = db.Column(
        db.Numeric(5, 2),
        nullable=False,
        default=0,
        server_default='0',
    )
    controla_cantidad = db.Column(
        db.Boolean,
        nullable=False,
        default=True,
        server_default='true',
    )
    activo = db.Column(
        db.Boolean,
        nullable=False,
        default=True,
        server_default='true',
    )
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(
        db.DateTime,
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
    )

    def to_dict(self):
        return {
            'id': self.id,
            'codigo': self.codigo,
            'nombre': self.nombre,
            'orden': self.orden,
            'peso_default': _decimal_value(self.peso_default),
            'controla_cantidad': self.controla_cantidad,
            'activo': self.activo,
        }


ProcesoProduccion.__table__.append_column(db.Column(
    'cuenta_avance_fisico',
    db.Boolean,
    nullable=False,
    default=True,
    server_default='true',
))


class ProcesoProduccionV5(db.Model):
    """V5 view exposing physical-progress participation."""

    __table__ = ProcesoProduccion.__table__


class RutaProduccion(db.Model):
    """Ruta de fabricación; las rutas manuales V2 pertenecen a una sola OT."""

    __tablename__ = 'rutas_produccion'
    __table_args__ = (
        db.Index('ix_rutas_produccion_activo_nombre', 'activo', 'nombre'),
    )

    id = db.Column(db.Integer, primary_key=True)
    codigo = db.Column(db.String(40), unique=True, nullable=False)
    nombre = db.Column(db.String(100), nullable=False)
    descripcion = db.Column(db.Text, nullable=True)
    activo = db.Column(
        db.Boolean,
        nullable=False,
        default=True,
        server_default='true',
    )
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(
        db.DateTime,
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
    )
    procesos = db.relationship(
        'RutaProceso',
        backref='ruta',
        lazy=True,
        cascade='all, delete-orphan',
        passive_deletes=True,
        order_by='RutaProceso.orden',
    )

    def to_dict(self, include_processes=False):
        payload = {
            'id': self.id,
            'codigo': self.codigo,
            'nombre': self.nombre,
            'descripcion': self.descripcion,
            'activo': self.activo,
        }
        if include_processes:
            payload['procesos'] = [step.to_dict() for step in self.procesos]
        return payload


RutaProduccion.__table__.append_column(db.Column(
    # NULL conserva rutas globales heredadas. Este campo vive en el mapper
    # aditivo inferior para que un despliegue previo a 0028 aún pueda leer la
    # ruta V4 sin seleccionar una columna que todavía no existe.
    'ot_id',
    db.Integer,
    db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'),
    nullable=True,
))

# La revision 0028 impone la unicidad con un indice unico, no con una
# restriccion. Declararlo con su nombre real hace que modelo y base digan lo
# mismo; `unique=True` en la columna pedia una restriccion sin nombre, que es
# la misma garantia descrita de otra forma.
db.Index(
    'uq_rutas_produccion_ot',
    RutaProduccion.__table__.c.ot_id,
    unique=True,
)


class RutaProduccionOT(db.Model):
    """Vista 0028 de una ruta que puede pertenecer a una OT."""

    __table__ = RutaProduccion.__table__


class RutaProceso(db.Model):
    __tablename__ = 'ruta_procesos'
    __table_args__ = (
        db.UniqueConstraint(
            'ruta_id', 'proceso_id', name='uq_ruta_procesos_ruta_proceso'
        ),
        db.UniqueConstraint('ruta_id', 'orden', name='uq_ruta_procesos_orden'),
        db.CheckConstraint('orden >= 0', name='ck_ruta_procesos_orden'),
        db.CheckConstraint(
            'peso IS NULL OR (peso >= 0 AND peso <= 100)',
            name='ck_ruta_procesos_peso',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    ruta_id = db.Column(
        db.Integer,
        db.ForeignKey('rutas_produccion.id', ondelete='CASCADE'),
        nullable=False,
    )
    proceso_id = db.Column(
        db.Integer,
        db.ForeignKey('procesos_produccion.id', ondelete='RESTRICT'),
        nullable=False,
    )
    orden = db.Column(db.Integer, nullable=False)
    obligatorio = db.Column(
        db.Boolean,
        nullable=False,
        default=True,
        server_default='true',
    )
    peso = db.Column(db.Numeric(5, 2), nullable=True)
    proceso = db.relationship('ProcesoProduccion', lazy='joined')

    def to_dict(self):
        return {
            'id': self.id,
            'orden': self.orden,
            'obligatorio': self.obligatorio,
            'peso': _decimal_value(self.peso),
            'proceso': self.proceso.to_dict(),
        }


class RutaVersion(db.Model):
    """Immutable published configuration of a production route."""

    __tablename__ = 'ruta_versiones'
    __table_args__ = (
        db.UniqueConstraint(
            'ruta_id', 'numero_version', name='uq_ruta_version_numero'
        ),
        db.CheckConstraint(
            "estado IN ('BORRADOR','PUBLICADA','RETIRADA')",
            name='ck_ruta_versiones_estado',
        ),
        db.CheckConstraint(
            'numero_version >= 1', name='ck_ruta_versiones_numero'
        ),
        db.CheckConstraint(
            "estado <> 'PUBLICADA' OR fecha_publicacion IS NOT NULL",
            name='ck_ruta_versiones_publicacion',
        ),
        db.CheckConstraint(
            "NOT es_actual OR estado = 'PUBLICADA'",
            name='ck_ruta_versiones_actual_publicada',
        ),
        db.Index(
            'uq_ruta_version_actual',
            'ruta_id',
            unique=True,
            sqlite_where=db.text('es_actual = 1'),
            postgresql_where=db.text('es_actual'),
        ),
        db.Index('ix_ruta_versiones_ruta_estado', 'ruta_id', 'estado'),
    )

    id = db.Column(db.Integer, primary_key=True)
    ruta_id = db.Column(
        db.Integer,
        db.ForeignKey('rutas_produccion.id', ondelete='RESTRICT'),
        nullable=False,
    )
    numero_version = db.Column(db.Integer, nullable=False)
    estado = db.Column(db.String(12), nullable=False, default='BORRADOR')
    es_actual = db.Column(db.Boolean, nullable=False, default=False)
    notas = db.Column(db.Text, nullable=True)
    publicada_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    fecha_publicacion = db.Column(db.DateTime(timezone=True), nullable=True)
    fecha_creacion = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utc_now
    )

    ruta = db.relationship('RutaProduccion', lazy='joined')
    pasos = db.relationship(
        'RutaVersionProceso',
        back_populates='version',
        order_by='RutaVersionProceso.orden',
        cascade='all, delete-orphan',
        passive_deletes=True,
    )


class RutaVersionProceso(db.Model):
    """Frozen process step belonging to one route version."""

    __tablename__ = 'ruta_version_procesos'
    __table_args__ = (
        db.UniqueConstraint(
            'ruta_version_id', 'proceso_id', name='uq_ruta_version_proceso'
        ),
        db.UniqueConstraint(
            'ruta_version_id', 'orden', name='uq_ruta_version_orden'
        ),
        db.CheckConstraint(
            'orden >= 0', name='ck_ruta_version_proceso_orden'
        ),
        db.CheckConstraint(
            'peso IS NULL OR (peso >= 0 AND peso <= 100)',
            name='ck_ruta_version_proceso_peso',
        ),
        db.Index(
            'ix_ruta_version_procesos_version_orden',
            'ruta_version_id',
            'orden',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    ruta_version_id = db.Column(
        db.Integer,
        db.ForeignKey('ruta_versiones.id', ondelete='CASCADE'),
        nullable=False,
    )
    proceso_id = db.Column(
        db.Integer,
        db.ForeignKey('procesos_produccion.id', ondelete='RESTRICT'),
        nullable=False,
    )
    orden = db.Column(db.Integer, nullable=False)
    obligatorio = db.Column(db.Boolean, nullable=False, default=True)
    peso = db.Column(db.Numeric(5, 2), nullable=True)

    version = db.relationship('RutaVersion', back_populates='pasos')
    proceso = db.relationship('ProcesoProduccionV5', lazy='joined')


class ImportacionPackingList(db.Model):
    """Trazabilidad de cada reemplazo proveniente de un libro Excel."""

    __tablename__ = 'importaciones_packing_list'
    __table_args__ = (
        db.Index(
            'ix_importaciones_packing_list_pl_fecha',
            'pl_id',
            'fecha_creacion',
        ),
        db.CheckConstraint(
            "estado IN ('CANDIDATA','VALIDADA','RECHAZADA','CONFIRMADA','FALLIDA')",
            name='ck_importaciones_packing_list_estado_v5',
        ),
        db.CheckConstraint(
            "estado NOT IN ('RECHAZADA','CONFIRMADA','FALLIDA') "
            "OR fecha_resolucion IS NOT NULL",
            name='ck_importaciones_packing_list_resolucion_v5',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    pl_id = db.Column(
        db.Integer,
        db.ForeignKey('packing_lists.id', ondelete='CASCADE'),
        nullable=False,
    )
    archivo = db.Column(db.String(255), nullable=True)
    hoja = db.Column(db.String(100), nullable=True)
    ot_detectada = db.Column(db.String(50), nullable=True)
    cantidad_items = db.Column(db.Integer, nullable=False, default=0)
    advertencias = db.Column(db.JSON, nullable=False, default=list)
    creado_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)


for _column in (
    db.Column('estado', db.String(15), nullable=False, server_default='CANDIDATA'),
    db.Column('site_detectado', db.String(150), nullable=True),
    db.Column('checksum', db.String(128), nullable=True),
    db.Column('payload_normalizado', db.JSON, nullable=True),
    db.Column('motivo_rechazo', db.Text, nullable=True),
    db.Column('fecha_resolucion', db.DateTime, nullable=True),
):
    ImportacionPackingList.__table__.append_column(_column)


class ImportacionPackingListV5(db.Model):
    """V5 view of import candidate/resolution metadata."""

    __table__ = ImportacionPackingList.__table__


class PackingListRevision(db.Model):
    __tablename__ = 'packing_list_revisions'
    __table_args__ = (
        db.UniqueConstraint(
            'pl_id', 'numero_revision', name='uq_packing_list_revision_numero'
        ),
        db.CheckConstraint(
            "origen_revision IN ('IMPORTACION','MIGRACION','MANUAL')",
            name='ck_packing_list_revision_origen',
        ),
        db.CheckConstraint(
            'numero_revision >= 1', name='ck_packing_list_revision_numero'
        ),
        db.CheckConstraint(
            "estado IN ('ACTIVA','SUPERADA')",
            name='ck_packing_list_revision_estado',
        ),
        db.CheckConstraint(
            "(origen_revision = 'IMPORTACION' AND importacion_id IS NOT NULL) OR "
            "origen_revision IN ('MIGRACION','MANUAL')",
            name='ck_packing_list_revision_importacion',
        ),
        db.Index(
            'uq_pl_revision_activa',
            'pl_id',
            unique=True,
            sqlite_where=db.text("estado = 'ACTIVA'"),
            postgresql_where=db.text("estado = 'ACTIVA'"),
        ),
        db.Index('ix_packing_list_revisions_pl_estado', 'pl_id', 'estado'),
    )

    id = db.Column(db.Integer, primary_key=True)
    pl_id = db.Column(
        db.Integer,
        db.ForeignKey('packing_lists.id', ondelete='RESTRICT'),
        nullable=False,
    )
    importacion_id = db.Column(
        db.Integer,
        db.ForeignKey('importaciones_packing_list.id', ondelete='RESTRICT'),
        nullable=True,
        unique=True,
    )
    origen_revision = db.Column(db.String(12), nullable=False)
    numero_revision = db.Column(db.Integer, nullable=False)
    estado = db.Column(db.String(12), nullable=False)
    confirmada_por_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL')
    )
    confirmada_por_nombre = db.Column(db.String(160), nullable=True)
    fecha_confirmacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    superada_por_revision_id = db.Column(
        db.Integer,
        db.ForeignKey('packing_list_revisions.id', ondelete='RESTRICT'),
        nullable=True,
    )
    metadata_json = db.Column(db.JSON, nullable=False, default=dict)

    packing_list = db.relationship('PackingList', back_populates='revisiones')
    items = db.relationship(
        'PackingListRevisionItem',
        back_populates='revision',
        lazy=True,
        cascade='save-update, merge',
    )


class PackingListRevisionItem(db.Model):
    __tablename__ = 'packing_list_revision_items'
    __table_args__ = (
        db.UniqueConstraint(
            'revision_id', 'linea_numero', name='uq_revision_item_linea'
        ),
        db.UniqueConstraint(
            'revision_id', 'clave_origen', name='uq_revision_item_clave_origen'
        ),
        db.CheckConstraint('linea_numero >= 1', name='ck_revision_item_linea'),
        db.CheckConstraint(
            'fila_origen IS NULL OR fila_origen >= 0',
            name='ck_revision_item_fila_origen',
        ),
        db.CheckConstraint('cantidad >= 0', name='ck_revision_item_cantidad'),
        # Los crea la revisión 0021. Sin declararlos aquí, el create_all() de
        # las pruebas construye una tabla más débil que la real y una prueba
        # puede insertar un peso negativo que producción rechazaría.
        db.CheckConstraint(
            'peso_unitario_kg IS NULL OR peso_unitario_kg >= 0',
            name='ck_revision_item_peso_unitario',
        ),
        db.CheckConstraint(
            'peso_total_kg IS NULL OR peso_total_kg >= 0',
            name='ck_revision_item_peso_total',
        ),
        db.CheckConstraint(
            "categoria IN ('FABRICACION','PERNERIA','SUMINISTRO','OTRO')",
            name='ck_revision_item_categoria',
        ),
        db.CheckConstraint(
            "NOT gestionable_almacen OR categoria IN ('PERNERIA','SUMINISTRO')",
            name='ck_revision_item_gestionable_almacen',
        ),
        db.Index('ix_revision_items_categoria', 'revision_id', 'categoria'),
        db.Index('ix_revision_items_marca', 'marca'),
    )

    id = db.Column(db.Integer, primary_key=True)
    revision_id = db.Column(
        db.Integer,
        db.ForeignKey('packing_list_revisions.id', ondelete='RESTRICT'),
        nullable=False,
    )
    linea_numero = db.Column(db.Integer, nullable=False)
    fila_origen = db.Column(db.Integer, nullable=True)
    clave_origen = db.Column(db.String(160), nullable=True)
    marca = db.Column(db.String(100), nullable=False)
    cantidad = db.Column(db.Numeric(14, 3), nullable=False)
    descripcion = db.Column(db.Text, nullable=True)
    categoria = db.Column(db.String(20), nullable=False)
    subcategoria = db.Column(db.String(80), nullable=True)
    gestionable_almacen = db.Column(db.Boolean, nullable=False, default=False)
    unidad = db.Column(db.String(20), nullable=False, default='UND')
    ubicacion_referencia = db.Column(db.String(255), nullable=True)
    perfil = db.Column(db.String(150), nullable=True)
    material = db.Column(db.String(150), nullable=True)
    longitud_mm = db.Column(db.Numeric(14, 3), nullable=True)
    area_unitaria_m2 = db.Column(db.Numeric(14, 4), nullable=True)
    area_total_m2 = db.Column(db.Numeric(14, 4), nullable=True)
    peso_unitario_kg = db.Column(db.Numeric(14, 4), nullable=True)
    peso_total_kg = db.Column(db.Numeric(14, 4), nullable=True)
    metadata_json = db.Column(db.JSON, nullable=False, default=dict)

    revision = db.relationship('PackingListRevision', back_populates='items')
    componente = db.relationship(
        'ComponenteOT',
        backref='revision_item',
        uselist=False,
    )


class AvanceElementoProceso(db.Model):
    """Estado normalizado de un proceso para un elemento de fabricación."""

    __tablename__ = 'avance_elemento_proceso'
    __table_args__ = (
        db.UniqueConstraint(
            'componente_id',
            'proceso_id',
            name='uq_avance_elemento_proceso',
        ),
        db.CheckConstraint('orden >= 0', name='ck_avance_elemento_orden'),
        db.CheckConstraint(
            'cantidad_completada IS NULL OR cantidad_completada >= 0',
            name='ck_avance_elemento_cantidad',
        ),
        db.Index(
            'ix_avance_elemento_componente_orden',
            'componente_id',
            'orden',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    componente_id = db.Column(
        db.Integer,
        db.ForeignKey('componentes_ot.id', ondelete='CASCADE'),
        nullable=False,
    )
    proceso_id = db.Column(
        db.Integer,
        db.ForeignKey('procesos_produccion.id', ondelete='RESTRICT'),
        nullable=False,
    )
    orden = db.Column(db.Integer, nullable=False)
    aplica = db.Column(
        db.Boolean,
        nullable=False,
        default=False,
        server_default='false',
    )
    cantidad_completada = db.Column(
        db.Integer,
        nullable=True,
        default=None,
    )
    fecha_inicio = db.Column(db.Date, nullable=True)
    fecha_fin = db.Column(db.Date, nullable=True)
    actualizado_por_id = db.Column(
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
    proceso = db.relationship('ProcesoProduccion', lazy='joined')
    asignaciones_personal = db.relationship(
        'AsignacionPersonalProceso',
        back_populates='avance',
        lazy=True,
        cascade='all, delete-orphan',
        passive_deletes=True,
    )

    def to_dict(self):
        return {
            'id': self.id,
            'proceso': self.proceso.to_dict(),
            'orden': self.orden,
            'aplica': self.aplica,
            'cantidad_completada': self.cantidad_completada,
            'fecha_inicio': (
                self.fecha_inicio.isoformat() if self.fecha_inicio else None
            ),
            'fecha_fin': self.fecha_fin.isoformat() if self.fecha_fin else None,
            'fecha_actualizacion': (
                self.fecha_actualizacion.isoformat()
                if self.fecha_actualizacion
                else None
            ),
            'personal': [
                assignment.personal.to_dict()
                for assignment in self.asignaciones_personal
                if assignment.personal is not None
            ],
        }


for _column in (
    db.Column(
        'ruta_version_proceso_id',
        db.Integer,
        db.ForeignKey('ruta_version_procesos.id', ondelete='RESTRICT'),
        nullable=True,
    ),
    db.Column(
        'estado',
        db.String(16),
        nullable=False,
        default='PENDIENTE',
        server_default='PENDIENTE',
    ),
    # De dónde sale `fecha_inicio`/`fecha_fin`: DECLARADA cuando alguien
    # indicó el día, ASUMIDA cuando la interfaz ofreció hoy y se aceptó,
    # DERIVADA cuando la puso un evento de ejecución desde su instante.
    # NULL en todo lo anterior a la columna: su origen es desconocido, y
    # etiquetarlo sería inventar una precisión que no existe.
    db.Column('origen_fecha', db.String(12), nullable=True),
):
    AvanceElementoProceso.__table__.append_column(_column)

# Restricción de la revisión 0024 sobre una columna recién añadida. Se declara
# aquí, y no en ``__table_args__``, porque la columna a la que se refiere no
# existe todavía cuando se evalúa la clase.
AvanceElementoProceso.__table__.append_constraint(db.CheckConstraint(
    "estado IN ('PENDIENTE','LISTO','EN_EJECUCION','PAUSADO',"
    "'BLOQUEADO','COMPLETADO','OMITIDO')",
    name='ck_avance_estado_v5',
))

# ``ck_avance_omitido_v5`` —«aplica OR estado = 'OMITIDO'»— existe en la base
# desde la 0024 y los datos reales lo cumplen: 849 filas no aplicables, todas
# OMITIDO. Aun así NO se declara aquí, y la razón es de diseño, no un descuido.
#
# Este modelo sirve a los dos esquemas. La rama V4 de
# ``produccion_controller`` crea la fila sin tocar ``estado`` —la columna ni
# siquiera está mapeada en la clase base— y deja que aplique el server_default
# 'PENDIENTE'. Con la restricción declarada, ``create_all()` la impondría
# también sobre ese camino degradado y rompería 68 pruebas que ejercen
# justamente la compatibilidad V4.
#
# La restricción es correcta donde importa: la base real la impone y el camino
# V5 escribe 'OMITIDO' explícitamente.


class AvanceElementoProcesoV5(db.Model):
    """V5 execution view tied to a frozen route step."""

    __table__ = AvanceElementoProceso.__table__


class AsignacionPersonalProceso(db.Model):
    """Vincula personal con el avance concreto de una pieza y proceso."""

    __tablename__ = 'asignaciones_personal_proceso'
    __table_args__ = (
        db.Index(
            'ix_asignaciones_personal_personal_avance',
            'personal_id',
            'avance_id',
        ),
        db.Index(
            'ix_asignaciones_personal_avance',
            'avance_id',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    avance_id = db.Column(
        db.Integer,
        db.ForeignKey('avance_elemento_proceso.id', ondelete='CASCADE'),
        nullable=False,
    )
    personal_id = db.Column(
        db.Integer,
        db.ForeignKey('personal_produccion.id', ondelete='RESTRICT'),
        nullable=False,
    )
    asignado_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    fecha_creacion = db.Column(
        db.DateTime,
        nullable=False,
        default=utc_now,
    )
    fecha_actualizacion = db.Column(
        db.DateTime,
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
    )

    avance = db.relationship(
        'AvanceElementoProceso',
        back_populates='asignaciones_personal',
        lazy='joined',
    )
    personal = db.relationship(
        'PersonalProduccion',
        back_populates='asignaciones_proceso',
        lazy='joined',
    )


for _column in (
    db.Column(
        'rol_trabajo',
        db.String(12),
        nullable=False,
        default='RESPONSABLE',
        server_default='RESPONSABLE',
    ),
    db.Column(
        'estado',
        db.String(12),
        nullable=False,
        default='ACTIVA',
        server_default='ACTIVA',
    ),
    db.Column('vigente_desde', db.DateTime(timezone=True), nullable=True),
    db.Column('vigente_hasta', db.DateTime(timezone=True), nullable=True),
):
    AsignacionPersonalProceso.__table__.append_column(_column)

for _constraint in (
    db.CheckConstraint(
        "rol_trabajo IN ('RESPONSABLE','APOYO')", name='ck_asignacion_rol_trabajo',
    ),
    db.CheckConstraint(
        "estado IN ('PENDIENTE','ACTIVA','COMPLETADA','CANCELADA')",
        name='ck_asignacion_estado_v5',
    ),
    db.CheckConstraint(
        'vigente_hasta IS NULL OR vigente_desde IS NULL '
        'OR vigente_hasta >= vigente_desde',
        name='ck_asignacion_vigencia',
    ),
):
    AsignacionPersonalProceso.__table__.append_constraint(_constraint)

db.Index(
    'uq_asignacion_personal_activa_v5',
    AsignacionPersonalProceso.__table__.c.avance_id,
    AsignacionPersonalProceso.__table__.c.personal_id,
    unique=True,
    sqlite_where=db.text("estado IN ('PENDIENTE','ACTIVA')"),
    postgresql_where=db.text("estado IN ('PENDIENTE','ACTIVA')"),
)


class AsignacionPersonalProcesoV5(db.Model):
    """V5 responsibility view; assignment is not evidence of work."""

    __table__ = AsignacionPersonalProceso.__table__


class RegistroTareoProduccion(db.Model):
    """Validated labor allocated to one concrete component-process progress row.

    This is not an assignment and must never be inferred from a work session.
    Monetary values are snapshots so later personnel configuration changes cannot
    rewrite already allocated production cost.
    """

    __tablename__ = 'registros_tareo_produccion'
    __table_args__ = (
        db.CheckConstraint('horas_trabajadas > 0', name='ck_tareo_horas_positive'),
        db.CheckConstraint('jornal_snapshot >= 0', name='ck_tareo_jornal_nonnegative'),
        db.CheckConstraint('horas_base_snapshot > 0', name='ck_tareo_base_positive'),
        db.CheckConstraint('costo_hora_snapshot >= 0', name='ck_tareo_costo_hora_nonnegative'),
        db.CheckConstraint('costo_mano_obra_snapshot >= 0', name='ck_tareo_costo_nonnegative'),
        db.CheckConstraint(
            'avance_id IS NOT NULL OR ot_id IS NOT NULL OR centro_costo IS NOT NULL',
            name='ck_tareo_destino',
        ),
        db.CheckConstraint("tipo_hora IN ('JORNAL','H.S.')", name='ck_tareo_tipo_hora'),
        db.CheckConstraint('factor_recargo > 0', name='ck_tareo_factor_positive'),
        db.Index('ix_tareo_avance_fecha', 'avance_id', 'fecha_trabajo'),
        db.Index('ix_tareo_personal_fecha', 'personal_id', 'fecha_trabajo'),
        db.Index('ix_tareo_ot_fecha', 'ot_id', 'fecha_trabajo'),
        db.Index('ix_tareo_centro_costo_fecha', 'centro_costo', 'fecha_trabajo'),
    )

    id = db.Column(db.Integer, primary_key=True)
    #: Elemento + proceso concretos. Nulo cuando el registro nace del tareo
    #: diario de planta, donde se conoce la OT y el proceso pero no el elemento.
    avance_id = db.Column(
        db.Integer,
        db.ForeignKey('avance_elemento_proceso.id', ondelete='RESTRICT'),
        nullable=True,
    )
    #: OT a la que se imputan las horas. Siempre presente: es la pregunta que
    #: el tareo responde.
    ot_id = db.Column(
        db.Integer, db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'), nullable=True,
    )
    proceso_id = db.Column(
        db.Integer,
        db.ForeignKey('procesos_produccion.id', ondelete='RESTRICT'),
        nullable=True,
    )
    #: Destino de las horas que no pertenecen a ninguna OT —limpieza, orden,
    #: mantenimiento—. Excluyente con la OT: unas horas se gastan en un
    #: trabajo o en el otro, nunca en los dos.
    centro_costo = db.Column(db.String(20), nullable=True)
    personal_id = db.Column(
        db.Integer,
        db.ForeignKey('personal_produccion.id', ondelete='RESTRICT'),
        nullable=False,
    )
    puesto_ejecutado_id = db.Column(
        db.Integer,
        db.ForeignKey('puestos_produccion.id', ondelete='RESTRICT'),
        nullable=False,
    )
    fecha_trabajo = db.Column(db.Date, nullable=False)
    horas_trabajadas = db.Column(db.Numeric(10, 3), nullable=False)
    #: JORNAL u H.S. Ambas pagan igual, pero la planilla las separa.
    tipo_hora = db.Column(
        db.String(12), nullable=False, default='JORNAL', server_default='JORNAL',
    )
    #: Recargo aplicado al costo, nunca a las horas: 1.00 normal, 1.50 domingo.
    factor_recargo = db.Column(
        db.Numeric(5, 2), nullable=False, default=Decimal('1.00'), server_default='1.00',
    )
    nota = db.Column(db.Text, nullable=True)
    origen = db.Column(
        db.String(30), nullable=False, default='MANUAL_VALIDADO',
        server_default='MANUAL_VALIDADO',
    )
    activo = db.Column(
        db.Boolean, nullable=False, default=True, server_default='true'
    )
    # Nulos cuando la persona todavía no tiene jornal cargado: las horas se
    # registran igual y el registro queda pendiente de valorizar.
    jornal_snapshot = db.Column(db.Numeric(14, 2), nullable=True)
    horas_base_snapshot = db.Column(db.Numeric(8, 3), nullable=True)
    costo_hora_snapshot = db.Column(db.Numeric(14, 4), nullable=True)
    costo_mano_obra_snapshot = db.Column(db.Numeric(14, 2), nullable=True)
    creado_por_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True
    )
    modificado_por_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True
    )
    anulado_por_id = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True
    )
    fecha_anulacion = db.Column(db.DateTime, nullable=True)
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now
    )

    avance = db.relationship('AvanceElementoProceso', lazy='joined')
    personal = db.relationship('PersonalProduccion', lazy='joined')
    puesto_ejecutado = db.relationship('PuestoProduccion', lazy='joined')
    proceso = db.relationship('ProcesoProduccion', lazy='joined')

    def to_dict(self, *, include_cost=False):
        progress = self.avance
        component = (
            db.session.get(ComponenteOT, progress.componente_id)
            if progress is not None else None
        )
        payload = {
            'id': self.id,
            'avance_id': self.avance_id,
            'personal': self.personal.to_dict() if self.personal else None,
            'puesto_ejecutado': (
                self.puesto_ejecutado.to_dict() if self.puesto_ejecutado else None
            ),
            'fecha_trabajo': self.fecha_trabajo.isoformat(),
            'horas_trabajadas': _decimal_string(self.horas_trabajadas, 3),
            'tipo_hora': self.tipo_hora,
            'factor_recargo': _decimal_string(self.factor_recargo, 2),
            'nota': self.nota,
            'origen': self.origen,
            'activo': self.activo,
            'ot_id': self.ot_id,
            'centro_costo': self.centro_costo,
            'componente_id': progress.componente_id if progress else None,
            # El proceso propio manda; el del avance queda como respaldo para
            # las filas que nacieron imputadas a un elemento concreto.
            'proceso_id': self.proceso_id or (progress.proceso_id if progress else None),
            'proceso_nombre': self.proceso.nombre if self.proceso else None,
            'componente_marca': component.marca if component else None,
            #: Horas registradas que todavía no tienen costo porque a la
            #: persona le falta el jornal: el reporte debe poder decirlo.
            'pendiente_valorizar': self.costo_mano_obra_snapshot is None,
            'fecha_creacion': self.fecha_creacion.isoformat() if self.fecha_creacion else None,
            'fecha_actualizacion': (
                self.fecha_actualizacion.isoformat() if self.fecha_actualizacion else None
            ),
        }
        if include_cost:
            payload.update({
                'jornal_snapshot': _decimal_string(self.jornal_snapshot, 2),
                'horas_base_snapshot': _decimal_string(self.horas_base_snapshot, 3),
                'costo_hora_snapshot': _decimal_string(self.costo_hora_snapshot, 4),
                'costo_mano_obra_snapshot': _decimal_string(
                    self.costo_mano_obra_snapshot, 2
                ),
            })
        return payload


class SesionPersonalProceso(db.Model):
    """Real period worked by one assigned production person."""

    __tablename__ = 'sesiones_personal_proceso'
    __table_args__ = (
        db.CheckConstraint(
            "estado IN ('ABIERTA','PAUSADA','CERRADA','ANULADA')",
            name='ck_sesion_personal_estado',
        ),
        db.CheckConstraint(
            'fin IS NULL OR fin >= inicio', name='ck_sesion_personal_periodo'
        ),
        db.CheckConstraint(
            "estado NOT IN ('CERRADA','ANULADA') OR fin IS NOT NULL",
            name='ck_sesion_personal_cierre',
        ),
        db.Index(
            'uq_sesion_personal_no_terminal',
            'asignacion_id',
            unique=True,
            sqlite_where=db.text("estado IN ('ABIERTA','PAUSADA')"),
            postgresql_where=db.text("estado IN ('ABIERTA','PAUSADA')"),
        ),
        db.Index('ix_sesiones_personal_inicio', 'asignacion_id', 'inicio'),
    )

    id = db.Column(db.Integer, primary_key=True)
    asignacion_id = db.Column(
        db.Integer,
        db.ForeignKey(
            'asignaciones_personal_proceso.id', ondelete='RESTRICT'
        ),
        nullable=False,
    )
    estado = db.Column(db.String(10), nullable=False, default='ABIERTA')
    inicio = db.Column(db.DateTime(timezone=True), nullable=False)
    fin = db.Column(db.DateTime(timezone=True), nullable=True)
    turno = db.Column(db.String(80), nullable=True)
    observacion = db.Column(db.Text, nullable=True)
    registrado_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    fecha_creacion = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utc_now
    )


class EventoProduccion(db.Model):
    """Append-only production fact; the progress row remains the aggregate."""

    __tablename__ = 'eventos_produccion'
    __table_args__ = (
        db.UniqueConstraint(
            'idempotency_key', name='uq_eventos_produccion_idempotency'
        ),
        db.CheckConstraint(
            "tipo_evento IN ('PROCESS_STARTED','PROCESS_PAUSED',"
            "'PROCESS_RESUMED','PRODUCTION_PROGRESS_RECORDED',"
            "'PROCESS_COMPLETED','PRODUCTION_ADJUSTED','ISSUE_REPORTED',"
            "'MIGRATION_SNAPSHOT')",
            name='ck_evento_produccion_tipo',
        ),
        db.CheckConstraint(
            "tipo_evento <> 'PRODUCTION_PROGRESS_RECORDED' "
            "OR cantidad_delta IS NOT NULL",
            name='ck_evento_progreso_cantidad',
        ),
        db.Index('ix_eventos_produccion_ot_fecha', 'ot_id', 'fecha_hora'),
        db.Index(
            'ix_eventos_produccion_avance_fecha', 'avance_id', 'fecha_hora'
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'),
        nullable=False,
    )
    avance_id = db.Column(
        db.Integer,
        db.ForeignKey('avance_elemento_proceso.id', ondelete='RESTRICT'),
        nullable=False,
    )
    asignacion_id = db.Column(
        db.Integer,
        db.ForeignKey(
            'asignaciones_personal_proceso.id', ondelete='RESTRICT'
        ),
        nullable=True,
    )
    sesion_id = db.Column(
        db.Integer,
        db.ForeignKey('sesiones_personal_proceso.id', ondelete='RESTRICT'),
        nullable=True,
    )
    tipo_evento = db.Column(db.String(40), nullable=False)
    cantidad_delta = db.Column(db.Numeric(14, 3), nullable=True)
    motivo = db.Column(db.Text, nullable=True)
    payload_json = db.Column(db.JSON, nullable=False, default=dict)
    usuario_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    actor_nombre = db.Column(db.String(160), nullable=False)
    idempotency_key = db.Column(db.String(160), nullable=False)
    fecha_hora = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utc_now
    )


@event.listens_for(EventoProduccion, 'before_update')
@event.listens_for(EventoProduccion, 'before_delete')
def _prevent_production_event_mutation(*_args):
    raise ValueError('Los eventos de producción son append-only.')


class IncidenciaProduccion(db.Model):
    """Resolvable production exception, independent from OT blocking."""

    __tablename__ = 'incidencias_produccion'
    __table_args__ = (
        db.CheckConstraint(
            "severidad IN ('BAJA','MEDIA','ALTA','CRITICA')",
            name='ck_incidencia_produccion_severidad',
        ),
        db.CheckConstraint(
            "estado IN ('ABIERTA','EN_REVISION','RESUELTA','CANCELADA')",
            name='ck_incidencia_produccion_estado',
        ),
        db.Index(
            'ix_incidencias_produccion_ot_estado', 'ot_id', 'estado'
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'),
        nullable=False,
    )
    componente_id = db.Column(
        db.Integer,
        db.ForeignKey('componentes_ot.id', ondelete='RESTRICT'),
        nullable=True,
    )
    avance_id = db.Column(
        db.Integer,
        db.ForeignKey('avance_elemento_proceso.id', ondelete='RESTRICT'),
        nullable=True,
    )
    tipo = db.Column(db.String(60), nullable=False)
    severidad = db.Column(db.String(12), nullable=False)
    estado = db.Column(db.String(12), nullable=False, default='ABIERTA')
    descripcion = db.Column(db.Text, nullable=False)
    reportada_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    reportada_por_nombre = db.Column(db.String(160), nullable=False)
    fecha_reporte = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utc_now
    )
    resolucion = db.Column(db.Text, nullable=True)
    resuelta_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    resuelta_por_nombre = db.Column(db.String(160), nullable=True)
    fecha_resolucion = db.Column(db.DateTime(timezone=True), nullable=True)
