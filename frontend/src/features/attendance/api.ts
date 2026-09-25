import { deleteJson, getJson, putJson } from '../../shared/api/client'
import type {
  AttendanceDayRecord,
  AttendanceDevice,
  AttendanceEvent,
  AttendanceGroup,
  AttendanceJustification,
  AttendancePerson,
  DaySchedule,
  JustificationReason,
} from './types'

/**
 * Contratos de `/api/v1/attendance`.
 *
 * El servidor publica el hecho registrado —quién marcó, cuándo y en qué
 * sentido— y la pantalla deriva de ahí el estado del día (ver `presence.ts`).
 * La derivación vive en el cliente porque es la misma regla que el reloj de la
 * cabecera necesita recalcular cada segundo sin volver a pedir nada.
 */

interface ScheduleWindowDto {
  workday: string
  name: string
  label: string
  scheduled: boolean
  start: string
  end: string
  break_start: string | null
  break_end: string | null
  jornal_minutes: number
}

interface PersonDto {
  id: number
  hikvision_person_id: string
  name: string
  document: string
  group: AttendanceGroup
  position: string | null
  active: boolean
  schedule?: ScheduleWindowDto
  calculated?: { raw_minutes: number; jornal_minutes: number; overtime_minutes: number; special_minutes: number; late_minutes: number }
}

interface EventDto {
  id: string
  person_id: number
  device_id: number
  hikvision_event_id: number | null
  occurred_at: string
  event_type: 'IN' | 'OUT'
  workday?: string | null
  received_at: string
  source: 'DEVICE' | 'MANUAL'
}

interface DeviceDto {
  id: number
  name: string
  model: string
  location: string
  serial_number: string | null
  status: 'ONLINE' | 'OFFLINE'
  active: boolean
  paired: boolean
  last_seen_at: string | null
  last_event_at: string | null
}

interface JustificationDto {
  person_id: number
  day: string
  reason: JustificationReason
  note: string
  jornal_minutes: number
  overtime_minutes: number
  manual: boolean
  registered_by: string | null
  updated_at: string | null
}

interface TodayDto {
  date: string
  server_time: string
  people: PersonDto[]
  events: EventDto[]
  devices: DeviceDto[]
  justifications?: JustificationDto[]
}

export interface AttendanceSnapshot {
  date: string
  serverTime: string
  people: AttendancePerson[]
  events: AttendanceEvent[]
  devices: AttendanceDevice[]
  justifications: AttendanceJustification[]
}

export function toJustification(dto: JustificationDto): AttendanceJustification {
  return {
    personId: dto.person_id,
    day: dto.day,
    reason: dto.reason,
    note: dto.note || '',
    jornalMinutes: dto.jornal_minutes,
    overtimeMinutes: dto.overtime_minutes,
    manual: dto.manual,
    registeredBy: dto.registered_by,
    updatedAt: dto.updated_at,
  }
}

function toSchedule(dto: ScheduleWindowDto): DaySchedule {
  return {
    workday: dto.workday,
    name: dto.name,
    label: dto.label,
    scheduled: dto.scheduled,
    start: dto.start,
    end: dto.end,
    breakStart: dto.break_start,
    breakEnd: dto.break_end,
    jornalMinutes: dto.jornal_minutes,
  }
}

function toPerson(dto: PersonDto): AttendancePerson {
  return {
    id: dto.id,
    hikvisionPersonId: dto.hikvision_person_id,
    name: dto.name,
    document: dto.document,
    group: dto.group,
    position: dto.position ?? undefined,
    active: dto.active,
    ...(dto.schedule ? { schedule: toSchedule(dto.schedule) } : {}),
    ...(dto.calculated ? { calculated: {
      rawMinutes: dto.calculated.raw_minutes,
      jornalMinutes: dto.calculated.jornal_minutes,
      overtimeMinutes: dto.calculated.overtime_minutes,
      specialMinutes: dto.calculated.special_minutes,
      lateMinutes: dto.calculated.late_minutes,
    } } : {}),
  }
}

function toEvent(dto: EventDto): AttendanceEvent {
  return {
    id: dto.id,
    personId: dto.person_id,
    deviceId: dto.device_id,
    hikvisionEventId: dto.hikvision_event_id,
    occurredAt: dto.occurred_at,
    eventType: dto.event_type,
    receivedAt: dto.received_at,
    workday: dto.workday ?? null,
  }
}

function toDevice(dto: DeviceDto): AttendanceDevice {
  return {
    id: dto.id,
    name: dto.name,
    model: dto.model,
    location: dto.location,
    serialNumber: dto.serial_number,
    status: dto.status,
    paired: dto.paired,
    lastSeenAt: dto.last_seen_at,
    lastEventAt: dto.last_event_at,
  }
}

export async function getAttendanceToday(signal?: AbortSignal): Promise<AttendanceSnapshot> {
  const response = await getJson<{ data: TodayDto }>('/api/v1/attendance/today', signal)
  return {
    date: response.data.date,
    serverTime: response.data.server_time,
    people: response.data.people.map(toPerson),
    events: response.data.events.map(toEvent),
    devices: response.data.devices.map(toDevice),
    justifications: (response.data.justifications || []).map(toJustification),
  }
}

/**
 * Guarda el motivo de una jornada. Es un PUT sobre (persona, día): una jornada
 * tiene una explicación o no la tiene, y volver a enviarla la reemplaza.
 *
 * Las horas viajan en minutos y sólo cuando el motivo las admite; el servidor
 * rechaza lo demás y nunca escribe una marcación: la lectura del terminal
 * queda intacta.
 */
export async function saveJustification(
  personId: number,
  day: string,
  body: { reason: JustificationReason; note: string; jornalMinutes: number; overtimeMinutes: number },
): Promise<AttendanceJustification> {
  const response = await putJson<{ data: JustificationDto }>(
    `/api/v1/attendance/people/${personId}/justifications/${day}`,
    {
      reason: body.reason,
      note: body.note,
      jornal_minutes: body.jornalMinutes,
      overtime_minutes: body.overtimeMinutes,
    },
  )
  return toJustification(response.data)
}

export async function removeJustification(personId: number, day: string): Promise<void> {
  await deleteJson(`/api/v1/attendance/people/${personId}/justifications/${day}`)
}

export async function getPersonHistory(
  personId: number,
  days = 5,
  signal?: AbortSignal,
): Promise<AttendanceDayRecord[]> {
  const response = await getJson<{
    data: Array<{ date: string; first_in: string | null; last_out: string | null }>
  }>(`/api/v1/attendance/people/${personId}/history?days=${days}`, signal)
  return response.data.map((row) => ({
    date: row.date,
    firstIn: row.first_in,
    lastOut: row.last_out,
  }))
}
