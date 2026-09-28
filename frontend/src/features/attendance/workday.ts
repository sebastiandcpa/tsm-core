import type { AttendanceEvent, AttendanceGroup, DaySchedule } from './types'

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
 * - Cada persona se calcula con su horario (`DaySchedule`), que resuelve el
 *   servidor: el que tenga asignado o el habitual de su grupo. Sin él rigen
 *   los habituales: planta —producción y grating— de lunes a sábado, 7:00 a
 *   16:00, y oficina de lunes a viernes, 8:30 a 18:30.
 * - Un turno que cruza la medianoche es una sola jornada: la salida de las
 *   04:00 cierra la del día en que entró.
 * - El refrigerio es de 12:00 a 13:00 y no se cuenta como trabajado. Se
 *   descuenta sólo lo que caiga dentro de un tramo efectivamente presente: si
 *   la persona marcó salida a las 12:00 y reingreso a las 13:00, el hueco ya
 *   está fuera y no se descuenta dos veces.
 * - Las horas extras empiezan a la hora de salida del horario: 16:00
 *   en planta, 18:30 en oficina. Quien entra tarde no genera H.S. antes de esa
 *   hora, sólo menos jornal —entrar 9:00 y salir 19:00 son 6 h de jornal y 3
 *   de H.S.
 * - Las labores empiezan a la hora de ingreso del horario: quien marca a las
 *   6:30 con horario desde las 7:00 empieza a contar a las 7:00. Llegar antes
 *   no suma jornal ni horas extras.
 * - Un día sin horario programado —domingo, o sábado para oficina— no tiene
 *   jornal: todo lo trabajado es suplementario, desde que llegó.
 *
 * Invariante: `jornalMinutes + overtimeMinutes === workedMinutes`.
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
  // Sin área todavía: se lee con el horario de planta, que es el de la
  // mayoría de quienes entran nuevos, igual que en el servidor.
  UNASSIGNED: PLANT,
}

/**
 * Minutos de tolerancia antes de contar una entrada como tardanza.
 *
 * Es la tolerancia de planilla: hasta 15 minutos tarde no es tardanza ni
 * descuenta; desde el minuto 16 se descuenta media hora. La misma regla que
 * `LATE_TOLERANCE_MINUTES` en `services/attendance_legacy_report.py`.
 */
export const LATE_TOLERANCE_MINUTES = 15

export interface WorkdayHours {
  /** Tiempo efectivamente presente, ya sin refrigerio. */
  workedMinutes: number
  jornalMinutes: number
  overtimeMinutes: number
  /** Se informa por separado de las horas extras ordinarias. */
  specialMinutes?: number
  /** Minutos de retraso sobre la hora de ingreso; 0 si llegó a tiempo. */
  lateMinutes: number
  /** False cuando el día no tiene jornada programada (domingo, etc.). */
  scheduled: boolean
  /** Horario aplicado, para mostrarlo junto a las cifras. */
  label: string
}

/** Lo que el horario le pide a la persona en esa jornada, en milisegundos. */
interface ResolvedSchedule {
  start: number
  end: number
  breakStart: number | null
  breakEnd: number | null
  jornal: number
  scheduled: boolean
  label: string
}

function atMinutes(day: Date, minutes: number): number {
  const at = new Date(day)
  at.setHours(0, minutes, 0, 0)
  return at.getTime()
}

/**
 * El horario de la jornada: el que manda el servidor para esa persona o, si
 * sólo se conoce el grupo, el habitual del grupo.
 */
function resolveSchedule(schedule: DaySchedule | AttendanceGroup, day: Date): ResolvedSchedule {
  if (typeof schedule !== 'string') {
    return {
      start: Date.parse(schedule.start),
      end: Date.parse(schedule.end),
      breakStart: schedule.breakStart ? Date.parse(schedule.breakStart) : null,
      breakEnd: schedule.breakEnd ? Date.parse(schedule.breakEnd) : null,
      jornal: schedule.jornalMinutes,
      scheduled: schedule.scheduled,
      label: schedule.label,
    }
  }
  const usual = SCHEDULES[schedule]
  return {
    start: atMinutes(day, usual.start),
    end: atMinutes(day, usual.end),
    breakStart: atMinutes(day, usual.breakStart),
    breakEnd: atMinutes(day, usual.breakEnd),
    jornal: usual.jornal,
    scheduled: usual.workdays.includes(day.getDay()),
    label: usual.label,
  }
}

function overlap(fromA: number, toA: number, fromB: number | null, toB: number | null): number {
  if (fromB === null || toB === null) return 0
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

/**
 * `schedule` es el horario de la persona en esa jornada; si sólo se pasa el
 * grupo, rige el habitual del grupo en `day`.
 */
export function workdayHours(
  events: AttendanceEvent[],
  schedule: DaySchedule | AttendanceGroup,
  day: Date,
  now: Date,
): WorkdayHours {
  const plan = resolveSchedule(schedule, day)
  const segments = presenceSegments(events, now)

  let beforeClose = 0
  let afterClose = 0
  for (const [arrived, to] of segments) {
    // Con jornada programada se cuenta desde la hora de ingreso del horario.
    const from = plan.scheduled ? Math.max(arrived, plan.start) : arrived
    if (to <= from) continue
    const dayEnd = Math.min(to, plan.end)
    if (dayEnd > from) beforeClose += (dayEnd - from) - overlap(from, dayEnd, plan.breakStart, plan.breakEnd)
    const extraFrom = Math.max(from, plan.end)
    if (to > extraFrom) afterClose += (to - extraFrom) - overlap(extraFrom, to, plan.breakStart, plan.breakEnd)
  }

  const worked = Math.round((beforeClose + afterClose) / 60_000)
  const regular = Math.round(beforeClose / 60_000)
  const jornal = plan.scheduled ? Math.min(regular, plan.jornal) : 0

  const firstIn = segments.length ? segments[0][0] : null
  const openedMinutes = firstIn === null ? 0 : Math.round((firstIn - plan.start) / 60_000)
  const lateMinutes = plan.scheduled && openedMinutes > LATE_TOLERANCE_MINUTES ? openedMinutes : 0

  return {
    workedMinutes: worked,
    jornalMinutes: jornal,
    overtimeMinutes: worked - jornal,
    lateMinutes,
    scheduled: plan.scheduled,
    label: plan.label,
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

/**
 * Minutos de un instante desde la medianoche de `day`, en hora local de
 * planta. Puede ser negativo —el ingreso de anoche de un turno noche, visto
 * desde el tablero de hoy— o pasar de 1440 —su salida de madrugada—.
 */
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
 *
 * Los minutos se cuentan desde la medianoche de `day`, el día del tablero,
 * aunque la jornada de la persona haya empezado ayer: así todas las filas
 * comparten el mismo eje.
 */
export function shiftShape(
  events: AttendanceEvent[],
  schedule: DaySchedule | AttendanceGroup,
  day: Date,
  now: Date,
): ShiftShape {
  const plan = resolveSchedule(schedule, day)
  const segments = presenceSegments(events, now)
  const bands: ShiftBand[] = []
  const close = minutesOfDay(plan.end, day)

  for (const [from, to] of segments) {
    const start = minutesOfDay(from, day)
    const end = minutesOfDay(to, day)
    if (end <= start) continue
    const cut = plan.scheduled ? Math.min(Math.max(close, start), end) : start
    if (cut > start) bands.push({ from: start, to: cut, kind: 'JORNAL' })
    if (end > cut) bands.push({ from: cut, to: end, kind: 'EXTRA' })
  }

  const last = events.length
    ? events.slice().sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)).at(-1)
    : undefined
  return {
    bands,
    window: plan.scheduled ? { from: minutesOfDay(plan.start, day), to: close } : null,
    open: last?.eventType === 'IN',
  }
}
