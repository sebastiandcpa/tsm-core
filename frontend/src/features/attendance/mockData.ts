/**
 * DATOS DE DEMOSTRACIÓN — sólo para el prototipo del módulo.
 *
 * Personas y marcaciones ficticias. No se persisten, no salen del navegador
 * y no representan a personal real. Cuando exista `/api/v1/attendance`, este
 * archivo se elimina y `useAttendanceToday` pasa a consultar la API.
 */
import type {
  AttendanceDayRecord,
  AttendanceDevice,
  AttendanceEvent,
  AttendanceEventType,
  AttendanceGroup,
  AttendancePerson,
} from './types'
import { dayKey } from './presence'

const ROSTER: Record<AttendanceGroup, string[]> = {
  OFFICE_SAC: [
    'Juan Pérez', 'Ana López', 'Pedro Alvarado', 'Nadia Villanueva', 'Manuel Flores', 'Gabriela Salas',
    'Óscar Medina', 'Lucía Paredes', 'Renato Chávez', 'Paola Quispe', 'Hugo Salazar', 'Verónica Ramírez',
  ],
  OFFICE_GROUP: [
    'María Castro', 'Sofía Rojas', 'Camila Vidal', 'Teresa Barrera',
    'Andrés Vega', 'Carolina Ríos', 'Fernando Luna', 'Daniela Ortiz',
  ],
  PRODUCTION: [
    'Luis Ramos', 'Ricardo Torres', 'José Mendoza', 'Jorge Lima', 'Felipe Paredes', 'Daniel Cruz',
    'Miguel Huamán', 'Víctor Condori', 'César Rojas', 'Alberto Gamarra', 'Julio Mamani', 'Walter Vargas',
    'Enrique Soto', 'Roberto Palacios', 'Iván Castillo', 'Marco Espinoza', 'Raúl Benites', 'Segundo Apaza',
    'Wilmer Tello', 'Edwin Farfán', 'Nilton Aguilar', 'Franklin Ruiz', 'Henry Cárdenas', 'Óscar Delgado',
    'Pablo Inga', 'Kevin Rosales', 'Jhon Arias', 'Alex Guerrero',
  ],
  GRATING: [
    'Carlos Arana', 'Diego Morales', 'Raúl Cueva', 'Andrea Morales',
    'Eduardo García', 'Ernesto Silva', 'Rubén Carrasco', 'Lorenzo Valdez',
  ],
}

const POSITIONS: Record<AttendanceGroup, string[]> = {
  OFFICE_SAC: ['Asistente administrativo', 'Analista contable', 'Coordinador comercial', 'Asistente de compras'],
  OFFICE_GROUP: ['Analista de RR. HH.', 'Asistente de gerencia', 'Analista financiero', 'Coordinador de proyectos'],
  PRODUCTION: ['Operario soldador', 'Operario armador', 'Ayudante de planta', 'Operario de pintura', 'Supervisor de turno'],
  GRATING: ['Operario de grating', 'Ayudante de grating', 'Operario de corte'],
}

/** Marcaciones fijas del día, alternando IN / OUT desde el primer valor. */
const SEED_MARKS: Record<string, string[]> = {
  'Juan Pérez': ['07:12', '12:03', '13:01'],
  'María Castro': ['07:28'],
  'Carlos Arana': ['07:03'],
  'Ana López': ['07:31'],
  'Pedro Alvarado': ['08:14'],
  'Eduardo García': ['07:46'],
  'Manuel Flores': ['07:58'],
  'Luis Ramos': ['06:55', '12:58'],
  'Ricardo Torres': ['08:47', '13:01'],
  'Sofía Rojas': ['09:10', '16:10'],
  'Diego Morales': ['06:58', '15:42'],
  'Camila Vidal': ['08:05', '14:37'],
  'Jorge Lima': ['07:02', '12:10', '13:04', '15:55'],
}

const NO_RECORD = new Set([
  'José Mendoza', 'Raúl Cueva', 'Nadia Villanueva', 'Teresa Barrera', 'Felipe Paredes', 'Daniel Cruz',
  'Andrea Morales', 'Pablo Inga', 'Kevin Rosales', 'Lorenzo Valdez', 'Hugo Salazar', 'Fernando Luna',
])

/** Secuencia en vivo: primero estos casos, luego marcaciones aleatorias coherentes. */
const LIVE_SCRIPT: Array<[string, AttendanceEventType]> = [
  ['Juan Pérez', 'OUT'],
  ['Hugo Salazar', 'IN'],
  ['María Castro', 'OUT'],
  ['Luis Ramos', 'IN'],
  ['Andrea Morales', 'IN'],
  ['Pedro Alvarado', 'OUT'],
]

/** Hora simulada de inicio del prototipo: permite ver ingresos y salidas. */
export const DEMO_START = '16:24'

export const DEMO_DEVICE_ID = 1

function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

function isOffice(group: AttendanceGroup) {
  return group === 'OFFICE_SAC' || group === 'OFFICE_GROUP'
}

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export function atDay(base: Date, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number)
  const date = new Date(base)
  date.setHours(hours, minutes, 0, 0)
  return date
}

function generatedMarks(person: AttendancePerson): string[] {
  const seed = hash(person.name)
  const entry = isOffice(person.group) ? 7 * 60 + 40 + (seed % 55) : 6 * 60 + 35 + (seed % 50)
  if (seed % 5 !== 0) return [hhmm(entry)]
  const lunchOut = 12 * 60 + ((seed >> 3) % 30)
  const lunchIn = 13 * 60 + ((seed >> 5) % 20)
  return [hhmm(entry), hhmm(lunchOut), hhmm(lunchIn)]
}

export interface AttendanceSeed {
  people: AttendancePerson[]
  device: AttendanceDevice
  events: AttendanceEvent[]
  nextHikvisionId: number
}

export function buildSeed(today: Date): AttendanceSeed {
  let personId = 0
  const people: AttendancePerson[] = []
  for (const group of Object.keys(ROSTER) as AttendanceGroup[]) {
    for (const name of ROSTER[group]) {
      personId += 1
      const seed = hash(name)
      people.push({
        id: personId,
        hikvisionPersonId: String(1000 + personId),
        name,
        document: String(40000000 + (seed % 39999999)).padStart(8, '0'),
        group,
        position: POSITIONS[group][seed % POSITIONS[group].length],
        active: true,
      })
    }
  }

  let hikvisionId = 5000
  const events: AttendanceEvent[] = []
  for (const person of people) {
    if (NO_RECORD.has(person.name)) continue
    const marks = SEED_MARKS[person.name] || generatedMarks(person)
    marks.forEach((time, index) => {
      hikvisionId += 1
      const occurredAt = atDay(today, time)
      events.push({
        id: `seed-${hikvisionId}`,
        personId: person.id,
        deviceId: DEMO_DEVICE_ID,
        hikvisionEventId: hikvisionId,
        occurredAt: occurredAt.toISOString(),
        eventType: index % 2 === 0 ? 'IN' : 'OUT',
        receivedAt: new Date(occurredAt.getTime() + 2000).toISOString(),
      })
    })
  }

  return {
    people,
    events,
    nextHikvisionId: hikvisionId + 1,
    device: {
      id: DEMO_DEVICE_ID,
      name: 'Puerta principal',
      model: 'DS-K1T342',
      location: 'Ingreso principal',
      status: 'ONLINE',
      lastSeenAt: today.toISOString(),
    },
  }
}

function lastTypeByPerson(events: AttendanceEvent[], key: string): Map<number, AttendanceEventType> {
  const latest = new Map<number, AttendanceEvent>()
  for (const event of events) {
    if (dayKey(event.occurredAt) !== key) continue
    const current = latest.get(event.personId)
    if (!current || current.occurredAt <= event.occurredAt) latest.set(event.personId, event)
  }
  return new Map(Array.from(latest, ([id, event]) => [id, event.eventType]))
}

/**
 * Próxima marcación coherente con el estado actual: sólo sale quien está
 * dentro y sólo ingresa quien está fuera o sin registro.
 */
export function pickNextMark(
  people: AttendancePerson[],
  events: AttendanceEvent[],
  now: Date,
  scriptIndex: number,
): { person: AttendancePerson; type: AttendanceEventType; scriptIndex: number } | null {
  const state = lastTypeByPerson(events, dayKey(now))
  for (let index = scriptIndex; index < LIVE_SCRIPT.length; index += 1) {
    const [name, type] = LIVE_SCRIPT[index]
    const person = people.find((candidate) => candidate.name === name)
    if (!person) continue
    const current = state.get(person.id)
    const valid = type === 'OUT' ? current === 'IN' : current !== 'IN'
    if (valid) return { person, type, scriptIndex: index + 1 }
  }

  const inside = people.filter((person) => state.get(person.id) === 'IN')
  const outside = people.filter((person) => state.get(person.id) !== 'IN')
  const leave = inside.length > 0 && (outside.length === 0 || Math.random() < 0.65)
  const pool = leave ? inside : outside
  if (pool.length === 0) return null
  const person = pool[Math.floor(Math.random() * pool.length)]
  return { person, type: leave ? 'OUT' : 'IN', scriptIndex: LIVE_SCRIPT.length }
}

/** Últimas jornadas hábiles de la persona (sólo lectura en el cajón). */
export function buildHistory(person: AttendancePerson, today: Date, days = 5): AttendanceDayRecord[] {
  const records: AttendanceDayRecord[] = []
  const cursor = new Date(today)
  while (records.length < days) {
    cursor.setDate(cursor.getDate() - 1)
    const weekday = cursor.getDay()
    if (weekday === 0) continue
    const seed = hash(`${person.name}-${dayKey(cursor)}`)
    if (seed % 13 === 0) {
      records.push({ date: dayKey(cursor), firstIn: null, lastOut: null })
      continue
    }
    const office = isOffice(person.group)
    const saturday = weekday === 6
    const entry = (office ? 7 * 60 + 45 : 6 * 60 + 40) + (seed % 40)
    const exit = saturday
      ? 13 * 60 + ((seed >> 4) % 30)
      : (office ? 17 * 60 + 30 : 16 * 60 + 55) + ((seed >> 4) % 45)
    records.push({ date: dayKey(cursor), firstIn: hhmm(entry), lastOut: hhmm(exit) })
  }
  return records
}
