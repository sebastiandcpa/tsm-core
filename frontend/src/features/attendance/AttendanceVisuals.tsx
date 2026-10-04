import type { CSSProperties, ReactNode } from 'react'
import type { ShiftShape } from './workday'

export interface Insight {
  label: string
  value: string | number
  hint?: string
  dot?: 'neutral' | 'green' | 'blue' | 'amber' | 'violet'
  selected?: boolean
  onClick?: () => void
  /**
   * Tono del número. Se reserva para lo que pide una acción —jornadas
   * incompletas, equipos callados—: si se colorean los cinco, ninguno destaca
   * y la tira se vuelve decoración.
   */
  tone?: 'blue' | 'green' | 'amber'
}

/**
 * Tira de cifras de una vista. Misma retícula que `.summary-strip` del resto
 * del sistema: primera celda oscura con el total, el resto plano.
 */
export function InsightStrip({ items, label, className = '', busy = false }: { items: Insight[]; label: string; className?: string; busy?: boolean }) {
  return <div className={`summary-strip attendance-insights${className ? ` ${className}` : ''}`} role="group" aria-label={label} aria-busy={busy} style={{ '--attendance-insight-count': items.length } as CSSProperties}>
    {items.map((item, index) => {
      const className = `summary-cell attendance-insight ${index === 0 ? 'summary-cell--dark' : ''} ${item.tone ? `is-${item.tone}` : ''}${item.onClick ? ` summary-cell--filter${item.selected ? ' is-selected' : ''}` : ''}`
      const content = <>
        <span className="attendance-insight__label">{item.dot && <i className={`attendance-insight__dot is-${item.dot}`} aria-hidden="true" />}{item.label}</span>
        <strong>{item.value}</strong>
        {item.hint && <small>{item.hint}</small>}
      </>
      return item.onClick
        ? <button className={className} type="button" aria-label={`${item.label}: ${item.value}`} aria-pressed={item.selected} onClick={item.onClick} key={item.label}>{content}</button>
        : <div className={className} key={item.label}>{content}</div>
    })}
  </div>
}

/** Ventana de reloj que comparten todas las barras de jornada, en minutos. */
export interface ShiftAxis { from: number; to: number }

/**
 * El eje arranca antes del turno más temprano (7:00 en planta) y llega hasta
 * bien entrada la tarde, o hasta la hora actual si ya la pasó: así la barra de
 * quien sigue dentro nunca toca el borde y se distingue de una salida real.
 *
 * Si en la vista hay un turno noche el eje se estira hasta abarcarlo: hacia
 * atrás, el ingreso de anoche, y hacia adelante, la salida de madrugada.
 */
export function shiftAxis(nowMinutes: number, shapes: ShiftShape[] = []): ShiftAxis {
  let from = 6 * 60
  let to = Math.min(24 * 60, Math.max(18 * 60, nowMinutes + 45))
  let night = false
  for (const shape of shapes) {
    const edges = [...shape.bands, ...(shape.window ? [shape.window] : [])]
    for (const edge of edges) {
      from = Math.min(from, edge.from)
      if (edge.to > 24 * 60) night = true
      to = Math.max(to, edge.to)
    }
  }
  // Sin turno noche el eje no pasa de medianoche, como siempre; con él, llega
  // a la hora en punto siguiente a la última salida.
  const start = Math.floor(from / 60) * 60
  if (night) return { from: start, to: Math.ceil(to / 60) * 60 }
  // De día el eje cubre tramos enteros de tres horas: así los rótulos llegan
  // de borde a borde y la escala queda centrada sobre la barra.
  return { from: start, to: Math.min(start + Math.ceil((Math.min(to, 24 * 60) - start) / 180) * 180, 24 * 60) }
}

const clock = (minutes: number) => {
  const inDay = ((Math.round(minutes) % 1440) + 1440) % 1440
  return `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`
}

/**
 * Rótulos cada tres horas desde el inicio del eje hasta su final, ambos
 * incluidos. Si el final no cae en el paso (turno noche, medianoche), se
 * rotula igual y se quita el anterior cuando quedaría pegado.
 */
/**
 * Rótulos del eje: como mucho cinco tramos, sea el día normal (06:00–20:00,
 * cada 3 h) o con turno noche (06:00–04:00, cada 6 h). Con un rótulo fijo cada
 * 3 h el turno noche ponía ocho horas en la cabecera y se montaban unas sobre
 * otras («06:0009:0012:00…»).
 */
function ticksOf(axis: ShiftAxis): number[] {
  const span = axis.to - axis.from
  const step = [120, 180, 240, 360, 480].find(candidate => span / candidate <= 5) ?? 480
  const ticks: number[] = []
  for (let minute = axis.from; minute <= axis.to; minute += step) ticks.push(minute)
  const last = ticks[ticks.length - 1]
  if (last !== axis.to) {
    // El último rótulo es siempre el borde; el anterior se quita si quedaría
    // pegado a él.
    if ((axis.to - last) / span < 0.15 && ticks.length > 1) ticks.pop()
    ticks.push(axis.to)
  }
  return ticks
}

const place = (axis: ShiftAxis, minute: number) =>
  `${((Math.min(Math.max(minute, axis.from), axis.to) - axis.from) / (axis.to - axis.from)) * 100}%`

/** Rótulos del eje, para la cabecera de la columna. */
export function ShiftScale({ axis }: { axis: ShiftAxis }) {
  return <span className="shift-scale" aria-hidden="true">
    {ticksOf(axis).map(minute => <span key={minute} style={{ left: place(axis, minute) }}>{clock(minute)}</span>)}
  </span>
}

/**
 * La jornada de una persona dibujada sobre el reloj del día.
 *
 * Las cifras exactas viven en las columnas de al lado; esto responde otra
 * pregunta, la que una tabla de horas no contesta: cómo fue el día. Una barra
 * que empieza tarde es una tardanza, una que llega hasta el borde derecho es
 * alguien que sigue dentro, y el tramo azul después de la hora de salida son
 * las horas extras. Como el eje es el mismo en todas las filas, comparar dos
 * personas no exige leer ningún número.
 */
export function ShiftBar({ axis, shape, now, label }: {
  axis: ShiftAxis
  shape: ShiftShape
  /** Minutos desde medianoche, para la marca de «ahora». */
  now: number
  label: string
}) {
  const width = (from: number, to: number) =>
    `${((Math.min(to, axis.to) - Math.max(from, axis.from)) / (axis.to - axis.from)) * 100}%`
  return <span className="shift-bar" role="img" aria-label={label}>
    <span className="shift-bar__track">
      {shape.window && <span
        className="shift-bar__window"
        style={{ left: place(axis, shape.window.from), width: width(shape.window.from, shape.window.to) }}
      />}
      {shape.bands.filter(band => band.to > axis.from && band.from < axis.to).map(band => <span
        key={`${band.from}-${band.kind}`}
        className={`shift-bar__band is-${band.kind.toLowerCase()}`}
        style={{ left: place(axis, band.from), width: width(band.from, band.to) }}
      />)}
      {now > axis.from && now < axis.to && (
        <span className="shift-bar__now" style={{ left: place(axis, now) }} />
      )}
    </span>
  </span>
}

export type VisualTone = 'green' | 'blue' | 'amber' | 'neutral' | 'muted' | 'red' | 'violet'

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
  with_marks?: number
  to_review?: number
}

const statusSegments: { key: keyof Omit<DailyStatus, 'date' | 'total' | 'with_marks' | 'to_review'>; label: string; tone: VisualTone }[] = [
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
    <header className="attendance-chart-panel__head"><div><h3>Jornadas por fecha</h3><p>Últimas {visible.length} fechas del rango · toda la selección</p></div></header>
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
    <header className="attendance-chart-panel__head"><div><h3>Horas por fecha</h3><p>Últimas {visible.length} fechas del rango · toda la selección</p></div></header>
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
