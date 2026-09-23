import type { CSSProperties, ReactNode } from 'react'
import { Icon, type IconName } from '../../shared/ui/Icon'

export interface Insight {
  label: string
  value: string | number
  hint?: string
  icon: IconName
  tone?: 'blue' | 'green' | 'amber'
}

export function InsightStrip({ items, label }: { items: Insight[]; label: string }) {
  return <div className="summary-strip attendance-insights" role="group" aria-label={label} style={{ '--attendance-insight-count': items.length } as CSSProperties}>
    {items.map((item, index) => <div className={`summary-cell attendance-insight ${index === 0 ? 'summary-cell--dark' : ''} ${item.tone ? `is-${item.tone}` : ''}`} key={item.label}>
      <span className="attendance-insight__label"><Icon name={item.icon} size={15} />{item.label}</span>
      <strong>{item.value}</strong>
      {item.hint && <small>{item.hint}</small>}
    </div>)}
  </div>
}

export type VisualTone = 'green' | 'blue' | 'amber' | 'neutral' | 'muted' | 'red'

export function StateTag({ tone, children }: { tone: VisualTone; children: ReactNode }) {
  return <span className={`attendance-tag is-${tone}`}><span className="attendance-tag__dot" aria-hidden="true" />{children}</span>
}

export interface DistributionItem {
  key: string
  label: string
  value: number
  tone: VisualTone
}

export function DistributionBars({
  items, label, selected, onSelect,
}: {
  items: DistributionItem[]
  label: string
  selected?: string
  onSelect?: (key: string) => void
}) {
  const max = Math.max(1, ...items.map(item => item.value))
  return <div className="attendance-distribution" role="group" aria-label={label}>
    {items.map(item => {
      const content = <>
        <span className="attendance-distribution__name">{item.label}</span>
        <span className="attendance-distribution__track" aria-hidden="true"><span className={`is-${item.tone}`} style={{ width: `${item.value / max * 100}%` }} /></span>
        <strong>{item.value}</strong>
      </>
      return onSelect
        ? <button type="button" className="attendance-distribution__row" key={item.key} aria-pressed={selected === item.key} aria-label={`${item.label}: ${item.value}. Filtrar`} onClick={() => onSelect(item.key)}>{content}</button>
        : <div className="attendance-distribution__row" key={item.key} aria-label={`${item.label}: ${item.value}`}>{content}</div>
    })}
  </div>
}

export interface DailyStatus {
  date: string
  total: number
  complete: number
  incomplete: number
  no_record: number
  open: number
  unscheduled: number
}

const statusSegments: { key: keyof Omit<DailyStatus, 'date' | 'total'>; label: string; tone: VisualTone }[] = [
  { key: 'complete', label: 'Completas', tone: 'green' },
  { key: 'open', label: 'En curso', tone: 'blue' },
  { key: 'incomplete', label: 'Incompletas', tone: 'amber' },
  { key: 'no_record', label: 'Sin registro', tone: 'neutral' },
  { key: 'unscheduled', label: 'Sin jornada', tone: 'muted' },
]

export function DailyStatusChart({ days }: { days: DailyStatus[] }) {
  const visible = days.slice(-14)
  if (!visible.length) return null
  return <section className="attendance-chart-panel" aria-label="Estado de jornadas por fecha">
    <header className="attendance-chart-panel__head"><div><h3>Jornadas por fecha</h3><p>Últimas {visible.length} fechas del rango · toda la selección</p></div><Icon name="activity" size={18} /></header>
    <div className="attendance-chart-legend" aria-hidden="true">{statusSegments.filter(segment => days.some(day => day[segment.key])).map(segment => <span key={segment.key}><i className={`is-${segment.tone}`} />{segment.label}</span>)}</div>
    <div className="attendance-daily-bars">{visible.map(day => <div className="attendance-daily-bars__row" key={day.date} aria-label={`${day.date}: ${day.complete} completas, ${day.open} en curso, ${day.incomplete} incompletas, ${day.no_record} sin registro, ${day.unscheduled} sin jornada`}>
      <time dateTime={day.date}>{day.date.slice(8)}/{day.date.slice(5, 7)}</time>
      <div className="attendance-daily-bars__track" aria-hidden="true">{statusSegments.map(segment => day[segment.key] > 0 && <span key={segment.key} className={`is-${segment.tone}`} style={{ width: `${day[segment.key] / day.total * 100}%` }} />)}</div>
      <strong>{day.total}</strong>
    </div>)}</div>
  </section>
}

export interface DailyHours { date: string; jornal: number; extras: number; special: number }

export function DailyHoursChart({ days, format }: { days: DailyHours[]; format: (minutes: number) => string }) {
  const visible = days.slice(-14)
  if (!visible.length) return null
  const max = Math.max(1, ...visible.map(day => day.jornal + day.extras + day.special))
  return <section className="attendance-chart-panel" aria-label="Horas reportadas por fecha">
    <header className="attendance-chart-panel__head"><div><h3>Horas por fecha</h3><p>Últimas {visible.length} fechas del rango · toda la selección</p></div><Icon name="reports" size={18} /></header>
    <div className="attendance-chart-legend" aria-hidden="true"><span><i className="is-green" />Jornal</span><span><i className="is-blue" />Extras</span><span><i className="is-amber" />Domingo / feriado</span></div>
    <div className="attendance-daily-bars">{visible.map(day => {
      const total = day.jornal + day.extras + day.special
      const style = { '--bar-width': `${total / max * 100}%` } as CSSProperties
      return <div className="attendance-daily-bars__row" key={day.date} aria-label={`${day.date}: jornal ${format(day.jornal)}, extras ${format(day.extras)}, domingo o feriado ${format(day.special)}`}>
        <time dateTime={day.date}>{day.date.slice(8)}/{day.date.slice(5, 7)}</time>
        <div className="attendance-daily-bars__track" aria-hidden="true"><div className="attendance-daily-bars__filled" style={style}>
          {day.jornal > 0 && <span className="is-green" style={{ flex: day.jornal }} />}
          {day.extras > 0 && <span className="is-blue" style={{ flex: day.extras }} />}
          {day.special > 0 && <span className="is-amber" style={{ flex: day.special }} />}
        </div></div>
        <strong>{format(total)}</strong>
      </div>
    })}</div>
  </section>
}
