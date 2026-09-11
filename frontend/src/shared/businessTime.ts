/**
 * The timezone TSM Core reports operations in.
 *
 * Instants travel from the API as UTC with an explicit offset, so the only
 * question left on this side is which wall clock to read them against. Plant
 * work is scheduled, executed and reported in Peru, so every operational
 * timestamp is rendered against America/Lima rather than the timezone the
 * viewer's laptop happens to be set to. Nothing here subtracts hours: the
 * conversion is the browser's, from a real timezone database.
 */
export const BUSINESS_TIME_ZONE = 'America/Lima'

const DATE_TIME = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: BUSINESS_TIME_ZONE,
})

const DAY = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: BUSINESS_TIME_ZONE,
})

/** ``en-CA`` is ISO-shaped, which makes the bucket key sort and compare. */
const DAY_KEY = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: BUSINESS_TIME_ZONE,
})

export function toDate(value?: string | Date | null) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** "17 ago. 2026, 10:29 a. m." */
export function formatBusinessDateTime(value?: string | Date | null) {
  const date = toDate(value)
  return date ? DATE_TIME.format(date) : null
}

/** "17/08/2026" */
export function formatBusinessDay(value?: string | Date | null) {
  const date = toDate(value)
  return date ? DAY.format(date) : null
}

/**
 * "2026-08-17" — the Peru calendar day an instant falls on.
 *
 * Grouping on the viewer's local day would file a photograph taken at 8 p.m.
 * in Lima under the following day for anyone east of it.
 */
export function businessDayKey(value?: string | Date | null) {
  const date = toDate(value)
  return date ? DAY_KEY.format(date) : null
}

const TIME = new Intl.DateTimeFormat('es-PE', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: BUSINESS_TIME_ZONE,
})

/**
 * Cercanía legible de un instante: "Hace 3 min", "Hoy, 08:31", "Ayer, 17:42"
 * y, a partir de ahí, la fecha con su hora.
 *
 * El día se compara contra el calendario de planta (`businessDayKey`), no
 * contra el del navegador: un acceso de las 23:30 en Lima no puede aparecer
 * como «Ayer» para quien mire desde otro huso.
 */
export function formatRelativeBusinessTime(value?: string | Date | null) {
  const date = toDate(value)
  if (!date) return null

  const minutes = Math.floor((Date.now() - date.getTime()) / 60000)
  // Un instante en el futuro (relojes desfasados) no se narra como pasado.
  if (minutes < 0) return `${formatBusinessDay(date)} ${TIME.format(date)}`
  if (minutes < 1) return 'Hace un momento'
  if (minutes < 60) return `Hace ${minutes} min`

  const today = businessDayKey(new Date())
  const day = businessDayKey(date)
  if (day === today) {
    const hours = Math.floor(minutes / 60)
    return hours < 6 ? `Hace ${hours} h` : `Hoy, ${TIME.format(date)}`
  }
  const yesterday = businessDayKey(new Date(Date.now() - 86400000))
  if (day === yesterday) return `Ayer, ${TIME.format(date)}`

  return `${formatBusinessDay(date)} ${TIME.format(date)}`
}
