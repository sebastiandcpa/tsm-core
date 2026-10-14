"""Validated production labor domain; deliberately independent of execution sessions."""

from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from db_config import db
from models.catalogo_ot import CatalogoOT
from services.production_lifecycle import is_closed_state, lifecycle_state
from models.produccion import (
    AvanceElementoProceso, ComponenteOT, PackingList, PersonalProduccion,
    ProcesoProduccion, PuestoProduccion, RegistroTareoProduccion, utc_now,
)


MONEY = Decimal('0.01')
HOURS = Decimal('0.001')
HOURLY = Decimal('0.0001')

#: Tipos de hora que la planilla distingue. Ambas pagan igual; el domingo sí
#: lleva recargo, y por eso el factor depende de la fecha, no del tipo.
HOUR_TYPES = ('JORNAL', 'H.S.')
#: Destinos que no son una OT. La planta ya los usa en su registro de papel:
#: son horas reales --limpieza, orden, mantenimiento-- que no pertenecen a
#: ningun trabajo vendido y no deben cargarse a uno.
COST_CENTERS = {
    'CCO-002': 'Actividades generales de planta',
}

#: La jornada es de 8 horas: lo que una persona trabaja por encima de eso en
#: el mismo día son horas suplementarias. La regla vive aquí y no en la
#: pantalla, para que nadie tenga que acordarse de marcarlo.
JORNAL_HOURS_PER_DAY = Decimal('8')
SUNDAY_SURCHARGE = Decimal('1.50')
NORMAL_SURCHARGE = Decimal('1.00')
#: Tope duro por persona y día. No es la jornada esperada —la planta se queda
#: hasta tarde— sino el límite a partir del cual la cifra sólo puede ser un
#: error de digitación: ni siquiera de 7:00 a 21:00 se llega a 16 horas.
MAX_HOURS_PER_DAY = Decimal('16')


def surcharge_for(work_date):
    """1.50 el domingo, 1.00 el resto. Multiplica el costo, nunca las horas."""
    return SUNDAY_SURCHARGE if work_date.weekday() == 6 else NORMAL_SURCHARGE


def cost_center_input(value, field='centro_costo'):
    if value is None:
        return None
    normalized = str(value).strip().upper()
    if normalized not in COST_CENTERS:
        raise ProductionLaborError(f'{field} no pertenece al catalogo de centros de costo.')
    return normalized


def hour_type_input(value, field='tipo_hora'):
    if value is None:
        return 'JORNAL'
    normalized = str(value).strip().upper()
    if normalized not in HOUR_TYPES:
        raise ProductionLaborError(f'{field} debe ser JORNAL o H.S.')
    return normalized


class ProductionLaborError(ValueError):
    def __init__(self, message, *, code='INVALID_LABOR'):
        super().__init__(message)
        self.code = code


def decimal_input(value, field, *, positive=False, scale=HOURS):
    if isinstance(value, bool) or value is None:
        raise ProductionLaborError(f'{field} es obligatorio y debe ser decimal.')
    try:
        result = Decimal(str(value)).quantize(scale, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError):
        raise ProductionLaborError(f'{field} debe ser un decimal válido.') from None
    if not result.is_finite() or (positive and result <= 0):
        raise ProductionLaborError(f'{field} debe ser mayor que cero.')
    return result


def work_date_input(value, field='fecha_trabajo'):
    if not isinstance(value, str):
        raise ProductionLaborError(f'{field} debe tener formato YYYY-MM-DD.')
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise ProductionLaborError(f'{field} debe tener formato YYYY-MM-DD.') from None


def integer_input(value, field):
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise ProductionLaborError(f'{field} debe ser un entero positivo.')
    return value


class ProductionLaborService:
    @staticmethod
    def _context(progress_id, *, writable=False):
        progress = db.session.get(AvanceElementoProceso, progress_id)
        if progress is None:
            raise ProductionLaborError('El contexto componente-proceso no existe.')
        component = db.session.get(ComponenteOT, progress.componente_id)
        packing = db.session.get(PackingList, component.pl_id) if component else None
        order = db.session.get(
            CatalogoOT, packing.ot_id if packing else None,
            with_for_update=writable,
            populate_existing=writable,
        )
        if writable and order is not None:
            # El contexto se resolvió antes de esperar el bloqueo de la OT.
            # Volver a leer los hijos evita aceptar un PL recién archivado.
            progress = db.session.get(AvanceElementoProceso, progress_id, populate_existing=True)
            component = (db.session.get(ComponenteOT, progress.componente_id, populate_existing=True)
                         if progress else None)
            packing = (db.session.get(PackingList, component.pl_id, populate_existing=True)
                       if component else None)
            if packing is not None and packing.ot_id != order.item:
                raise ProductionLaborError('El contexto productivo cambió. Recarga antes de registrar el tareo.')
        if component is None or packing is None or order is None or order.archivado or packing.archivado:
            raise ProductionLaborError('La OT o el contexto productivo no está disponible.')
        if not progress.aplica or str(component.categoria or 'FABRICACION').upper() != 'FABRICACION':
            raise ProductionLaborError('El tareo requiere un proceso de fabricación aplicable.')
        if writable and is_closed_state(lifecycle_state(order.item)):
            raise ProductionLaborError('La OT no admite modificaciones de tareo en su estado actual.')
        return progress, component, packing, order

    @staticmethod
    def _order(order_id, *, writable=False):
        """OT destino del tareo diario, sin exigir elemento ni avance."""
        order = db.session.get(
            CatalogoOT, order_id, with_for_update=writable, populate_existing=writable,
        )
        if order is None or order.archivado:
            raise ProductionLaborError('La OT no está disponible.')
        if writable and is_closed_state(lifecycle_state(order.item)):
            raise ProductionLaborError('La OT no admite registrar tareo en su estado actual.')
        return order

    @staticmethod
    def _process(process_id):
        process = db.session.get(ProcesoProduccion, process_id)
        if process is None or not process.activo:
            raise ProductionLaborError('El proceso no está disponible.')
        return process

    @classmethod
    def _destination(cls, values, *, current=None, writable=True):
        """Resuelve el destino: avance, OT + proceso, o centro de costo.

        Son tres caminos legítimos de la misma imputación. El de planta conoce
        persona, OT, proceso, fecha y horas; el elemento no siempre se sabe y
        no se inventa. Y hay horas que no pertenecen a ninguna OT: van a un
        centro de costo en lugar de cargarse a un trabajo que no las consumió.

        Devuelve ``(avance_id, ot_id, proceso_id, centro_costo)``.
        """
        progress_id = values.get('avance_id', current.avance_id if current else None)
        order_id = values.get('ot_id', current.ot_id if current else None)
        process_id = values.get('proceso_id', current.proceso_id if current else None)
        cost_center = cost_center_input(
            values.get('centro_costo', current.centro_costo if current else None)
        )
        if cost_center is not None:
            if order_id is not None:
                raise ProductionLaborError(
                    'Las horas van a una OT o a un centro de costo, no a los dos.'
                )
            # El proceso queda opcional: limpiar la nave no es un proceso de
            # fabricación y no se le inventa uno.
            resolved_process = (
                cls._process(integer_input(process_id, 'proceso_id')).id
                if process_id is not None else None
            )
            return None, None, resolved_process, cost_center
        if progress_id is not None:
            progress, _component, packing, order = cls._context(
                integer_input(progress_id, 'avance_id'), writable=writable,
            )
            return progress.id, packing.ot_id, progress.proceso_id, None
        if order_id is None:
            raise ProductionLaborError(
                'Indica la OT, el centro de costo o el avance al que imputar las horas.'
            )
        order = cls._order(integer_input(order_id, 'ot_id'), writable=writable)
        if process_id is None:
            raise ProductionLaborError('proceso_id es obligatorio al imputar a una OT.')
        process = cls._process(integer_input(process_id, 'proceso_id'))
        return None, order.item, process.id, None

    @classmethod
    def _guard_duplicate(cls, *, personnel_id, work_date, order_id, process_id,
                         hour_type, cost_center=None, exclude_id=None):
        """La misma persona, día, destino y tipo no se registra dos veces.

        El destino es la OT con su proceso, o el centro de costo. En el papel
        el duplicado pasa inadvertido y duplica el costo de la OT. Corregir
        horas es editar la fila existente, no añadir otra.
        """
        query = RegistroTareoProduccion.query.filter_by(
            activo=True,
            personal_id=personnel_id,
            fecha_trabajo=work_date,
            ot_id=order_id,
            proceso_id=process_id,
            centro_costo=cost_center,
            tipo_hora=hour_type,
            # Sólo entre registros de planta: el tareo por elemento distingue
            # dos filas del mismo día por su avance, y ahí no hay duplicado.
            avance_id=None,
        )
        if exclude_id is not None:
            query = query.filter(RegistroTareoProduccion.id != exclude_id)
        if query.first() is not None:
            raise ProductionLaborError(
                'Esa persona ya tiene horas registradas en ese destino ese día. '
                'Corrige el registro existente en lugar de agregar otro.'
            )

    @classmethod
    def _guard_daily_total(cls, *, personnel_id, work_date, hours, exclude_id=None):
        query = RegistroTareoProduccion.query.filter_by(
            activo=True, personal_id=personnel_id, fecha_trabajo=work_date,
        )
        if exclude_id is not None:
            query = query.filter(RegistroTareoProduccion.id != exclude_id)
        total = sum(
            (Decimal(record.horas_trabajadas) for record in query.all()), Decimal('0'),
        ) + hours
        if total > MAX_HOURS_PER_DAY:
            raise ProductionLaborError(
                f'El total del día para esa persona llegaría a {total} horas. '
                f'Revisa las horas: el máximo admitido es {MAX_HOURS_PER_DAY}.'
            )
        return total

    @staticmethod
    def _person(personnel_id, *, active_required=True, writable=False):
        # Every writer locks the person before the OT. This serializes their
        # total across different OTs as well as within a single order.
        # `OF personal_produccion`: the person loads its main position with a
        # LEFT JOIN, and PostgreSQL refuses FOR UPDATE on the nullable side of
        # an outer join. A plain FOR UPDATE failed every tareo write there
        # while SQLite, which ignores the clause, passed.
        person = db.session.get(
            PersonalProduccion, personnel_id,
            with_for_update={'of': PersonalProduccion} if writable else None,
            populate_existing=writable,
        )
        if person is None:
            raise ProductionLaborError('El personal de producción no existe.')
        if active_required and not person.activo:
            raise ProductionLaborError('El personal de producción está inactivo.')
        return person

    @staticmethod
    def _position(person, position_id):
        position = db.session.get(PuestoProduccion, position_id)
        if position is None or not position.activo:
            raise ProductionLaborError('El puesto ejecutado no está disponible.')
        enabled_ids = {person.puesto_principal_id}
        enabled_ids.update(position.id for position in person.puestos_secundarios)
        if position.id not in enabled_ids:
            raise ProductionLaborError('El puesto ejecutado no está habilitado para este personal.')
        return position

    @staticmethod
    def _snapshots(person, worked_hours, surcharge=NORMAL_SURCHARGE):
        """Fotos monetarias del registro, o nulas si la persona no tiene tarifa.

        Sin jornal cargado las horas se registran igual y quedan pendientes de
        valorizar: perder el hecho trabajado es peor que no poder costearlo
        todavía, y el listado señala esas filas para completarlas.
        """
        if person.jornal_actual is None or person.horas_base_jornal is None:
            return None, None, None, None
        jornal = decimal_input(person.jornal_actual, 'jornal actual', positive=True, scale=MONEY)
        base_hours = decimal_input(person.horas_base_jornal, 'horas base del jornal', positive=True)
        hourly_cost = (jornal / base_hours * surcharge).quantize(HOURLY, rounding=ROUND_HALF_UP)
        labor_cost = (hourly_cost * worked_hours).quantize(MONEY, rounding=ROUND_HALF_UP)
        return jornal, base_hours, hourly_cost, labor_cost

    @classmethod
    def create(cls, values, *, actor_id):
        personnel_id = integer_input(values.get('personal_id'), 'personal_id')
        work_date = work_date_input(values.get('fecha_trabajo'))
        worked_hours = decimal_input(values.get('horas_trabajadas'), 'horas_trabajadas', positive=True)
        hour_type = hour_type_input(values.get('tipo_hora'))
        note = cls._note(values.get('nota'))
        person = cls._person(personnel_id, writable=True)
        progress_id, order_id, process_id, cost_center = cls._destination(values)
        # El puesto ejecutado es normalmente el principal de la persona; sólo se
        # envía cuando ese día hizo otro trabajo.
        position_id = values.get('puesto_ejecutado_id') or person.puesto_principal_id
        if position_id is None:
            raise ProductionLaborError(
                'La persona no tiene puesto principal: asígnaselo antes de registrar horas.'
            )
        cls._position(person, integer_input(position_id, 'puesto_ejecutado_id'))
        if progress_id is None:
            cls._guard_duplicate(
                personnel_id=personnel_id, work_date=work_date, order_id=order_id,
                process_id=process_id, hour_type=hour_type, cost_center=cost_center,
            )
        cls._guard_daily_total(
            personnel_id=personnel_id, work_date=work_date, hours=worked_hours,
        )
        surcharge = surcharge_for(work_date)
        jornal, base_hours, hourly_cost, labor_cost = cls._snapshots(
            person, worked_hours, surcharge,
        )
        record = RegistroTareoProduccion(
            avance_id=progress_id, ot_id=order_id, proceso_id=process_id,
            centro_costo=cost_center, personal_id=personnel_id,
            puesto_ejecutado_id=position_id, fecha_trabajo=work_date,
            horas_trabajadas=worked_hours, tipo_hora=hour_type,
            factor_recargo=surcharge, nota=note,
            origen='MANUAL_VALIDADO', jornal_snapshot=jornal,
            horas_base_snapshot=base_hours, costo_hora_snapshot=hourly_cost,
            costo_mano_obra_snapshot=labor_cost, creado_por_id=actor_id,
            modificado_por_id=actor_id,
        )
        db.session.add(record)
        return record

    @classmethod
    def register_day_hours(cls, values, *, actor_id):
        from services.labor_operations import begin_operation, finish_operation
        personnel_id = integer_input(values.get('personal_id'), 'personal_id')
        cls._person(personnel_id, active_required=False, writable=True)
        operation, replay = begin_operation(values, 'daily', actor_id=actor_id)
        if replay is not None:
            return [db.session.get(RegistroTareoProduccion, key) for key in replay['record_ids']]
        cls._person(personnel_id)
        records = cls._register_day_hours(values, actor_id=actor_id)
        finish_operation(operation, records)
        return records

    @classmethod
    def _register_day_hours(cls, values, *, actor_id, _interval=False):
        """Registro de planta: horas de una persona en una OT y proceso.

        Normalmente el tipo no se pregunta: las primeras 8 horas del día son
        jornal y el resto, horas suplementarias; si la carga cruza ese límite
        se guardan las dos filas que corresponden, que es lo que la planilla
        necesita ver separado.

        Cuando llega ``tipo_hora``, manda lo que dice el usuario. Hace falta
        porque el turno se registra a las cuatro de la tarde y las horas extra
        aparecen después: al volver a completarlas, el reparto automático las
        contaría como jornada y no como extra.
        """
        if values.get('estructura_ids') and not _interval:
            raise ProductionLaborError('Para relacionar Alcance, completa desde y hasta en un tramo de trabajo.')
        personnel_id = integer_input(values.get('personal_id'), 'personal_id')
        work_date = work_date_input(values.get('fecha_trabajo'))
        worked_hours = decimal_input(
            values.get('horas_trabajadas'), 'horas_trabajadas', positive=True,
        )
        cls._guard_daily_total(
            personnel_id=personnel_id, work_date=work_date, hours=worked_hours,
        )
        _progress_id, order_id, process_id, cost_center = cls._destination(values)
        requested = values.get('tipo_hora')
        split = (
            [(hour_type_input(requested), worked_hours)] if requested
            else split_day_hours(personnel_id, work_date, worked_hours)
        )
        records = []
        for hour_type, hours in split:
            existing = RegistroTareoProduccion.query.filter_by(
                activo=True, personal_id=personnel_id, fecha_trabajo=work_date,
                ot_id=order_id, proceso_id=process_id, tipo_hora=hour_type,
                centro_costo=cost_center, avance_id=None,
            ).first()
            if existing is not None:
                # Volver a cargar la misma OT y proceso el mismo día es sumar
                # horas a lo ya registrado, no abrir otra fila igual.
                records.append(cls.update(
                    existing.id,
                    {'horas_trabajadas': Decimal(existing.horas_trabajadas) + hours},
                    actor_id=actor_id,
                    _interval_change=True,
                ))
                continue
            records.append(cls.create(
                {**values, 'horas_trabajadas': hours, 'tipo_hora': hour_type},
                actor_id=actor_id,
            ))
        return records

    @classmethod
    def update(cls, record_id, values, *, actor_id, _interval_change=False):
        record = db.session.get(RegistroTareoProduccion, record_id)
        if record is None or not record.activo:
            raise ProductionLaborError('El registro de tareo no está disponible.')
        original_person_id = record.personal_id
        new_person_id = values.get('personal_id', record.personal_id)
        integer_input(new_person_id, 'personal_id')
        for personnel_id in sorted({record.personal_id, new_person_id}):
            cls._person(personnel_id, active_required=False, writable=True)
        db.session.refresh(record)
        if not record.activo or record.personal_id != original_person_id:
            raise ProductionLaborError('El registro de tareo ya cambió. Recarga el día.')
        if not _interval_change:
            cls._guard_interval_accounting(record.id)
        # Quitar horas también modifica la OT de origen. Bloquear ambas OTs en
        # orden estable evita el cruce A→B / B→A y valida el estado tras esperar.
        source_order_id = record.ot_id
        if source_order_id is None and record.avance_id is not None:
            source_order_id = cls._context(record.avance_id)[3].item
        destination = cls._destination(values, current=record, writable=False)
        for affected_order_id in sorted({source_order_id, destination[1]} - {None}):
            cls._order(affected_order_id, writable=True)
        new_position_id = values.get('puesto_ejecutado_id', record.puesto_ejecutado_id)
        progress_id, order_id, process_id, cost_center = cls._destination(
            values, current=record,
        )
        person = cls._person(integer_input(new_person_id, 'personal_id'), active_required=not _interval_change)
        position_id = integer_input(new_position_id, 'puesto_ejecutado_id')
        if not _interval_change or position_id != record.puesto_ejecutado_id:
            cls._position(person, position_id)
        worked_hours = (
            decimal_input(values['horas_trabajadas'], 'horas_trabajadas', positive=True)
            if 'horas_trabajadas' in values else Decimal(record.horas_trabajadas)
        )
        hour_type = (
            hour_type_input(values['tipo_hora']) if 'tipo_hora' in values
            else record.tipo_hora
        )
        work_date = (
            work_date_input(values['fecha_trabajo']) if 'fecha_trabajo' in values
            else record.fecha_trabajo
        )
        if progress_id is None:
            cls._guard_duplicate(
                personnel_id=new_person_id, work_date=work_date, order_id=order_id,
                process_id=process_id, hour_type=hour_type, cost_center=cost_center,
                exclude_id=record.id,
            )
        cls._guard_daily_total(
            personnel_id=new_person_id, work_date=work_date, hours=worked_hours,
            exclude_id=record.id,
        )
        personnel_changed = new_person_id != record.personal_id
        record.avance_id = progress_id
        record.ot_id = order_id
        record.proceso_id = process_id
        record.centro_costo = cost_center
        record.personal_id = new_person_id
        record.puesto_ejecutado_id = new_position_id
        record.horas_trabajadas = worked_hours
        record.tipo_hora = hour_type
        # Corregir la fecha puede cambiar el recargo: un traslado al domingo
        # vale 1.5 y de vuelta al lunes deja de valerlo.
        date_changed = work_date != record.fecha_trabajo
        record.fecha_trabajo = work_date
        if date_changed:
            record.factor_recargo = surcharge_for(work_date)
        if 'nota' in values:
            record.nota = cls._note(values['nota'])
        # Correcting the person is a material correction, so it snapshots that
        # person's current valid configuration. Ordinary later pay changes do not.
        if personnel_changed or date_changed or record.costo_hora_snapshot is None:
            jornal, base_hours, hourly_cost, labor_cost = cls._snapshots(
                person, worked_hours, Decimal(record.factor_recargo),
            )
            record.jornal_snapshot = jornal
            record.horas_base_snapshot = base_hours
            record.costo_hora_snapshot = hourly_cost
            record.costo_mano_obra_snapshot = labor_cost
        else:
            record.costo_mano_obra_snapshot = (
                Decimal(record.costo_hora_snapshot) * worked_hours
            ).quantize(MONEY, rounding=ROUND_HALF_UP)
        record.modificado_por_id = actor_id
        record.fecha_actualizacion = utc_now()
        return record

    @staticmethod
    def _guard_interval_accounting(record_id):
        from services.labor_operations import intervals_available
        if intervals_available():
            from models.production_labor_intervals import ProductionLaborAllocation
            if ProductionLaborAllocation.query.filter_by(registro_id=record_id, activo=True).first():
                raise ProductionLaborError('Este registro incluye tramos de trabajo. Corrige o quita el tramo para conservar sus horas e historial.')

    @staticmethod
    def _note(value):
        if value is None:
            return None
        if not isinstance(value, str) or len(value.strip()) > 2000:
            raise ProductionLaborError('nota es inválida (máximo 2000 caracteres).')
        return value.strip() or None

    @classmethod
    def void(cls, record_id, *, actor_id, _interval_change=False):
        record = db.session.get(RegistroTareoProduccion, record_id)
        if record is None or not record.activo:
            raise ProductionLaborError('El registro de tareo no está disponible.')
        original_person_id = record.personal_id
        cls._person(original_person_id, active_required=False, writable=True)
        db.session.refresh(record)
        if not record.activo or record.personal_id != original_person_id:
            raise ProductionLaborError('El registro de tareo ya cambió. Recarga el día.')
        if not _interval_change:
            cls._guard_interval_accounting(record.id)
        if record.avance_id is not None:
            cls._context(record.avance_id, writable=True)
        elif record.ot_id is not None:
            cls._order(record.ot_id, writable=True)
        # Un centro de costo no tiene ciclo de vida que consultar.
        record.activo = False
        record.anulado_por_id = actor_id
        record.modificado_por_id = actor_id
        record.fecha_anulacion = utc_now()
        return record


def labor_metrics(*, progress_id=None, order_id=None):
    """Return distinct effective dates, worker-days, and validated man-hours."""
    query = RegistroTareoProduccion.query.filter_by(activo=True)
    if progress_id is not None:
        query = query.filter(RegistroTareoProduccion.avance_id == progress_id)
    if order_id is not None:
        # La OT vive en la propia fila desde que el tareo puede imputarse sin
        # elemento; las filas antiguas la recibieron en la migración.
        query = query.filter(RegistroTareoProduccion.ot_id == order_id)
    records = query.all()
    dates = {record.fecha_trabajo for record in records}
    worker_dates = {(record.personal_id, record.fecha_trabajo) for record in records}
    man_hours = sum((Decimal(record.horas_trabajadas) for record in records), Decimal('0'))
    return {
        'effective_days': len(dates),
        'worker_days': len(worker_dates),
        'man_hours': man_hours.quantize(HOURS, rounding=ROUND_HALF_UP),
        #: Horas ya registradas que todavía no tienen costo por falta de jornal.
        'unpriced_records': sum(
            1 for record in records if record.costo_mano_obra_snapshot is None
        ),
    }


def _hours_text(value):
    return format(Decimal(value or 0).quantize(HOURS, rounding=ROUND_HALF_UP), 'f')


def _money_text(value):
    if value is None:
        return None
    return format(Decimal(value).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP), 'f')


def order_labor_breakdown(order_id, *, include_cost):
    """Qué se gastó en una OT, abierto por proceso, persona y día.

    El tareo es la única fuente de horas pagadas, así que esta es la lectura
    real del esfuerzo puesto en la orden. Las horas van separadas en jornal y
    suplementarias porque se pagan distinto y porque ver sólo el total esconde
    justamente lo que encarece una OT.

    ``include_cost`` decide si la respuesta lleva dinero. No es un detalle de
    presentación: quien registra en planta no puede ver jornales, y la forma de
    garantizarlo es que el costo no salga del servidor.
    """
    records = (
        RegistroTareoProduccion.query
        .filter_by(activo=True, ot_id=order_id)
        .all()
    )
    processes = {
        process.id: process.nombre
        for process in ProcesoProduccion.query.all()
    }
    people = {
        person.id: person
        for person in PersonalProduccion.query.all()
    }

    by_process, by_person, by_person_process, by_person_process_day = {}, {}, {}, {}
    unpriced_hours, unpriced_records = Decimal('0'), 0
    for record in records:
        hours = Decimal(record.horas_trabajadas)
        cost = record.costo_mano_obra_snapshot
        if cost is None:
            unpriced_hours += hours
            unpriced_records += 1

        process = by_process.setdefault(record.proceso_id, {
            'jornal': Decimal('0'), 'extra': Decimal('0'),
            'costo': Decimal('0'), 'personas': set(), 'fechas': set(),
        })
        person = by_person.setdefault(record.personal_id, {
            'jornal': Decimal('0'), 'extra': Decimal('0'),
            'costo': Decimal('0'), 'fechas': set(), 'procesos': set(),
        })
        detail = by_person_process.setdefault((record.personal_id, record.proceso_id), {
            'jornal': Decimal('0'), 'extra': Decimal('0'),
            'costo': Decimal('0'), 'fechas': set(),
            'sin_valorizar': Decimal('0'),
        })
        daily = by_person_process_day.setdefault(
            (record.fecha_trabajo, record.personal_id, record.proceso_id), {
                'jornal': Decimal('0'), 'extra': Decimal('0'),
                'costo': Decimal('0'), 'costo_jornal': Decimal('0'),
                'costo_extra': Decimal('0'), 'fechas': set(),
                'sin_valorizar_jornal': Decimal('0'),
                'sin_valorizar_extra': Decimal('0'),
            },
        )
        hour_type = 'extra' if record.tipo_hora == 'H.S.' else 'jornal'
        for bucket in (process, person, detail, daily):
            bucket[hour_type] += hours
            bucket['costo'] += Decimal(cost or 0)
            bucket['fechas'].add(record.fecha_trabajo)
        daily[f'costo_{hour_type}'] += Decimal(cost or 0)
        if cost is None:
            detail['sin_valorizar'] += hours
            daily[f'sin_valorizar_{hour_type}'] += hours
        process['personas'].add(record.personal_id)
        person['procesos'].add(record.proceso_id)

    def _row(bucket):
        total = bucket['jornal'] + bucket['extra']
        row = {
            'horas_jornal': _hours_text(bucket['jornal']),
            'horas_extra': _hours_text(bucket['extra']),
            'horas_total': _hours_text(total),
            'dias': len(bucket['fechas']),
        }
        if include_cost:
            row['costo'] = _money_text(bucket['costo'])
        return row

    process_rows = sorted(
        (
            {
                'proceso_id': process_id,
                'proceso': processes.get(process_id) or 'Sin proceso',
                'personas': len(bucket['personas']),
                **_row(bucket),
            }
            for process_id, bucket in by_process.items()
        ),
        key=lambda row: Decimal(row['horas_total']), reverse=True,
    )
    person_rows = sorted(
        (
            {
                'personal_id': person_id,
                'nombre': (
                    people[person_id].nombre if person_id in people
                    else 'Persona retirada'
                ),
                'puesto': (
                    people[person_id].puesto_principal.nombre
                    if person_id in people and people[person_id].puesto_principal
                    else None
                ),
                'procesos': len(bucket['procesos']),
                **_row(bucket),
            }
            for person_id, bucket in by_person.items()
        ),
        key=lambda row: Decimal(row['horas_total']), reverse=True,
    )
    detail_rows = sorted(
        (
            {
                'personal_id': person_id,
                'nombre': people[person_id].nombre if person_id in people else 'Persona retirada',
                'puesto': (
                    people[person_id].puesto_principal.nombre
                    if person_id in people and people[person_id].puesto_principal else None
                ),
                'proceso_id': process_id,
                'proceso': processes.get(process_id) or 'Sin proceso',
                'horas_sin_valorizar': _hours_text(bucket['sin_valorizar']),
                **_row(bucket),
            }
            for (person_id, process_id), bucket in by_person_process.items()
        ),
        key=lambda row: (row['nombre'].casefold(), row['proceso'].casefold()),
    )
    daily_rows = sorted(
        (
            {
                'fecha': work_date.isoformat(),
                'personal_id': person_id,
                'nombre': people[person_id].nombre if person_id in people else 'Persona retirada',
                'puesto': (
                    people[person_id].puesto_principal.nombre
                    if person_id in people and people[person_id].puesto_principal else None
                ),
                'proceso_id': process_id,
                'proceso': processes.get(process_id) or 'Sin proceso',
                'horas_sin_valorizar_jornal': _hours_text(bucket['sin_valorizar_jornal']),
                'horas_sin_valorizar_extra': _hours_text(bucket['sin_valorizar_extra']),
                **_row(bucket),
                **({
                    'costo_jornal': _money_text(bucket['costo_jornal']),
                    'costo_extra': _money_text(bucket['costo_extra']),
                } if include_cost else {}),
            }
            for (work_date, person_id, process_id), bucket in by_person_process_day.items()
        ),
        key=lambda row: (-int(row['fecha'].replace('-', '')), row['nombre'].casefold(), row['proceso'].casefold()),
    )

    totals = {
        'jornal': sum((bucket['jornal'] for bucket in by_process.values()), Decimal('0')),
        'extra': sum((bucket['extra'] for bucket in by_process.values()), Decimal('0')),
        'costo': sum((bucket['costo'] for bucket in by_process.values()), Decimal('0')),
        'fechas': {record.fecha_trabajo for record in records},
    }
    return {
        'procesos': process_rows,
        'personas': person_rows,
        'detalle': detail_rows,
        'detalle_diario': daily_rows,
        'totales': {
            **_row(totals),
            'personas': len(by_person),
            'procesos': len(by_process),
        },
        'incluye_costo': include_cost,
        # Horas ya trabajadas que todavía no valen nada porque a esa persona le
        # falta el jornal. Se dicen aparte para que el total no aparente ser un
        # costo completo cuando no lo es.
        'sin_valorizar': {
            'horas': _hours_text(unpriced_hours),
            'registros': unpriced_records,
        },
    }


def split_day_hours(personnel_id, work_date, hours):
    """Reparte `hours` en jornal y horas extra según lo ya registrado ese día.

    Devuelve una lista de `(tipo_hora, horas)` sin ceros: si la persona ya
    completó su jornada, todo lo nuevo es H.S.
    """
    already = sum(
        (
            Decimal(record.horas_trabajadas)
            for record in RegistroTareoProduccion.query.filter_by(
                activo=True, personal_id=personnel_id,
                fecha_trabajo=work_date, tipo_hora='JORNAL',
            ).all()
        ),
        Decimal('0'),
    )
    remaining_shift = max(Decimal('0'), JORNAL_HOURS_PER_DAY - already)
    regular = min(hours, remaining_shift)
    overtime = hours - regular
    return [pair for pair in (('JORNAL', regular), ('H.S.', overtime)) if pair[1] > 0]


def daily_labor(work_date):
    """Lo registrado un día, con el total por persona para confirmarlo en voz alta."""
    records = (
        RegistroTareoProduccion.query
        .filter_by(activo=True, fecha_trabajo=work_date)
        .order_by(RegistroTareoProduccion.id)
        .all()
    )
    totals = {}
    for record in records:
        entry = totals.setdefault(record.personal_id, {
            'personal_id': record.personal_id,
            'nombre': record.personal.nombre if record.personal else None,
            'horas': Decimal('0'),
            'registros': 0,
        })
        entry['horas'] += Decimal(record.horas_trabajadas)
        entry['registros'] += 1
    return records, [
        {**entry, 'horas': format(entry['horas'].quantize(HOURS), '.3f')}
        for entry in sorted(totals.values(), key=lambda item: item['nombre'] or '')
    ]
