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

export function formatBusinessDateTime(value?: string | Date | null) {
  const date = toDate(value)
  return date ? DATE_TIME.format(date) : null
}

export function formatBusinessDay(value?: string | Date | null) {
  const date = toDate(value)
  return date ? DAY.format(date) : null
}

export function businessDayKey(value?: string | Date | null) {
  const date = toDate(value)
  return date ? DAY_KEY.format(date) : null
}

export function groupByBusinessDay<T>(items: T[], dateOf: (item: T) => string | null | undefined) {
  const buckets = new Map<string, { key: string; label: string; dated: boolean; time: number; items: T[] }>()
  for (const item of items) {
    const date = toDate(dateOf(item))
    const key = businessDayKey(date) ?? 'unknown'
    const bucket = buckets.get(key)
    if (bucket) {
      bucket.items.push(item)
      continue
    }
    buckets.set(key, {
      key,
      label: formatBusinessDay(date) ?? 'Sin fecha registrada',
      dated: Boolean(date),
      time: date?.getTime() ?? Number.NEGATIVE_INFINITY,
      items: [item],
    })
  }
  return [...buckets.values()].sort((left, right) => right.time - left.time)
}

const TIME = new Intl.DateTimeFormat('es-PE', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: BUSINESS_TIME_ZONE,
})

export function formatRelativeBusinessTime(value?: string | Date | null) {
  const date = toDate(value)
  if (!date) return null

  const minutes = Math.floor((Date.now() - date.getTime()) / 60000)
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
