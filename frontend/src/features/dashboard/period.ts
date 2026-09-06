export type DashboardPeriodPreset = '7d' | '14d' | '30d' | 'current-month' | 'previous-month' | 'custom'

export interface DashboardPeriodRange {
  from: string
  to: string
}

export const DASHBOARD_PERIODS: Array<{ value: DashboardPeriodPreset; label: string }> = [
  { value: '7d', label: 'Últimos 7 días' },
  { value: '14d', label: 'Últimos 14 días' },
  { value: '30d', label: 'Últimos 30 días' },
  { value: 'current-month', label: 'Mes actual' },
  { value: 'previous-month', label: 'Mes anterior' },
  { value: 'custom', label: 'Personalizado' },
]

const PRESET_KEYS = new Set<DashboardPeriodPreset>(DASHBOARD_PERIODS.map((period) => period.value))

function localDate(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate())
}

export function formatLocalDate(value: Date) {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function subtractDays(value: Date, days: number) {
  const date = localDate(value)
  date.setDate(date.getDate() - days)
  return date
}

export function periodRange(preset: Exclude<DashboardPeriodPreset, 'custom'>, today = new Date()): DashboardPeriodRange {
  const reference = localDate(today)
  if (preset === 'current-month') {
    return { from: formatLocalDate(new Date(reference.getFullYear(), reference.getMonth(), 1)), to: formatLocalDate(reference) }
  }
  if (preset === 'previous-month') {
    const start = new Date(reference.getFullYear(), reference.getMonth() - 1, 1)
    const end = new Date(reference.getFullYear(), reference.getMonth(), 0)
    return { from: formatLocalDate(start), to: formatLocalDate(end) }
  }
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 14
  return { from: formatLocalDate(subtractDays(reference, days - 1)), to: formatLocalDate(reference) }
}

export function validPreset(value: string | null): DashboardPeriodPreset {
  return value && PRESET_KEYS.has(value as DashboardPeriodPreset) ? value as DashboardPeriodPreset : '14d'
}

export function validIsoDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

export function rangeFromQuery(
  preset: DashboardPeriodPreset,
  from: string | null,
  to: string | null,
  today = new Date(),
): DashboardPeriodRange {
  if (preset === 'custom' && validIsoDate(from) && validIsoDate(to) && from <= to) return { from, to }
  return periodRange(preset === 'custom' ? '14d' : preset, today)
}
