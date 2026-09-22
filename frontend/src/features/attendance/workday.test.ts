import { describe, expect, it } from 'vitest'
import type { AttendanceEvent, AttendanceEventType } from './types'
import { LATE_TOLERANCE_MINUTES, workdayHours } from './workday'

/** Martes 22 de setiembre de 2026: día laborable para planta y para oficina. */
const TUESDAY = new Date(2026, 8, 22)
/** Sábado 26: planta trabaja, oficina no. */
const SATURDAY = new Date(2026, 8, 26)
/** Domingo 27: nadie tiene jornal programado. */
const SUNDAY = new Date(2026, 8, 27)

function mark(day: Date, time: string, eventType: AttendanceEventType): AttendanceEvent {
  const [hours, minutes] = time.split(':').map(Number)
  const at = new Date(day)
  at.setHours(hours, minutes, 0, 0)
  return {
    id: `${day.getDate()}-${time}-${eventType}`,
    personId: 1,
    deviceId: 1,
    hikvisionEventId: null,
    occurredAt: at.toISOString(),
    eventType,
    receivedAt: at.toISOString(),
  }
}

function at(day: Date, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number)
  const moment = new Date(day)
  moment.setHours(hours, minutes, 0, 0)
  return moment
}

describe('workdayHours · planta', () => {
  it('una jornada completa son 8 h de jornal y nada suplementario', () => {
    const hours = workdayHours(
      [mark(TUESDAY, '07:00', 'IN'), mark(TUESDAY, '16:00', 'OUT')],
      'PRODUCTION', TUESDAY, at(TUESDAY, '17:00'),
    )
    expect(hours.jornalMinutes).toBe(8 * 60)
    expect(hours.overtimeMinutes).toBe(0)
    expect(hours.lateMinutes).toBe(0)
  })

  it('quedarse hasta las 18:00 son 8 h de jornal y 2 de H.S.', () => {
    // De 7:00 a 16:00 hay 9 h de reloj; el refrigerio de 12:00 a 13:00 deja 8
    // de jornal. Lo posterior a las 16:00 es suplementario.
    const hours = workdayHours(
      [mark(TUESDAY, '07:00', 'IN'), mark(TUESDAY, '18:00', 'OUT')],
      'PRODUCTION', TUESDAY, at(TUESDAY, '19:00'),
    )
    expect(hours.jornalMinutes).toBe(8 * 60)
    expect(hours.overtimeMinutes).toBe(2 * 60)
    expect(hours.workedMinutes).toBe(10 * 60)
  })

  it('entrar 9:00 y salir 19:00 son 6 h de jornal y 3 de H.S.', () => {
    const hours = workdayHours(
      [mark(TUESDAY, '09:00', 'IN'), mark(TUESDAY, '19:00', 'OUT')],
      'PRODUCTION', TUESDAY, at(TUESDAY, '20:00'),
    )
    expect(hours.jornalMinutes).toBe(6 * 60)
    expect(hours.overtimeMinutes).toBe(3 * 60)
    expect(hours.lateMinutes).toBe(2 * 60)
  })

  it('no descuenta dos veces el refrigerio ya marcado en la puerta', () => {
    const hours = workdayHours([
      mark(TUESDAY, '07:00', 'IN'), mark(TUESDAY, '12:00', 'OUT'),
      mark(TUESDAY, '13:00', 'IN'), mark(TUESDAY, '16:00', 'OUT'),
    ], 'PRODUCTION', TUESDAY, at(TUESDAY, '17:00'))
    expect(hours.jornalMinutes).toBe(8 * 60)
    expect(hours.overtimeMinutes).toBe(0)
  })

  it('descuenta sólo la parte del refrigerio realmente presente', () => {
    // Entra 12:30, en pleno refrigerio: sólo se descuenta media hora.
    const hours = workdayHours(
      [mark(TUESDAY, '12:30', 'IN'), mark(TUESDAY, '16:00', 'OUT')],
      'PRODUCTION', TUESDAY, at(TUESDAY, '17:00'),
    )
    expect(hours.jornalMinutes).toBe(3 * 60)
  })

  it('llegar antes de hora no infla el jornal: el exceso pasa a H.S.', () => {
    const hours = workdayHours(
      [mark(TUESDAY, '05:00', 'IN'), mark(TUESDAY, '16:00', 'OUT')],
      'PRODUCTION', TUESDAY, at(TUESDAY, '17:00'),
    )
    expect(hours.jornalMinutes).toBe(8 * 60)
    expect(hours.overtimeMinutes).toBe(2 * 60)
    expect(hours.jornalMinutes + hours.overtimeMinutes).toBe(hours.workedMinutes)
  })

  it('el sábado es día laborable en planta', () => {
    const hours = workdayHours(
      [mark(SATURDAY, '07:00', 'IN'), mark(SATURDAY, '16:00', 'OUT')],
      'PRODUCTION', SATURDAY, at(SATURDAY, '17:00'),
    )
    expect(hours.scheduled).toBe(true)
    expect(hours.jornalMinutes).toBe(8 * 60)
  })

  it('el domingo no tiene jornal: todo es suplementario', () => {
    const hours = workdayHours(
      [mark(SUNDAY, '07:00', 'IN'), mark(SUNDAY, '12:00', 'OUT')],
      'PRODUCTION', SUNDAY, at(SUNDAY, '13:00'),
    )
    expect(hours.scheduled).toBe(false)
    expect(hours.jornalMinutes).toBe(0)
    expect(hours.overtimeMinutes).toBe(5 * 60)
  })

  it('no marca tardanza dentro de la tolerancia', () => {
    const hours = workdayHours(
      [mark(TUESDAY, '07:04', 'IN'), mark(TUESDAY, '16:00', 'OUT')],
      'PRODUCTION', TUESDAY, at(TUESDAY, '17:00'),
    )
    expect(LATE_TOLERANCE_MINUTES).toBe(5)
    expect(hours.lateMinutes).toBe(0)
  })

  it('pasada la tolerancia informa el retraso completo, no el excedente', () => {
    const hours = workdayHours(
      [mark(TUESDAY, '07:20', 'IN'), mark(TUESDAY, '16:00', 'OUT')],
      'PRODUCTION', TUESDAY, at(TUESDAY, '17:00'),
    )
    expect(hours.lateMinutes).toBe(20)
  })

  it('el tramo abierto corre hasta ahora', () => {
    const hours = workdayHours(
      [mark(TUESDAY, '07:00', 'IN')], 'PRODUCTION', TUESDAY, at(TUESDAY, '11:00'),
    )
    expect(hours.workedMinutes).toBe(4 * 60)
    expect(hours.jornalMinutes).toBe(4 * 60)
  })
})

describe('workdayHours · oficina', () => {
  it('de 8:30 a 18:30 son 9 h de jornal', () => {
    const hours = workdayHours(
      [mark(TUESDAY, '08:30', 'IN'), mark(TUESDAY, '18:30', 'OUT')],
      'OFFICE_SAC', TUESDAY, at(TUESDAY, '19:00'),
    )
    expect(hours.jornalMinutes).toBe(9 * 60)
    expect(hours.overtimeMinutes).toBe(0)
  })

  it('las H.S. de oficina empiezan a las 18:30', () => {
    const hours = workdayHours(
      [mark(TUESDAY, '08:30', 'IN'), mark(TUESDAY, '20:00', 'OUT')],
      'OFFICE_GROUP', TUESDAY, at(TUESDAY, '21:00'),
    )
    expect(hours.jornalMinutes).toBe(9 * 60)
    expect(hours.overtimeMinutes).toBe(90)
  })

  it('el sábado oficina no tiene jornal programado', () => {
    const hours = workdayHours(
      [mark(SATURDAY, '09:00', 'IN'), mark(SATURDAY, '12:00', 'OUT')],
      'OFFICE_SAC', SATURDAY, at(SATURDAY, '13:00'),
    )
    expect(hours.scheduled).toBe(false)
    expect(hours.overtimeMinutes).toBe(3 * 60)
  })
})
