"""Control de asistencia — padrón, terminales y marcaciones.

Módulo independiente del MES: una persona aquí sólo marca ingreso y salida. No
se relaciona con OT, procesos, asignaciones ni tareo, y por eso tiene su propio
padrón en vez de colgarse de ``personal_produccion``: marca asistencia gente de
oficina que nunca imputa horas a una OT.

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
ATTENDANCE_GROUPS = ('OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING')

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
            "attendance_group IN ('OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING')",
            name='ck_attendance_people_group',
        ),
        db.Index('ix_attendance_people_group', 'attendance_group', 'active'),
    )

    id = db.Column(db.Integer, primary_key=True)
    hikvision_person_id = db.Column(db.String(64), nullable=False, unique=True)
    name = db.Column(db.String(120), nullable=False)
    document = db.Column(db.String(20), nullable=False, default='')
    attendance_group = db.Column(db.String(20), nullable=False)
    position = db.Column(db.String(120), nullable=True)
    report_company = db.Column(db.String(120), nullable=True)
    report_contract = db.Column(db.String(80), nullable=True)
    #: Una persona inactiva conserva su historial y deja de aparecer en el
    #: tablero del día. Sus marcaciones pasadas no se tocan.
    active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utc_now)
    updated_at = db.Column(
        db.DateTime, nullable=False, default=utc_now, onupdate=utc_now
    )

    events = db.relationship('AttendanceEvent', back_populates='person')
    shift_assignments = db.relationship('AttendanceShiftAssignment', back_populates='person', order_by='AttendanceShiftAssignment.starts_on')


class AttendanceShiftAssignment(db.Model):
    """Turno nocturno de una persona durante un rango de fechas de jornada."""

    __tablename__ = 'attendance_shift_assignments'
    __table_args__ = (
        db.CheckConstraint("shift_code IN ('NIGHT_19_04', 'NIGHT_18_03')", name='ck_attendance_shift_code'),
        db.CheckConstraint('ends_on IS NULL OR ends_on >= starts_on', name='ck_attendance_shift_dates'),
        db.Index('ix_attendance_shift_person_dates', 'person_id', 'starts_on', 'ends_on'),
    )
    id = db.Column(db.Integer, primary_key=True)
    person_id = db.Column(db.Integer, db.ForeignKey('attendance_people.id', ondelete='RESTRICT'), nullable=False)
    shift_code = db.Column(db.String(20), nullable=False)
    starts_on = db.Column(db.Date, nullable=False)
    ends_on = db.Column(db.Date, nullable=True)
    person = db.relationship('AttendancePerson', back_populates='shift_assignments')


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

    person = db.relationship('AttendancePerson', back_populates='events')
    device = db.relationship('AttendanceDevice', back_populates='events')
