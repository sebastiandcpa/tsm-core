"""Control de asistencia — padrón, terminales y marcaciones.

Módulo independiente del MES: una persona aquí sólo marca ingreso y salida. No
se relaciona con OT, procesos, asignaciones ni tareo, y por eso tiene su propio
padrón en vez de colgarse de ``personal_produccion``: marca asistencia gente de
oficina que nunca imputa horas a una OT. El obrero de producción puede además
apuntar a su ficha de producción (``production_person_id``), pero ese vínculo
sólo sirve para comparar horas: ningún módulo calcula ni cambia nada del otro.

El origen de los datos es un terminal Hikvision (DS-K1T342). De él se guarda
**sólo la marcación**: quién, cuándo, en qué equipo y en qué sentido. Nunca la
huella, el rostro ni la fotografía del evento; la biometría se queda en el
dispositivo.

``attendance_events`` es un registro histórico: se inserta y no se modifica. La
llave natural del terminal —``UNIQUE(device_id, hikvision_event_id)``— es lo
que permite que el agente reenvíe un rango ya entregado sin duplicar nada.
"""

from datetime import datetime, timezone

from db_config import db


#: Agrupación operativa con la que la planta lee el tablero. No es un rol del
#: sistema ni un centro de costo: sólo ordena la pantalla.
ATTENDANCE_GROUPS = ('OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING', 'UNASSIGNED')

#: Quien llega del terminal y todavía nadie ubicó. El terminal sólo sabe el
#: número de empleado y el nombre: el área la decide RR. HH. después, no el
#: sistema por descarte (revisión 20260928_0072).
UNASSIGNED_GROUP = 'UNASSIGNED'

#: Sentido de la marcación. BREAK_IN/BREAK_OUT quedan reservados para cuando
#: exista la pantalla de descansos; hoy el terminal los reporta y el servicio
#: los normaliza a IN/OUT.
ATTENDANCE_EVENT_TYPES = ('IN', 'OUT')

#: Cómo llegó la marcación. MANUAL existe para la corrección administrativa que
#: vendrá con la pantalla de historial; hoy sólo escribe el terminal.
ATTENDANCE_EVENT_SOURCES = ('DEVICE', 'MANUAL')


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class AttendanceDevice(db.Model):
    """Un terminal de marcación instalado en una puerta."""

    __tablename__ = 'attendance_devices'
    __table_args__ = (
        db.Index('ix_attendance_devices_active', 'active'),
    )

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False)
    model = db.Column(db.String(60), nullable=False, default='DS-K1T342')
    location = db.Column(db.String(120), nullable=False, default='')
    #: Número de serie del equipo, tal como lo publica ISAPI. Identifica al
    #: terminal cuando el agente entrega eventos de varias puertas.
    serial_number = db.Column(db.String(80), nullable=True, unique=True)
    ip_address = db.Column(db.String(45), nullable=True)
    #: Hash del token con el que el agente se autentica al entregar eventos.
    #: Nunca se guarda el token en claro: se muestra una sola vez al emitirlo.
    ingest_token_hash = db.Column(db.String(255), nullable=True)
    active = db.Column(db.Boolean, nullable=False, default=True)
    #: Última vez que el agente habló con la API, haya traído eventos o no. Es
    #: la señal de «conectado» del tablero: sin ella no se puede distinguir un
    #: terminal caído de una jornada sin movimiento.
    last_seen_at = db.Column(db.DateTime, nullable=True)
    #: Marcación más reciente aceptada de este terminal.
    last_event_at = db.Column(db.DateTime, nullable=True)
    sync_requested_at = db.Column(db.DateTime, nullable=True)
    sync_completed_at = db.Column(db.DateTime, nullable=True)
    sync_created_count = db.Column(db.Integer, nullable=True)
    sync_updated_count = db.Column(db.Integer, nullable=True)
    agent_status = db.Column(db.String(30), nullable=True)
    agent_reported_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utc_now)

    events = db.relationship('AttendanceEvent', back_populates='device')


class AttendancePerson(db.Model):
    """Una persona del padrón de asistencia.

    ``hikvision_person_id`` es el ``employeeNo`` del terminal: la llave que
    viaja en cada evento. Sin ella una marcación no se puede atribuir, así que
    es única y obligatoria.
    """

    __tablename__ = 'attendance_people'
    __table_args__ = (
        db.CheckConstraint(
            "attendance_group IN ('OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING', 'UNASSIGNED')",
            name='ck_attendance_people_group',
        ),
        db.CheckConstraint(
            "payroll_type IS NULL OR payroll_type IN ('PLANILLA', 'RHP')",
            name='ck_attendance_people_payroll',
        ),
        db.CheckConstraint(
            "worker_category IS NULL OR worker_category IN ('OBRERO', 'EMPLEADO', 'VIGILANTE')",
            name='ck_attendance_people_category',
        ),
        db.Index('ix_attendance_people_group', 'attendance_group', 'active'),
        # Una ficha de producción pertenece a un solo obrero del marcador.
        db.Index('uq_attendance_people_production_person', 'production_person_id', unique=True),
    )

    id = db.Column(db.Integer, primary_key=True)
    hikvision_person_id = db.Column(db.String(64), nullable=False, unique=True)
    name = db.Column(db.String(120), nullable=False)
    document = db.Column(db.String(20), nullable=False, default='')
    attendance_group = db.Column(db.String(20), nullable=False)
    position = db.Column(db.String(120), nullable=True)
    report_company = db.Column(db.String(120), nullable=True)
    report_contract = db.Column(db.String(80), nullable=True)
    #: Planilla o recibo por honorarios. Ordena el tareo: planilla primero.
    payroll_type = db.Column(db.String(10), nullable=True)
    #: Obrero, empleado o vigilante, como la clasifica RR. HH.
    worker_category = db.Column(db.String(12), nullable=True)
    #: Sólo día y mes importan para el aviso de cumpleaños; se guarda la fecha
    #: completa porque es como la lleva RR. HH.
    birth_date = db.Column(db.Date, nullable=True)
    #: Una persona inactiva conserva su historial y deja de aparecer en el
    #: tablero del día. Sus marcaciones pasadas no se tocan.
    active = db.Column(db.Boolean, nullable=False, default=True)
    inactive_since = db.Column(db.Date, nullable=True)
    inactive_reason = db.Column(db.String(500), nullable=True)
    #: Ficha de ``personal_produccion`` del mismo obrero. La elige una persona
    #: (services/attendance_labor_comparison) y sólo se usa para comparar las
    #: horas del marcador con las cargadas a OT. Nula en oficina y grating.
    production_person_id = db.Column(
        db.Integer,
        db.ForeignKey('personal_produccion.id', ondelete='SET NULL'),
        nullable=True,
    )
    created_at = db.Column(db.DateTime, nullable=False, default=utc_now)
    updated_at = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now
    )

    events = db.relationship('AttendanceEvent', back_populates='person')
    shift_assignments = db.relationship('AttendanceShiftAssignment', back_populates='person', order_by='AttendanceShiftAssignment.starts_on')


class AttendancePersonStatusChange(db.Model):
    """Manual status decisions, retained when the person is reactivated."""

    __tablename__ = 'attendance_person_status_changes'
    id = db.Column(db.Integer, primary_key=True)
    person_id = db.Column(db.Integer, db.ForeignKey('attendance_people.id', ondelete='RESTRICT'), nullable=False)
    active = db.Column(db.Boolean, nullable=False)
    effective_on = db.Column(db.Date, nullable=False)
    reason = db.Column(db.String(500), nullable=False, default='')
    changed_by = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utc_now)


#: Horario que rige a quien no tiene uno asignado para esa fecha. Planta cubre
#: producción y grating; oficina, los dos grupos de oficina.
ATTENDANCE_SCHEDULE_SCOPES = ('PLANT', 'OFFICE')


class AttendanceSchedule(db.Model):
    """Un horario de trabajo: qué días se trabaja y en qué franja.

    Es un catálogo que administra RR. HH. Los dos horarios con
    ``default_scope`` son los habituales —planta y oficina—; el resto son
    turnos nocturnos o excepciones individuales (quien entra a las 8:00 en vez
    de a las 7:00, quien viene el sábado sólo por la mañana) y se asignan por
    persona con vigencia.

    Cambiar un horario cambia el cálculo de todas las jornadas que lo usan,
    también las pasadas. Para un cambio que rige desde una fecha se crea otro
    horario y se asigna desde esa fecha.
    """

    __tablename__ = 'attendance_schedules'
    __table_args__ = (
        db.CheckConstraint(
            "default_scope IS NULL OR default_scope IN ('PLANT', 'OFFICE')",
            name='ck_attendance_schedule_scope',
        ),
        db.UniqueConstraint('name', name='uq_attendance_schedule_name'),
        db.UniqueConstraint('default_scope', name='uq_attendance_schedule_scope'),
    )

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False)
    default_scope = db.Column(db.String(10), nullable=True)
    active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utc_now)
    updated_at = db.Column(db.DateTime, nullable=False, default=utc_now, onupdate=utc_now)

    days = db.relationship(
        'AttendanceScheduleDay', back_populates='schedule',
        cascade='all, delete-orphan', order_by='AttendanceScheduleDay.weekday',
    )


class AttendanceScheduleDay(db.Model):
    """La franja de un día de la semana dentro de un horario.

    Los minutos se cuentan desde la medianoche del día de la jornada. Una
    salida menor o igual a la entrada cae al día siguiente: así se escribe un
    turno de 19:00 a 04:00. El refrigerio sigue la misma regla. Un día de la
    semana sin fila no tiene jornada programada.
    """

    __tablename__ = 'attendance_schedule_days'
    __table_args__ = (
        db.UniqueConstraint('schedule_id', 'weekday', name='uq_attendance_schedule_weekday'),
        db.CheckConstraint('weekday >= 0 AND weekday <= 6', name='ck_attendance_schedule_weekday'),
        db.CheckConstraint(
            'start_minute >= 0 AND start_minute < 1440 AND end_minute >= 0 AND end_minute < 1440',
            name='ck_attendance_schedule_minutes',
        ),
        db.CheckConstraint(
            '(break_start_minute IS NULL AND break_end_minute IS NULL) OR '
            '(break_start_minute >= 0 AND break_start_minute < 1440 '
            'AND break_end_minute >= 0 AND break_end_minute < 1440)',
            name='ck_attendance_schedule_break',
        ),
        db.CheckConstraint(
            'jornal_minutes >= 0 AND jornal_minutes <= 1440',
            name='ck_attendance_schedule_jornal',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    schedule_id = db.Column(
        db.Integer, db.ForeignKey('attendance_schedules.id', ondelete='CASCADE'), nullable=False,
    )
    #: 0 = lunes … 6 = domingo, como ``date.weekday()``.
    weekday = db.Column(db.Integer, nullable=False)
    start_minute = db.Column(db.Integer, nullable=False)
    end_minute = db.Column(db.Integer, nullable=False)
    break_start_minute = db.Column(db.Integer, nullable=True)
    break_end_minute = db.Column(db.Integer, nullable=True)
    #: Tope de jornal del día. Lo trabajado por encima es hora extra.
    jornal_minutes = db.Column(db.Integer, nullable=False)

    schedule = db.relationship('AttendanceSchedule', back_populates='days')


class AttendanceScheduleVersion(db.Model):
    """The rule that applied from a plant date onward."""

    __tablename__ = 'attendance_schedule_versions'
    __table_args__ = (db.UniqueConstraint('schedule_id', 'effective_on', name='uq_attendance_schedule_version_day'),)
    id = db.Column(db.Integer, primary_key=True)
    schedule_id = db.Column(db.Integer, db.ForeignKey('attendance_schedules.id', ondelete='CASCADE'), nullable=False)
    effective_on = db.Column(db.Date, nullable=False)
    payload_json = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utc_now)


class AttendanceShiftAssignment(db.Model):
    """Horario de una persona durante un rango de fechas de jornada.

    Fuera de los rangos asignados rige el horario habitual de su grupo.
    ``shift_code`` es el turno nocturno fijo de la versión anterior; se
    conserva sólo como rastro de lo que se migró a ``schedule_id``.
    """

    __tablename__ = 'attendance_shift_assignments'
    __table_args__ = (
        db.CheckConstraint('ends_on IS NULL OR ends_on >= starts_on', name='ck_attendance_shift_dates'),
        db.Index('ix_attendance_shift_person_dates', 'person_id', 'starts_on', 'ends_on'),
    )
    id = db.Column(db.Integer, primary_key=True)
    person_id = db.Column(db.Integer, db.ForeignKey('attendance_people.id', ondelete='RESTRICT'), nullable=False)
    schedule_id = db.Column(
        db.Integer, db.ForeignKey('attendance_schedules.id', ondelete='RESTRICT'), nullable=False,
    )
    shift_code = db.Column(db.String(20), nullable=True)
    starts_on = db.Column(db.Date, nullable=False)
    ends_on = db.Column(db.Date, nullable=True)
    person = db.relationship('AttendancePerson', back_populates='shift_assignments')
    schedule = db.relationship('AttendanceSchedule')


#: Por qué una persona no marcó, o marcó incompleto. No son estados del
#: sistema: son las razones que RR. HH. usa para cerrar una jornada.
ATTENDANCE_JUSTIFICATION_REASONS = (
    'OBRA', 'COMISION', 'PERMISO', 'VACACIONES', 'DESCANSO_MEDICO', 'FALTA', 'OTRO',
)

#: Motivos en los que la persona **sí trabajó**, sólo que lejos del terminal.
#: Son los únicos que admiten horas cargadas a mano: nadie trabaja durante sus
#: vacaciones, y dejar cargar horas ahí convierte el reporte en ficción.
ATTENDANCE_WORKED_ELSEWHERE = ('OBRA', 'COMISION')


class AttendanceJustification(db.Model):
    """Por qué una jornada no tiene marcaciones, y qué se trabajó ese día.

    Existe porque la lectura de la puerta no alcanza: quien se fue a obra
    trabajó, pero el terminal no lo vio, y sin esto el tablero lo acusa de
    faltar. Una justificación no toca ninguna marcación —``attendance_events``
    sigue siendo el registro intacto del equipo—: se guarda al lado, con quién
    la registró y cuándo.

    Las horas que trae, cuando las trae, son **cargadas a mano**. Se informan
    siempre como tales y nunca se mezclan con lo que entregó el terminal.
    """

    __tablename__ = 'attendance_justifications'
    __table_args__ = (
        db.UniqueConstraint('person_id', 'day', name='uq_attendance_justification_day'),
        db.CheckConstraint(
            "reason IN ('OBRA', 'COMISION', 'PERMISO', 'VACACIONES', "
            "'DESCANSO_MEDICO', 'FALTA', 'OTRO')",
            name='ck_attendance_justification_reason',
        ),
        db.CheckConstraint(
            'jornal_minutes >= 0 AND jornal_minutes <= 1440 '
            'AND overtime_minutes >= 0 AND overtime_minutes <= 1440',
            name='ck_attendance_justification_minutes',
        ),
        db.Index('ix_attendance_justifications_day', 'day'),
    )

    id = db.Column(db.Integer, primary_key=True)
    person_id = db.Column(
        db.Integer,
        db.ForeignKey('attendance_people.id', ondelete='RESTRICT'),
        nullable=False,
    )
    #: Día de jornada de planta, no instante: una justificación cubre el día.
    day = db.Column(db.Date, nullable=False)
    reason = db.Column(db.String(20), nullable=False)
    note = db.Column(db.String(500), nullable=False, default='')
    jornal_minutes = db.Column(db.Integer, nullable=False, default=0)
    overtime_minutes = db.Column(db.Integer, nullable=False, default=0)
    #: Quién responde por el dato. Es lo que separa un registro de una opinión.
    created_by = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True,
    )
    created_at = db.Column(db.DateTime, nullable=False, default=utc_now)
    updated_at = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now
    )

    person = db.relationship('AttendancePerson')
    #: Quién la registró. Se conserva el registro aunque el usuario se borre.
    author = db.relationship('Usuario', foreign_keys=[created_by])

    @property
    def worked_elsewhere(self):
        return self.reason in ATTENDANCE_WORKED_ELSEWHERE


#: Modalidad de pago y categoría del personal.
ATTENDANCE_PAYROLL_TYPES = ('PLANILLA', 'RHP')
ATTENDANCE_WORKER_CATEGORIES = ('OBRERO', 'EMPLEADO', 'VIGILANTE')


class AttendanceTimesheetAdjustment(db.Model):
    """Horas del tareo que RR. HH. fijó a mano para una persona y un día.

    El tareo se calcula de las marcaciones; esto lo reemplaza para ese día
    cuando la lectura de la puerta no alcanza —olvidó marcar la salida, estuvo
    de vacaciones pagadas—. Las marcaciones no se tocan: el ajuste vive al
    lado, con lo que decía el cálculo en ese momento, quién lo cambió y cuándo.
    En domingo y feriado las horas extras son las del dominical.
    """

    __tablename__ = 'attendance_timesheet_adjustments'
    __table_args__ = (
        db.UniqueConstraint('person_id', 'day', name='uq_attendance_timesheet_adjustment_day'),
        db.CheckConstraint(
            'jornal_minutes >= 0 AND jornal_minutes <= 1440 '
            'AND overtime_minutes >= 0 AND overtime_minutes <= 1440',
            name='ck_attendance_timesheet_adjustment_minutes',
        ),
        db.Index('ix_attendance_timesheet_adjustments_day', 'day'),
    )

    id = db.Column(db.Integer, primary_key=True)
    person_id = db.Column(
        db.Integer, db.ForeignKey('attendance_people.id', ondelete='RESTRICT'), nullable=False,
    )
    day = db.Column(db.Date, nullable=False)
    jornal_minutes = db.Column(db.Integer, nullable=False, default=0)
    overtime_minutes = db.Column(db.Integer, nullable=False, default=0)
    #: Lo que decía el cálculo al ajustar: es la mitad de «de cuánto a cuánto».
    calculated_jornal_minutes = db.Column(db.Integer, nullable=False, default=0)
    calculated_overtime_minutes = db.Column(db.Integer, nullable=False, default=0)
    note = db.Column(db.String(500), nullable=False, default='')
    updated_by = db.Column(
        db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True,
    )
    created_at = db.Column(db.DateTime, nullable=False, default=utc_now)
    updated_at = db.Column(db.DateTime, nullable=False, default=utc_now, onupdate=utc_now)

    person = db.relationship('AttendancePerson')
    author = db.relationship('Usuario', foreign_keys=[updated_by])


class AttendanceTimesheetAdjustmentChange(db.Model):
    """Immutable history of manual tareo values and resets."""

    __tablename__ = 'attendance_timesheet_adjustment_changes'
    id = db.Column(db.Integer, primary_key=True)
    person_id = db.Column(db.Integer, db.ForeignKey('attendance_people.id', ondelete='RESTRICT'), nullable=False)
    day = db.Column(db.Date, nullable=False)
    jornal_minutes = db.Column(db.Integer, nullable=True)
    overtime_minutes = db.Column(db.Integer, nullable=True)
    note = db.Column(db.String(500), nullable=False, default='')
    action = db.Column(db.String(10), nullable=False)
    changed_by = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utc_now)
    author = db.relationship('Usuario', foreign_keys=[changed_by])


class AttendanceTimesheetPeriod(db.Model):
    """Review state and immutable approved snapshot for an exact period/group."""

    __tablename__ = 'attendance_timesheet_periods'
    __table_args__ = (
        db.UniqueConstraint('starts_on', 'ends_on', 'attendance_group', name='uq_attendance_timesheet_period'),
    )
    id = db.Column(db.Integer, primary_key=True)
    starts_on = db.Column(db.Date, nullable=False)
    ends_on = db.Column(db.Date, nullable=False)
    attendance_group = db.Column(db.String(20), nullable=False, default='')
    status = db.Column(db.String(12), nullable=False, default='DRAFT')
    snapshot_json = db.Column(db.Text, nullable=True)
    report_snapshot_json = db.Column(db.Text, nullable=True)
    updated_by = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True)
    updated_at = db.Column(db.DateTime, nullable=False, default=utc_now, onupdate=utc_now)


class AttendanceIssueResolution(db.Model):
    """Human review of a specific detected attendance anomaly."""

    __tablename__ = 'attendance_issue_resolutions'
    __table_args__ = (db.UniqueConstraint('person_id', 'day', 'issue', name='uq_attendance_issue_resolution'),)
    id = db.Column(db.Integer, primary_key=True)
    person_id = db.Column(db.Integer, db.ForeignKey('attendance_people.id', ondelete='RESTRICT'), nullable=False)
    day = db.Column(db.Date, nullable=False)
    issue = db.Column(db.String(30), nullable=False)
    status = db.Column(db.String(12), nullable=False, default='PENDING')
    note = db.Column(db.String(500), nullable=False, default='')
    updated_by = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True)
    updated_at = db.Column(db.DateTime, nullable=False, default=utc_now, onupdate=utc_now)
    reviewer = db.relationship('Usuario', foreign_keys=[updated_by])


class AttendanceReportHoliday(db.Model):
    """Día marcado expresamente como feriado en reportes de asistencia."""

    __tablename__ = 'attendance_report_holidays'
    day = db.Column(db.Date, primary_key=True)
    name = db.Column(db.String(120), nullable=False)


class AttendanceEvent(db.Model):
    """Una marcación tal como la entregó el terminal. Histórica e inmutable."""

    __tablename__ = 'attendance_events'
    __table_args__ = (
        db.UniqueConstraint(
            'device_id',
            'hikvision_event_id',
            name='uq_attendance_events_device_serial',
        ),
        db.CheckConstraint(
            "event_type IN ('IN', 'OUT')",
            name='ck_attendance_events_type',
        ),
        db.CheckConstraint(
            "source IN ('DEVICE', 'MANUAL')",
            name='ck_attendance_events_source',
        ),
        db.Index('ix_attendance_events_occurred_at', 'occurred_at'),
        db.Index('ix_attendance_events_person_occurred', 'person_id', 'occurred_at'),
    )

    id = db.Column(db.Integer, primary_key=True)
    person_id = db.Column(
        db.Integer,
        db.ForeignKey('attendance_people.id', ondelete='RESTRICT'),
        nullable=False,
    )
    device_id = db.Column(
        db.Integer,
        db.ForeignKey('attendance_devices.id', ondelete='RESTRICT'),
        nullable=False,
    )
    #: ``serialNo`` del evento ISAPI. Correlativo por terminal; es lo único que
    #: permite deduplicar una reentrega.
    hikvision_event_id = db.Column(db.BigInteger, nullable=True)
    #: Instante de la marcación en UTC, convertido desde la hora del terminal.
    occurred_at = db.Column(db.DateTime, nullable=False)
    event_type = db.Column(db.String(10), nullable=False)
    #: Cuándo lo recibió la API. Separado de ``occurred_at`` para poder medir
    #: el retraso del agente sin tocar el hecho registrado.
    received_at = db.Column(db.DateTime, nullable=False, default=utc_now)
    source = db.Column(db.String(10), nullable=False, default='DEVICE')
    #: False cuando el terminal declaró el sentido y True cuando se dedujo por
    #: alternancia. Nulo en las marcaciones anteriores a esta columna: esas se
    #: dedujeron por día de calendario y se vuelven a leer por jornada.
    direction_inferred = db.Column(db.Boolean, nullable=True)
    #: Se recibió mientras RR. HH. mantenía a la persona inactiva. No cambia
    #: al reactivarla: la alerta forma parte de la evidencia del evento.
    inactive_at_ingest = db.Column(db.Boolean, nullable=False, default=False)

    person = db.relationship('AttendancePerson', back_populates='events')
    device = db.relationship('AttendanceDevice', back_populates='events')
