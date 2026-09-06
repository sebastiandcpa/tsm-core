import { useId, useMemo } from 'react'
import { EmptyState } from '../../shared/ui/PageState'
import { processIdentity } from '../../shared/ui/processIdentity'
import type { DashboardOrderHours, DashboardProcessHours } from './api'

const decimal = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

function hours(value: string | number | null | undefined) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.max(parsed, 0) : 0
}

export function ManHoursDonut({ rows, unavailableMessage }: { rows: DashboardProcessHours[]; unavailableMessage?: string }) {
  const titleId = useId()
  const descriptionId = useId()
  const segments = useMemo(() => rows
    .map((row) => ({ ...row, value: hours(row.man_hours), color: processIdentity(row.code, row.name).accent }))
    .filter((row) => row.value > 0), [rows])
  const total = segments.reduce((sum, row) => sum + row.value, 0)

  if (unavailableMessage) {
    return <EmptyState title="Datos de tareo no disponibles" message={unavailableMessage} />
  }
  if (total <= 0) {
    return <EmptyState title="Sin tareo registrado para este período" message="No hay horas-hombre validadas para distribuir por proceso." />
  }

  let accumulated = 0
  return <div className="dashboard-donut-layout">
    <div className="dashboard-donut">
      <svg viewBox="0 0 220 220" role="img" aria-labelledby={`${titleId} ${descriptionId}`}>
        <title id={titleId}>Horas-hombre por proceso</title>
        <desc id={descriptionId}>{decimal.format(total)} horas-hombre distribuidas en {segments.length} procesos.</desc>
        <circle className="dashboard-donut__track" cx="110" cy="110" r="72" pathLength="100" />
        {segments.map((segment) => {
          const percentage = segment.value / total * 100
          const offset = -accumulated
          accumulated += percentage
          return <circle
            className="dashboard-donut__segment"
            key={`${segment.process_id}-${segment.code}`}
            cx="110"
            cy="110"
            r="72"
            pathLength="100"
            stroke={segment.color}
            strokeDasharray={`${percentage} ${100 - percentage}`}
            strokeDashoffset={offset}
            transform="rotate(-90 110 110)"
            tabIndex={0}
            role="img"
            aria-label={`${segment.name}: ${decimal.format(segment.value)} horas-hombre, ${decimal.format(percentage)} por ciento del total`}
          ><title>{segment.name} · {decimal.format(segment.value)} HH · {decimal.format(percentage)}%</title></circle>
        })}
      </svg>
      <div className="dashboard-donut__total" aria-hidden="true"><strong>{decimal.format(total)}</strong><span>HH totales</span></div>
    </div>
    <ul className="dashboard-donut-legend" aria-label="Detalle de horas-hombre por proceso">
      {segments.map((segment) => {
        const percentage = segment.value / total * 100
        return <li key={`${segment.process_id}-${segment.code}`}>
          <i style={{ background: segment.color }} aria-hidden="true" />
          <span>{segment.name}</span>
          <strong>{decimal.format(segment.value)} HH</strong>
          <small>{decimal.format(percentage)}%</small>
        </li>
      })}
    </ul>
  </div>
}

export function ManHoursByOrderBars({ rows, unavailableMessage }: { rows: DashboardOrderHours[]; unavailableMessage?: string }) {
  const sorted = useMemo(() => rows
    .map((row) => ({ ...row, value: hours(row.man_hours) }))
    .filter((row) => row.value > 0)
    .sort((left, right) => right.value - left.value || left.ot.localeCompare(right.ot))
    .slice(0, 10), [rows])
  const maximum = sorted[0]?.value || 0

  if (unavailableMessage) {
    return <EmptyState title="Datos de tareo no disponibles" message={unavailableMessage} />
  }
  if (sorted.length === 0) {
    return <EmptyState title="Sin tareo registrado para este período" message="No hay horas-hombre validadas para comparar por OT." />
  }

  return <div className="dashboard-bars">
    <span className="sr-only">Barras ordenadas de mayor a menor, mostrando como máximo diez órdenes.</span>
    <ol aria-label="Horas-hombre por OT">
      {sorted.map((row) => <li key={row.ot_id} data-hours={row.value}>
        <div className="dashboard-bars__label"><strong>{row.ot}</strong><small>{row.client || 'Sin cliente'}</small></div>
        <div className="dashboard-bars__track" role="meter" aria-label={`${row.ot}: ${decimal.format(row.value)} horas-hombre`} aria-valuemin={0} aria-valuemax={maximum} aria-valuenow={row.value} title={`${row.ot} · ${row.client || 'Sin cliente'} · ${decimal.format(row.value)} horas-hombre`}>
          <i style={{ width: `${row.value / maximum * 100}%` }} />
        </div>
        <strong className="dashboard-bars__value">{decimal.format(row.value)} HH</strong>
      </li>)}
    </ol>
    {rows.length > 10 && <p className="panel-note">Top 10 de {rows.length} OTs con tareo.</p>}
  </div>
}
