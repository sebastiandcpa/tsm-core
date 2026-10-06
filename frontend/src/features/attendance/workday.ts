import type { AttendanceEvent, AttendanceGroup, DaySchedule } from './types'


export interface WorkSchedule {
  workdays: number[]
  start: number
  end: number
  breakStart: number
  breakEnd: number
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
  UNASSIGNED: PLANT,
}

export const LATE_TOLERANCE_MINUTES = 15

export interface WorkdayHours {
  workedMinutes: number
  jornalMinutes: number
  overtimeMinutes: number
  specialMinutes?: number
  lateMinutes: number
  scheduled: boolean
  label: string
}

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
  schedule: DaySchedule | AttendanceGroup,
  day: Date,
  now: Date,
): WorkdayHours {
  const plan = resolveSchedule(schedule, day)
  const segments = presenceSegments(events, now)

  let beforeClose = 0
  let afterClose = 0
  for (const [arrived, to] of segments) {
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

export function formatHours(minutes: number): string {
  if (minutes <= 0) return '—'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

function minutesOfDay(at: number, day: Date): number {
  const midnight = new Date(day)
  midnight.setHours(0, 0, 0, 0)
  return (at - midnight.getTime()) / 60_000
}

export interface ShiftBand {
  from: number
  to: number
  kind: 'JORNAL' | 'EXTRA'
}

export interface ShiftShape {
  bands: ShiftBand[]
  window: { from: number; to: number } | null
  open: boolean
}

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
