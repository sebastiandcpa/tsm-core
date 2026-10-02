"""Declared work intervals and their shares of the existing official tareo.

These are declarations, never fabricated MES sessions. Accounting continues
to sum registros_tareo_produccion; allocations only explain that total.
"""

from db_config import db
from models.produccion import utc_now
from sqlalchemy import event


class ProductionLaborOperation(db.Model):
    __tablename__ = 'operaciones_tareo_produccion'

    id = db.Column(db.Integer, primary_key=True)
    clave = db.Column(db.String(100), nullable=False, unique=True)
    huella = db.Column(db.String(64), nullable=False)
    actor_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'))
    resultado = db.Column(db.JSON, nullable=False)
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)


class ProductionLaborInterval(db.Model):
    __tablename__ = 'tramos_tareo_produccion'
    __table_args__ = (
        db.CheckConstraint('fin > inicio', name='ck_tramo_tareo_periodo'),
        db.CheckConstraint('horas > 0', name='ck_tramo_tareo_horas'),
        db.CheckConstraint('version > 0', name='ck_tramo_tareo_version'),
        db.CheckConstraint(
            '(ot_id IS NOT NULL AND proceso_id IS NOT NULL AND centro_costo IS NULL) '
            'OR (ot_id IS NULL AND proceso_id IS NULL AND centro_costo IS NOT NULL)',
            name='ck_tramo_tareo_destino',
        ),
        db.Index('ix_tramos_tareo_personal_periodo', 'personal_id', 'inicio', 'fin'),
        db.Index('ix_tramos_tareo_fecha', 'fecha_trabajo', 'activo'),
    )

    id = db.Column(db.Integer, primary_key=True)
    personal_id = db.Column(db.Integer, db.ForeignKey('personal_produccion.id', ondelete='RESTRICT'), nullable=False)
    fecha_trabajo = db.Column(db.Date, nullable=False)
    inicio = db.Column(db.DateTime, nullable=False)  # naive UTC, as the rest of tareo
    fin = db.Column(db.DateTime, nullable=False)
    ot_id = db.Column(db.Integer, db.ForeignKey('catalogo_ot.item', ondelete='RESTRICT'))
    proceso_id = db.Column(db.Integer, db.ForeignKey('procesos_produccion.id', ondelete='RESTRICT'))
    centro_costo = db.Column(db.String(20))
    horas = db.Column(db.Numeric(10, 3), nullable=False)
    tipo_hora = db.Column(db.String(12))
    nota = db.Column(db.Text)
    activo = db.Column(db.Boolean, nullable=False, default=True, server_default='true')
    version = db.Column(db.Integer, nullable=False, default=1, server_default='1')
    creado_por_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'))
    modificado_por_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'))
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)
    fecha_actualizacion = db.Column(db.DateTime, nullable=False, default=utc_now, onupdate=utc_now)

    imputaciones = db.relationship('ProductionLaborAllocation', lazy='selectin', order_by='ProductionLaborAllocation.id')

    def to_dict(self):
        from services.photo_dates import to_utc_iso
        from utils.plant_time import PLANT_UTC_OFFSET
        local_start, local_end = self.inicio + PLANT_UTC_OFFSET, self.fin + PLANT_UTC_OFFSET
        lot = interval_lot(self.id)
        from services.production_labor_scope import interval_structures
        structures = interval_structures(self.id)
        return {
            'id': self.id, 'personal_id': self.personal_id,
            'fecha_trabajo': self.fecha_trabajo.isoformat(),
            'inicio': to_utc_iso(self.inicio), 'fin': to_utc_iso(self.fin),
            'hora_inicio': local_start.strftime('%H:%M'), 'hora_fin': local_end.strftime('%H:%M'),
            'fin_dia_siguiente': local_end.date() > local_start.date(),
            'ot_id': self.ot_id, 'proceso_id': self.proceso_id,
            'packing_list_id': lot.id if lot else None,
            'packing_list_nombre': lot.nombre if lot else None,
            'estructura_ids': [row['id'] for row in structures],
            'estructuras': structures,
            'centro_costo': self.centro_costo,
            'horas': format(self.horas, '.3f'), 'tipo_hora': self.tipo_hora,
            'nota': self.nota, 'activo': self.activo, 'version': self.version,
            'imputaciones': [
                {'registro_id': row.registro_id, 'horas': format(row.horas, '.3f')}
                for row in self.imputaciones if row.activo
            ],
        }


class ProductionLaborLot(db.Model):
    __tablename__ = 'tramos_tareo_lotes'
    __table_args__ = (db.Index('ix_tramos_tareo_lotes_pl', 'packing_list_id'),)
    tramo_id = db.Column(db.Integer, db.ForeignKey('tramos_tareo_produccion.id', ondelete='RESTRICT'), primary_key=True)
    packing_list_id = db.Column(db.Integer, db.ForeignKey('packing_lists.id', ondelete='RESTRICT'), nullable=False)


class ProductionLaborStructure(db.Model):
    """Context of a declared interval; never another copy of its hours."""
    __tablename__ = 'tramos_tareo_estructuras'
    __table_args__ = (db.Index('ix_tramos_tareo_estructuras_estructura', 'estructura_id'),)
    tramo_id = db.Column(db.Integer, db.ForeignKey('tramos_tareo_produccion.id', ondelete='RESTRICT'), primary_key=True)
    estructura_id = db.Column(db.Integer, db.ForeignKey('ot_estructuras.id', ondelete='RESTRICT'), primary_key=True)
    contexto = db.Column(db.JSON, nullable=False)


def interval_lot(interval_id):
    from utils.schema_capabilities import get_schema_capabilities
    from models.produccion import PackingList
    if not interval_id or not get_schema_capabilities().supports_labor_lots:
        return None
    link = db.session.get(ProductionLaborLot, interval_id)
    return db.session.get(PackingList, link.packing_list_id) if link else None


class ProductionLaborAllocation(db.Model):
    __tablename__ = 'imputaciones_tramo_tareo'
    __table_args__ = (
        db.CheckConstraint('horas > 0', name='ck_imputacion_tramo_horas'),
        db.Index('ix_imputaciones_tramo_registro', 'registro_id', 'activo'),
    )
    id = db.Column(db.Integer, primary_key=True)
    tramo_id = db.Column(db.Integer, db.ForeignKey('tramos_tareo_produccion.id', ondelete='RESTRICT'), nullable=False)
    registro_id = db.Column(db.Integer, db.ForeignKey('registros_tareo_produccion.id', ondelete='RESTRICT'), nullable=False)
    horas = db.Column(db.Numeric(10, 3), nullable=False)
    activo = db.Column(db.Boolean, nullable=False, default=True, server_default='true')


class ProductionLaborIntervalChange(db.Model):
    __tablename__ = 'cambios_tramo_tareo'
    id = db.Column(db.Integer, primary_key=True)
    tramo_id = db.Column(db.Integer, db.ForeignKey('tramos_tareo_produccion.id', ondelete='RESTRICT'), nullable=False, index=True)
    actor_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'))
    antes = db.Column(db.JSON)
    despues = db.Column(db.JSON, nullable=False)
    fecha_creacion = db.Column(db.DateTime, nullable=False, default=utc_now)


@event.listens_for(ProductionLaborIntervalChange, 'before_update')
@event.listens_for(ProductionLaborIntervalChange, 'before_delete')
def _immutable_interval_history(_mapper, _connection, _target):
    raise ValueError('El historial de tramos no se modifica: registra una nueva corrección.')
