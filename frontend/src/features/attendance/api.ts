import { getJson } from '../../shared/api/client'
import type {
  AttendanceDayRecord,
  AttendanceDevice,
  AttendanceEvent,
  AttendanceGroup,
  AttendancePerson,
} from './types'

/**
 * Contratos de `/api/v1/attendance`.
 *
 * El servidor publica el hecho registrado —quién marcó, cuándo y en qué
 * sentido— y la pantalla deriva de ahí el estado del día (ver `presence.ts`).
 * La derivación vive en el cliente porque es la misma regla que el reloj de la
 * cabecera necesita recalcular cada segundo sin volver a pedir nada.
 */

interface PersonDto {
  id: number
  hikvision_person_id: string
  name: string
  document: string
  group: AttendanceGroup
  position: string | null
  active: boolean
}

interface EventDto {
  id: string
  person_id: number
  device_id: number
  hikvision_event_id: number | null
  occurred_at: string
  event_type: 'IN' | 'OUT'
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

interface TodayDto {
  date: string
  server_time: string
  people: PersonDto[]
  events: EventDto[]
  devices: DeviceDto[]
}

export interface AttendanceSnapshot {
  date: string
  serverTime: string
  people: AttendancePerson[]
  events: AttendanceEvent[]
  devices: AttendanceDevice[]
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
  }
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
