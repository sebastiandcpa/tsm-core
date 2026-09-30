import type {
  AttendanceEvent, AttendanceJustification, AttendancePerson, PresenceRow, PresenceStatus,
} from './types'
import { presenceSegments } from './workday'

/** Clave local AAAA-MM-DD del día de calendario de un instante. */
export function dayKey(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function formatTime(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** Ventana en la que una segunda marcación igual es la misma, repetida. */
export const REPEATED_MARK_SECONDS = 180

/**
 * Quita las marcaciones repetidas: la misma persona, el mismo sentido y a
 * menos de tres minutos de la anterior. Pasa cuando alguien pone la cara dos
 * veces porque no vio la confirmación («doble ingreso» a las 08:55:51 y
 * 08:55:55). Es la misma regla con la que el servidor las excluye del
 * cálculo; aquí evita que aparezcan dos veces en la lista de movimientos.
 */
export function withoutRepeatedMarks<T extends Pick<AttendanceEvent, 'personId' | 'eventType' | 'occurredAt'>>(events: T[]): T[] {
  const last = new Map<number, T>()
  const kept: T[] = []
  for (const event of [...events].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))) {
    const previous = last.get(event.personId)
    const seconds = previous ? (new Date(event.occurredAt).getTime() - new Date(previous.occurredAt).getTime()) / 1000 : Infinity
    if (previous && previous.eventType === event.eventType && seconds >= 0 && seconds <= REPEATED_MARK_SECONDS) continue
    last.set(event.personId, event)
    kept.push(event)
  }
  return kept
}

/**
 * Estado del día por persona a partir de los eventos originales.
 *
 * - Sin eventos hoy y con justificación → jornada justificada: quien está en
 *   obra trabajó, y mostrarlo como «sin registro» era acusarlo de faltar.
 * - Sin eventos hoy → sin registro.
 * - Última marcación IN → en planta; la salida queda vacía aunque haya
 *   salidas intermedias (almuerzo), porque ahora está dentro.
 * - Última marcación OUT → fuera de planta, con la hora de esa salida.
 *
 * El ingreso mostrado es siempre el primero del día: nunca se reemplaza.
 *
 * Cada persona se lee en su jornada (`person.schedule.workday`): de
 * madrugada, quien tiene turno noche sigue en la de ayer, y su salida de las
 * 04:00 le pertenece aunque su día de calendario sea otro.
 */
export function derivePresence(
  people: AttendancePerson[],
  events: AttendanceEvent[],
  today: Date,
  justifications: AttendanceJustification[] = [],
): PresenceRow[] {
  const key = dayKey(today)
  const excuses = new Map(
    justifications
      .filter((item) => item.day === (people.find((person) => person.id === item.personId)?.schedule?.workday ?? key))
      .map((item) => [item.personId, item]),
  )
  const workdays = new Map(people.map((person) => [person.id, person.schedule?.workday ?? key]))
  const byPerson = new Map<number, AttendanceEvent[]>()
  for (const event of events) {
    if ((event.workday ?? dayKey(event.occurredAt)) !== workdays.get(event.personId)) continue
    const list = byPerson.get(event.personId)
    if (list) list.push(event)
    else byPerson.set(event.personId, [event])
  }

  return people.filter((person) => person.active).map((person) => {
    const list = (byPerson.get(person.id) || [])
      .slice()
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
    const justification = excuses.get(person.id)
    if (list.length === 0) {
      return {
        person,
        status: justification ? 'JUSTIFIED' : 'NO_RECORD',
        justification,
        firstIn: null,
        lastOut: null,
        lastEventAt: null,
        eventCount: 0,
      }
    }
    const last = list[list.length - 1]
    const firstIn = list.find((event) => event.eventType === 'IN')?.occurredAt ?? null
    const status: PresenceStatus = last.eventType === 'IN' ? 'IN_PLANT' : 'LEFT'
    return {
      person,
      status,
      justification,
      firstIn,
      lastOut: status === 'LEFT' ? last.occurredAt : null,
      lastEventAt: last.occurredAt,
      eventCount: list.length,
    }
  })
}

/**
 * Orden de cada zona: lo más reciente arriba en las zonas con movimiento
 * (quien acaba de llegar o salir aparece primero), alfabético en la de
 * sin registro.
 */
export function sortLane(rows: PresenceRow[], status: PresenceStatus): PresenceRow[] {
  const copy = rows.slice()
  if (status === 'NO_RECORD') return copy.sort((a, b) => a.person.name.localeCompare(b.person.name, 'es'))
  return copy.sort((a, b) => (b.lastEventAt || '').localeCompare(a.lastEventAt || ''))
}

/**
 * Tiempo dentro de planta sumando pares IN→OUT; el tramo abierto corre hasta
 * `now`. Es permanencia bruta: no descuenta refrigerio ni separa jornal de
 * horas extras. Para eso está `workdayHours`.
 */
export function presenceMinutes(events: AttendanceEvent[], now: Date): number {
  const total = presenceSegments(events, now)
    .reduce((sum, [from, to]) => sum + (to - from), 0)
  return Math.round(total / 60000)
}

export function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}
