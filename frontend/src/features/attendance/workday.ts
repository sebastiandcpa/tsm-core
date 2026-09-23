import type { AttendanceEvent, AttendanceGroup } from './types'

/**
 * Jornal y horas extras a partir de las marcaciones del terminal.
 *
 * Esto es **lectura de la puerta, no planilla**. El registro autoritativo de
 * horas sigue siendo el tareo, que dice qué hizo cada persona y contra qué OT;
 * aquí sólo se interpreta a qué hora entró y a qué hora salió. Sirve para
 * mirar el turno, no para valorizar: por eso no hay costo en ninguna parte de
 * este módulo.
 *
 * Reglas (confirmadas por el responsable del proceso):
 *
 * - Planta —producción y grating— trabaja de lunes a sábado, 7:00 a 16:00.
 * - Oficina trabaja de lunes a viernes, 8:30 a 18:30.
 * - El refrigerio es de 12:00 a 13:00 y no se cuenta como trabajado. Se
 *   descuenta sólo lo que caiga dentro de un tramo efectivamente presente: si
 *   la persona marcó salida a las 12:00 y reingreso a las 13:00, el hueco ya
 *   está fuera y no se descuenta dos veces.
 * - Las horas extras empiezan a la hora de salida del horario: 16:00
 *   en planta, 18:30 en oficina. Quien entra tarde no genera H.S. antes de esa
 *   hora, sólo menos jornal —entrar 9:00 y salir 19:00 son 6 h de jornal y 3
 *   de H.S.
 * - Un día sin horario programado —domingo, o sábado para oficina— no tiene
 *   jornal: todo lo trabajado es suplementario.
 *
 * Invariante: `jornalMinutes + overtimeMinutes === workedMinutes`. El tope del
 * jornal existe para que llegar antes de hora no infle la jornada; ese exceso
 * no se pierde, pasa a suplementario.
 */

export interface WorkSchedule {
  /** Días con jornal programado. 0 = domingo, 6 = sábado. */
  workdays: number[]
  /** Minutos desde medianoche. */
  start: number
  end: number
  breakStart: number
  breakEnd: number
  /** Tope de jornal de un día normal, en minutos. */
  jornal: number
  label: string
}

const HH = (hours: number, minutes = 0) => hours * 60 + minutes

const PLANT: WorkSchedule = {
  workdays: [1, 2, 3, 4, 5, 6],
  start: HH(7),
  end: HH(16),
  breakStart: HH(12),
  breakEnd: HH(13),
  jornal: HH(8),
  label: 'Lun a sáb · 7:00 a 16:00 · refrigerio 12:00 a 13:00',
}

const OFFICE: WorkSchedule = {
  workdays: [1, 2, 3, 4, 5],
  start: HH(8, 30),
  end: HH(18, 30),
  breakStart: HH(12),
  breakEnd: HH(13),
  jornal: HH(9),
  label: 'Lun a vie · 8:30 a 18:30 · refrigerio 12:00 a 13:00',
}

export const SCHEDULES: Record<AttendanceGroup, WorkSchedule> = {
  PRODUCTION: PLANT,
  GRATING: PLANT,
  OFFICE_SAC: OFFICE,
  OFFICE_GROUP: OFFICE,
}

/**
 * Minutos de tolerancia antes de contar una entrada como tardanza.
 *
 * Sin tolerancia la pantalla se llena de «1 min tarde» y el aviso deja de
 * significar algo: el caso que importa —alguien que entró a las nueve— se
 * pierde entre el ruido. Cinco minutos es el margen de la cola en la puerta.
 * Vive aquí, con nombre, para que cambiarlo sea una decisión visible.
 */
export const LATE_TOLERANCE_MINUTES = 5

export interface WorkdayHours {
  /** Tiempo efectivamente presente, ya sin refrigerio. */
  workedMinutes: number
  jornalMinutes: number
  overtimeMinutes: number
  /** Minutos de retraso sobre la hora de ingreso; 0 si llegó a tiempo. */
  lateMinutes: number
  /** False cuando el día no tiene horario para ese grupo (domingo, etc.). */
  scheduled: boolean
  schedule: WorkSchedule
}

function atMinutes(day: Date, minutes: number): number {
  const at = new Date(day)
  at.setHours(0, minutes, 0, 0)
  return at.getTime()
}

function overlap(fromA: number, toA: number, fromB: number, toB: number): number {
  return Math.max(0, Math.min(toA, toB) - Math.max(fromA, fromB))
}

/**
 * Tramos de presencia del día: cada IN abre uno y el OUT siguiente lo cierra.
 * El tramo que sigue abierto corre hasta `now`.
 */
export function presenceSegments(
  events: AttendanceEvent[],
  now: Date,
): Array<[number, number]> {
  const segments: Array<[number, number]> = []
  let openedAt: number | null = null
  for (const event of events.slice().sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))) {
    const at = new Date(event.occurredAt).getTime()
    if (event.eventType === 'IN' && openedAt === null) openedAt = at
    if (event.eventType === 'OUT' && openedAt !== null) {
      segments.push([openedAt, Math.max(openedAt, at)])
      openedAt = null
    }
  }
  if (openedAt !== null) segments.push([openedAt, Math.max(openedAt, now.getTime())])
  return segments
}

export function workdayHours(
  events: AttendanceEvent[],
  group: AttendanceGroup,
  day: Date,
  now: Date,
): WorkdayHours {
  const schedule = SCHEDULES[group]
  const segments = presenceSegments(events, now)
  const closesAt = atMinutes(day, schedule.end)
  const breakFrom = atMinutes(day, schedule.breakStart)
  const breakTo = atMinutes(day, schedule.breakEnd)

  let beforeClose = 0
  let afterClose = 0
  for (const [from, to] of segments) {
    const dayEnd = Math.min(to, closesAt)
    if (dayEnd > from) beforeClose += (dayEnd - from) - overlap(from, dayEnd, breakFrom, breakTo)
    const extraFrom = Math.max(from, closesAt)
    if (to > extraFrom) afterClose += (to - extraFrom) - overlap(extraFrom, to, breakFrom, breakTo)
  }

  const scheduled = schedule.workdays.includes(day.getDay())
  const worked = Math.round((beforeClose + afterClose) / 60_000)
  const regular = Math.round(beforeClose / 60_000)
  const jornal = scheduled ? Math.min(regular, schedule.jornal) : 0

  const firstIn = segments.length ? segments[0][0] : null
  const openedMinutes = firstIn === null
    ? 0
    : Math.round((firstIn - atMinutes(day, schedule.start)) / 60_000)
  const lateMinutes = scheduled && openedMinutes > LATE_TOLERANCE_MINUTES ? openedMinutes : 0

  return {
    workedMinutes: worked,
    jornalMinutes: jornal,
    overtimeMinutes: worked - jornal,
    lateMinutes,
    scheduled,
    schedule,
  }
}

/**
 * `8 h` / `7 h 49 min` / `45 min` / `—`.
 *
 * El minuto lleva su unidad. Sin ella «3 h 01» se lee como una hora decimal o
 * como un reloj, y en una columna de horas trabajadas esa duda cuesta.
 */
export function formatHours(minutes: number): string {
  if (minutes <= 0) return '—'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Minutos desde medianoche de una marcación, en hora local de planta. */
function minutesOfDay(at: number, day: Date): number {
  const midnight = new Date(day)
  midnight.setHours(0, 0, 0, 0)
  return (at - midnight.getTime()) / 60_000
}

/** Un tramo dentro de la jornada, ya separado en jornal y extras. */
export interface ShiftBand {
  /** Minutos desde medianoche. */
  from: number
  to: number
  kind: 'JORNAL' | 'EXTRA'
}

export interface ShiftShape {
  bands: ShiftBand[]
  /** Ventana con horario programado; vacía en un día sin jornal. */
  window: { from: number; to: number } | null
  /** El último tramo sigue abierto: la persona no ha marcado salida. */
  open: boolean
}

/**
 * La jornada de una persona como tramos sobre el reloj del día.
 *
 * Es la misma lectura que ya hace `workdayHours`, pero conservando *cuándo*
 * ocurrió cada tramo en vez de cuánto sumó: es lo que permite dibujar la
 * jornada y comparar dos filas de un vistazo —quién entró tarde, quién sigue
 * dentro, quién se quedó después de la hora de salida—.
 *
 * El refrigerio no se recorta del dibujo: la persona estuvo físicamente dentro
 * y el descuento ya está en las cifras de jornal. Dibujar un hueco que las
 * marcaciones no registran sería inventar un dato.
 */
export function shiftShape(
  events: AttendanceEvent[],
  group: AttendanceGroup,
  day: Date,
  now: Date,
): ShiftShape {
  const schedule = SCHEDULES[group]
  const scheduled = schedule.workdays.includes(day.getDay())
  const segments = presenceSegments(events, now)
  const bands: ShiftBand[] = []

  for (const [from, to] of segments) {
    const start = minutesOfDay(from, day)
    const end = minutesOfDay(to, day)
    if (end <= start) continue
    const cut = scheduled ? Math.min(Math.max(schedule.end, start), end) : start
    if (cut > start) bands.push({ from: start, to: cut, kind: 'JORNAL' })
    if (end > cut) bands.push({ from: cut, to: end, kind: 'EXTRA' })
  }

  const last = events.length
    ? events.slice().sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)).at(-1)
    : undefined
  return {
    bands,
    window: scheduled ? { from: schedule.start, to: schedule.end } : null,
    open: last?.eventType === 'IN',
  }
}
