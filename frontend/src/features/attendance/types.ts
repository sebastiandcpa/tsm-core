
export type AttendanceGroup = 'OFFICE_SAC' | 'OFFICE_GROUP' | 'PRODUCTION' | 'GRATING' | 'UNASSIGNED'

export type AttendanceEventType = 'IN' | 'OUT'

export interface DaySchedule {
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
  schedule?: DaySchedule
  calculated?: { rawMinutes: number; jornalMinutes: number; overtimeMinutes: number; specialMinutes: number; lateMinutes: number }
}

export interface AttendanceDevice {
  id: number
  name: string
  model: string
  location: string
  serialNumber: string | null
  status: 'ONLINE' | 'OFFLINE'
  paired: boolean
  lastSeenAt: string | null
  lastEventAt: string | null
}

export interface AttendanceEvent {
  id: string
  personId: number
  deviceId: number
  hikvisionEventId: number | null
  occurredAt: string
  eventType: AttendanceEventType
  receivedAt: string
  workday?: string | null
}

export type PresenceStatus = 'IN_PLANT' | 'LEFT' | 'NO_RECORD' | 'JUSTIFIED'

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

export const WORKED_ELSEWHERE: JustificationReason[] = ['OBRA', 'COMISION']

export interface AttendanceJustification {
  personId: number
  day: string
  reason: JustificationReason
  note: string
  jornalMinutes: number
  overtimeMinutes: number
  manual: boolean
  registeredBy: string | null
  updatedAt: string | null
}

export interface PresenceRow {
  person: AttendancePerson
  status: PresenceStatus
  justification?: AttendanceJustification
  firstIn: string | null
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
  UNASSIGNED: 'Sin asignar',
}

export const GROUP_ORDER: AttendanceGroup[] = ['OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING', 'UNASSIGNED']

export const attendanceCompanyLabel = (value: string) => value === 'TSMG SAC' ? 'TSM GROUP' : value

export const STATUS_LABELS: Record<PresenceStatus, string> = {
  IN_PLANT: 'En planta',
  LEFT: 'Fuera de planta',
  NO_RECORD: 'Sin registro hoy',
  JUSTIFIED: 'Justificada',
}

export const ATTENDANCE_VIEW_PERMISSION = 'attendance.view'

export const ATTENDANCE_JUSTIFY_PERMISSION = 'attendance.justify'

export const ATTENDANCE_DEVICES_PERMISSION = 'attendance.devices.manage'

export const ATTENDANCE_ISSUE_LABELS: Record<string, string> = {
  MISSING_IN: 'Falta ingreso', MISSING_OUT: 'Falta salida', REPEATED_IN: 'Ingresos consecutivos',
  OUT_BEFORE_IN: 'Salida anterior al ingreso', DUPLICATE_MARK: 'Marcación duplicada',
  LATE: 'Ingreso tardío', NO_RECORD: 'Sin registro por verificar', INACTIVE_MARK: 'Marcación recibida durante baja',
}
