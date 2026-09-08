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
