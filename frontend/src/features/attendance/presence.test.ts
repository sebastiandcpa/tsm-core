import { describe, expect, it } from 'vitest'
import { derivePresence, presenceMinutes, withoutRepeatedMarks } from './presence'
import type { AttendanceEvent, AttendanceEventType, AttendancePerson } from './types'

const today = new Date(2026, 8, 17, 16, 30)

function person(id: number, name: string): AttendancePerson {
  return { id, hikvisionPersonId: String(id), name, document: '00000000', group: 'OFFICE_SAC', active: true }
}

function mark(personId: number, time: string, eventType: AttendanceEventType, day = 17): AttendanceEvent {
  const [hours, minutes] = time.split(':').map(Number)
  const at = new Date(2026, 8, day, hours, minutes).toISOString()
  return { id: `${personId}-${day}-${time}`, personId, deviceId: 1, hikvisionEventId: 0, occurredAt: at, eventType, receivedAt: at }
}

describe('derivePresence', () => {
  const people = [person(1, 'A'), person(2, 'B'), person(3, 'C')]

  it('conserva el primer ingreso y deja la salida vacía mientras la persona está dentro', () => {
    const rows = derivePresence(people, [
      mark(1, '07:12', 'IN'), mark(1, '12:03', 'OUT'), mark(1, '13:01', 'IN'),
    ], today)
    const row = rows.find((item) => item.person.id === 1)!
    expect(row.status).toBe('IN_PLANT')
    expect(new Date(row.firstIn!).getHours()).toBe(7)
    expect(row.lastOut).toBeNull()
    expect(row.eventCount).toBe(3)
  })

  it('muestra ingreso y salida final cuando la última marcación es una salida', () => {
    const rows = derivePresence(people, [
      mark(2, '07:12', 'IN'), mark(2, '16:10', 'OUT'),
    ], today)
    const row = rows.find((item) => item.person.id === 2)!
    expect(row.status).toBe('LEFT')
    expect(new Date(row.firstIn!).getMinutes()).toBe(12)
    expect(new Date(row.lastOut!).getMinutes()).toBe(10)
  })

  it('ignora marcaciones de otro día', () => {
    const rows = derivePresence(people, [mark(3, '07:00', 'IN', 16)], today)
    expect(rows.find((item) => item.person.id === 3)!.status).toBe('NO_RECORD')
  })

  it('de madrugada, quien tiene turno noche sigue en la jornada que empezó ayer', () => {
    const nightWorker: AttendancePerson = {
      ...person(4, 'D'),
      schedule: {
        workday: '2026-09-16', name: 'Noche', label: 'Noche · 19:00–04:00', scheduled: true,
        start: '', end: '', breakStart: null, breakEnd: null, jornalMinutes: 480,
      },
    }
    const entry = { ...mark(4, '19:00', 'IN', 16), workday: '2026-09-16' }
    const rows = derivePresence([nightWorker], [entry], today)
    expect(rows[0].status).toBe('IN_PLANT')
    expect(rows[0].firstIn).toBe(entry.occurredAt)
  })

  it('la salida de madrugada cuenta en la jornada del turno, no en la de su día', () => {
    const exit = { ...mark(1, '04:00', 'OUT'), workday: '2026-09-16' }
    const rows = derivePresence(people, [exit], today)
    expect(rows.find((item) => item.person.id === 1)!.status).toBe('NO_RECORD')
  })
})

describe('presenceMinutes', () => {
  it('suma los tramos cerrados y el tramo abierto hasta ahora', () => {
    const minutes = presenceMinutes([
      mark(1, '07:00', 'IN'), mark(1, '12:00', 'OUT'), mark(1, '13:00', 'IN'),
    ], today)
    expect(minutes).toBe(5 * 60 + 3 * 60 + 30)
  })
})

describe('withoutRepeatedMarks', () => {
  const mark = (id: string, personId: number, eventType: 'IN' | 'OUT', occurredAt: string) =>
    ({ id, personId, eventType, occurredAt })

  it('deja una sola marcación cuando la persona marca dos veces seguidas', () => {
    const kept = withoutRepeatedMarks([
      mark('1', 4, 'IN', '2026-09-28T13:55:51Z'),
      mark('2', 4, 'IN', '2026-09-28T13:55:55Z'),
      mark('3', 5, 'IN', '2026-09-28T13:55:53Z'),
      mark('4', 4, 'OUT', '2026-09-28T13:57:00Z'),
      mark('5', 4, 'IN', '2026-09-28T14:30:00Z'),
    ])
    expect(kept.map((event) => event.id)).toEqual(['1', '3', '4', '5'])
  })
})
