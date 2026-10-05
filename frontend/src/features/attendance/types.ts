/**
 * Control de asistencia — contratos del módulo.
 *
 * Reflejan las tablas `attendance_people`, `attendance_devices` y
 * `attendance_events` que publica `/api/v1/attendance`. El módulo es
 * independiente del MES: una persona aquí sólo marca asistencia; no se
 * relaciona con OT, procesos ni asignaciones. No se guarda biometría ni
 * fotografía: sólo la marcación.
 */

export type AttendanceGroup = 'OFFICE_SAC' | 'OFFICE_GROUP' | 'PRODUCTION' | 'GRATING' | 'UNASSIGNED'

/** BREAK_OUT / BREAK_IN quedan reservados para una fase posterior. */
export type AttendanceEventType = 'IN' | 'OUT'

/**
 * Horario de una persona en la jornada que se muestra, ya resuelto por el
 * servidor: su horario asignado o, si no tiene, el habitual de su grupo.
 * Los instantes son absolutos, así un turno de 19:00 a 04:00 termina al día
 * siguiente sin que la pantalla tenga que adivinarlo.
 */
export interface DaySchedule {
  /** Jornada, `AAAA-MM-DD`. De madrugada, la del turno noche de ayer. */
  workday: string
  name: string
  label: string
  scheduled: boolean
  start: string
  end: string
  breakStart: string | null
  breakEnd: string | null
  jornalMinutes: number
}

export interface AttendancePerson {
  id: number
  hikvisionPersonId: string
  name: string
  document: string
  group: AttendanceGroup
  position?: string
  active: boolean
  /** Sólo en el tablero del día. */
  schedule?: DaySchedule
  calculated?: { rawMinutes: number; jornalMinutes: number; overtimeMinutes: number; specialMinutes: number; lateMinutes: number }
}

export interface AttendanceDevice {
  id: number
  name: string
  model: string
  location: string
  serialNumber: string | null
  /**
   * ONLINE mientras el agente del terminal siga reportando. No es un campo
   * guardado: lo resuelve el servidor contra el último contacto, de modo que
   * un equipo caído se distingue de una jornada sin movimiento.
   */
  status: 'ONLINE' | 'OFFLINE'
  /** Ya tiene token de agente emitido: está listo para entregar marcaciones. */
  paired: boolean
  lastSeenAt: string | null
  lastEventAt: string | null
}

/** Evento original del dispositivo. Es histórico: nunca se modifica. */
export interface AttendanceEvent {
  id: string
  personId: number
  deviceId: number
  /**
   * `serialNo` del terminal. Único por dispositivo
   * —UNIQUE(device_id, hikvision_event_id)—: es lo que hace idempotente la
   * reentrega de un rango. Nulo en una corrección administrativa.
   */
  hikvisionEventId: number | null
  occurredAt: string
  /** Sentido leído en su jornada: la salida de madrugada del turno noche es salida. */
  eventType: AttendanceEventType
  receivedAt: string
  /** Jornada a la que pertenece, `AAAA-MM-DD`; no siempre su día de calendario. */
  workday?: string | null
}

export type PresenceStatus = 'IN_PLANT' | 'LEFT' | 'NO_RECORD' | 'JUSTIFIED'

/**
 * Por qué una jornada no tiene marcaciones, o las tiene incompletas.
 *
 * Las dos primeras son trabajo fuera de planta —ahí sí se pueden cargar horas
 * a mano—; el resto explican una ausencia y no llevan horas. La lista la
 * gobierna el servidor (`models/asistencia.py`).
 */
export type JustificationReason =
  | 'OBRA' | 'COMISION' | 'PERMISO' | 'VACACIONES' | 'DESCANSO_MEDICO' | 'FALTA' | 'OTRO'

export const JUSTIFICATION_LABELS: Record<JustificationReason, string> = {
  OBRA: 'En obra',
  COMISION: 'Comisión de servicio',
  PERMISO: 'Permiso',
  VACACIONES: 'Vacaciones',
  DESCANSO_MEDICO: 'Descanso médico',
  FALTA: 'Falta',
  OTRO: 'Otro motivo',
}

/** Motivos en los que la persona trabajó, sólo que lejos del terminal. */
export const WORKED_ELSEWHERE: JustificationReason[] = ['OBRA', 'COMISION']

export interface AttendanceJustification {
  personId: number
  day: string
  reason: JustificationReason
  note: string
  /** Horas cargadas a mano. Cero cuando el motivo no admite horas. */
  jornalMinutes: number
  overtimeMinutes: number
  /** Trae horas cargadas por una persona, no leídas del terminal. */
  manual: boolean
  registeredBy: string | null
  updatedAt: string | null
}

/** Vista del día de una persona: ingreso inicial y salida actual/final. */
export interface PresenceRow {
  person: AttendancePerson
  status: PresenceStatus
  /** La jornada explicada, si alguien la justificó. */
  justification?: AttendanceJustification
  firstIn: string | null
  /** Sólo existe cuando la última marcación del día es una salida. */
  lastOut: string | null
  lastEventAt: string | null
  eventCount: number
}

export interface AttendanceDayRecord {
  date: string
  firstIn: string | null
  lastOut: string | null
}

export const GROUP_LABELS: Record<AttendanceGroup, string> = {
  OFFICE_SAC: 'Oficina SAC',
  OFFICE_GROUP: 'Oficina GROUP',
  PRODUCTION: 'Producción Telecom',
  GRATING: 'Producción Grating',
  // Llegó del terminal y RR. HH. todavía no lo ubicó.
  UNASSIGNED: 'Sin asignar',
}

export const GROUP_ORDER: AttendanceGroup[] = ['OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING', 'UNASSIGNED']

/** Nombre visible aprobado; el identificador guardado de empresa se conserva. */
export const attendanceCompanyLabel = (value: string) => value === 'TSMG SAC' ? 'TSM GROUP' : value

export const STATUS_LABELS: Record<PresenceStatus, string> = {
  IN_PLANT: 'En planta',
  LEFT: 'Fuera de planta',
  NO_RECORD: 'Sin registro hoy',
  JUSTIFIED: 'Justificada',
}

/**
 * Permiso de visibilidad del módulo, declarado en `utils/rbac_catalog`
 * (MODULE_CATALOG) y concedido a RR. HH., Gerencia, Administración y el
 * administrador del sistema. Gerencia y Administración se quedan aquí: miran
 * el módulo sin poder cambiarlo.
 */
export const ATTENDANCE_VIEW_PERMISSION = 'attendance.view'

/**
 * Cerrar una jornada con su motivo. Es el trabajo diario de RR. HH. y por eso
 * va aparte de `attendance.manage`, que lleva padrón, turnos y feriados.
 */
export const ATTENDANCE_JUSTIFY_PERMISSION = 'attendance.justify'

/**
 * Los terminales. Dar de alta un equipo o rotar el token del agente deja
 * marcaciones sin entregar si sale mal: es soporte, no personal, y por eso
 * RR. HH. administra el resto del módulo sin llegar a esta pestaña.
 */
export const ATTENDANCE_DEVICES_PERMISSION = 'attendance.devices.manage'

/** Incidencias de una jornada, como las nombra la pantalla. */
export const ATTENDANCE_ISSUE_LABELS: Record<string, string> = {
  MISSING_IN: 'Falta ingreso', MISSING_OUT: 'Falta salida', REPEATED_IN: 'Ingresos consecutivos',
  OUT_BEFORE_IN: 'Salida anterior al ingreso', DUPLICATE_MARK: 'Marcación duplicada',
  LATE: 'Ingreso tardío', NO_RECORD: 'Sin registro por verificar', INACTIVE_MARK: 'Marcación recibida durante baja',
}
