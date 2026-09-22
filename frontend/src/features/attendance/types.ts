/**
 * Control de asistencia — contratos del módulo.
 *
 * Reflejan las tablas `attendance_people`, `attendance_devices` y
 * `attendance_events` que publica `/api/v1/attendance`. El módulo es
 * independiente del MES: una persona aquí sólo marca asistencia; no se
 * relaciona con OT, procesos ni asignaciones. No se guarda biometría ni
 * fotografía: sólo la marcación.
 */

export type AttendanceGroup = 'OFFICE_SAC' | 'OFFICE_GROUP' | 'PRODUCTION' | 'GRATING'

/** BREAK_OUT / BREAK_IN quedan reservados para una fase posterior. */
export type AttendanceEventType = 'IN' | 'OUT'

export interface AttendancePerson {
  id: number
  hikvisionPersonId: string
  name: string
  document: string
  group: AttendanceGroup
  position?: string
  active: boolean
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
  eventType: AttendanceEventType
  receivedAt: string
}

export type PresenceStatus = 'IN_PLANT' | 'LEFT' | 'NO_RECORD'

/** Vista del día de una persona: ingreso inicial y salida actual/final. */
export interface PresenceRow {
  person: AttendancePerson
  status: PresenceStatus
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
  PRODUCTION: 'Producción',
  GRATING: 'Grating',
}

export const GROUP_ORDER: AttendanceGroup[] = ['OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING']

export const STATUS_LABELS: Record<PresenceStatus, string> = {
  IN_PLANT: 'En planta',
  LEFT: 'Fuera de planta',
  NO_RECORD: 'Sin registro hoy',
}

/**
 * Permiso de visibilidad del módulo, declarado en `utils/rbac_catalog`
 * (MODULE_CATALOG) y concedido a Gerencia, Administración y el administrador
 * del sistema. Las acciones
 * posteriores —exportación, corrección de marcaciones— estrenarán sus propias
 * llaves cuando existan esas pantallas.
 */
export const ATTENDANCE_VIEW_PERMISSION = 'attendance.view'
