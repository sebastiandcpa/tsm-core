import { useId, useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../../shared/ui/PageState'
import { processIdentity } from '../../shared/ui/processIdentity'
import type {
  DashboardCurrentOrder,
  DashboardOrderProcessHours,
  DashboardProcessState,
  DashboardProcessStatus,
} from './api'
import { orderPath } from '../orders/orderRef'

const integer = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const money = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN', maximumFractionDigits: 0 })

const processStateLabels: Record<DashboardProcessState, string> = {
  not_started: 'No iniciado',
  in_progress: 'En proceso',
  completed: 'Completado',
}

export type ProgressRangeKey = 'not_started' | 'between_1_49' | 'between_50_99' | 'completed'

/**
 * Ausencia declarada dentro de un panel del período.
 *
 * Una sola línea gris se leía como contenido a medio cargar. El estado vacío
 * se nombra (qué falta) y se explica (por qué), sobre una superficie hundida
 * que lo distingue de un bloque con datos. Sin icono: estos bloques conviven
 * con el costo confidencial, que no admite decoración.
 */
export function BlockEmpty({ title, message }: { title: string; message: string }) {
  return <p className="dashboard-block-empty"><strong>{title}</strong><span>{message}</span></p>
}

export interface ProcessFocus {
  processId: number
  status: DashboardProcessState
}

function percentage(value: number) {
  return Math.max(0, Math.min(Number.isFinite(value) ? value : 0, 100))
}

function variable(name: string, value: string | number): CSSProperties {
  return { [name]: value } as CSSProperties
}

function activationKey(event: KeyboardEvent<SVGCircleElement>, action: () => void) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  action()
}

export function ProcessStatusBars({
  rows,
  populationSize,
  focus,
  onFocus,
}: {
  rows: DashboardProcessStatus[]
  populationSize: number
  focus: ProcessFocus | null
  onFocus: (focus: ProcessFocus | null) => void
}) {
  const [hiddenStates, setHiddenStates] = useState<DashboardProcessState[]>([])
  if (!rows.length) {
    return populationSize === 0
      ? <EmptyState icon={null} title="Sin OTs en esta vista" message="Quita un filtro de exploración o cambia la selección global." />
      : <EmptyState icon={null} title="Sin ruta de fabricación" message="Las OTs de esta vista todavía no tienen procesos aplicables registrados." />
  }

  function toggleState(status: DashboardProcessState) {
    setHiddenStates((current) => current.includes(status) ? current.filter((item) => item !== status) : [...current, status])
  }

  return <div className="dashboard-process-visual">
    <div className="dashboard-process-legend" aria-label="Series de estado por proceso">
      {(Object.keys(processStateLabels) as DashboardProcessState[]).map((status) => <button
        type="button"
        className={`is-${status.replace('_', '-')}`}
        aria-pressed={!hiddenStates.includes(status)}
        onClick={() => toggleState(status)}
        key={status}
      >{processStateLabels[status]}</button>)}
    </div>
    <div className="dashboard-process-stack" role="list" aria-label="Estado por proceso">
      {rows.map((row) => {
        const total = Math.max(row.total, 1)
        return <div className="dashboard-process-stack__row" role="listitem" key={row.process_id}>
          <div className="dashboard-process-stack__label"><strong title={row.name}>{row.name}</strong><span>{integer.format(row.total)} OTs</span></div>
          <div className="dashboard-process-stack__track" aria-label={`Seleccionar estado de ${row.name}`}>
            {(Object.keys(processStateLabels) as DashboardProcessState[]).map((status) => {
              const count = row[status]
              if (count <= 0) return null
              const selected = focus?.processId === row.process_id && focus.status === status
              const muted = Boolean(focus) && !selected
              const hidden = hiddenStates.includes(status)
              const label = `${row.name} · ${processStateLabels[status]}: ${count} OTs · ${decimal.format(count / total * 100)}% del proceso`
              return <button
                type="button"
                className={`dashboard-chart-tooltip-control is-${status.replace('_', '-')} ${selected ? 'is-selected' : ''} ${muted ? 'is-muted' : ''} ${hidden ? 'is-series-hidden' : ''}`}
                style={variable('--segment', `${count / total * 100}%`)}
                data-tooltip={label}
                aria-label={label}
                aria-pressed={selected}
                onClick={() => onFocus(selected ? null : { processId: row.process_id, status })}
                key={status}
              />
            })}
          </div>
          <div className="dashboard-process-stack__counts" aria-hidden="true"><span>{row.not_started}</span><span>{row.in_progress}</span><span>{row.completed}</span></div>
        </div>
      })}
    </div>
  </div>
}

export function AverageProcessBars({ rows }: { rows: DashboardProcessStatus[] }) {
  if (!rows.length) return <EmptyState icon={null} title="Sin avance por proceso" message="No hay procesos aplicables en la selección actual." />
  return <div className="dashboard-vertical-bars" role="list" aria-label="Avance promedio por proceso">
    {rows.map((row) => {
      const label = `${row.name} · ${decimal.format(row.average_progress)}% de avance promedio · ${row.total} OTs aplicables`
      return <div className="dashboard-vertical-bar dashboard-chart-tooltip-control" role="listitem" tabIndex={0} data-tooltip={label} aria-label={label} key={row.process_id}>
        <strong>{decimal.format(row.average_progress)}%</strong>
        <div className="dashboard-vertical-bar__track">
          <span role="meter" aria-label={`${row.name}: ${decimal.format(row.average_progress)} por ciento`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.average_progress} style={variable('--bar-value', `${percentage(row.average_progress)}%`)} />
        </div>
        <span title={row.name}>{row.code.toUpperCase()}</span>
      </div>
    })}
  </div>
}

interface Distribution {
  not_started: number
  between_1_49: number
  between_50_99: number
  completed: number
  total: number
}

const distributionLabels: Record<ProgressRangeKey, string> = {
  not_started: 'Sin iniciar',
  between_1_49: 'Avance 1–49%',
  between_50_99: 'Avance 50–99%',
  completed: 'Avance 100%',
}

export function ProgressDistributionDonut({
  distribution,
  focus,
  onFocus,
}: {
  distribution: Distribution
  focus: ProgressRangeKey | null
  onFocus: (focus: ProgressRangeKey | null) => void
}) {
  const titleId = useId()
  const descriptionId = useId()
  const [hovered, setHovered] = useState<ProgressRangeKey | null>(null)
  const total = distribution.total
  const keys = Object.keys(distributionLabels) as ProgressRangeKey[]
  const segments = useMemo(() => {
    let offset = 0
    return keys.map((key, index) => {
      const value = distribution[key]
      const share = total ? value / total * 100 : 0
      const segment = { key, index, value, share, offset }
      offset += share
      return segment
    })
  }, [distribution, total])
  if (!total) return <EmptyState title="Sin OTs en esta vista" message="Cambia los filtros para consultar otra población de órdenes." />

  const activeTooltip = hovered || focus
  return <div className="dashboard-distribution">
    <div className="dashboard-distribution__chart">
      <svg className="dashboard-distribution__donut" viewBox="0 0 42 42" role="group" aria-labelledby={`${titleId} ${descriptionId}`}>
        <title id={titleId}>Distribución de OTs por avance en la selección actual</title>
        <desc id={descriptionId}>{segments.map((segment) => `${distributionLabels[segment.key]}: ${segment.value}`).join('. ')}</desc>
        <circle className="dashboard-distribution__track" cx="21" cy="21" r="15.9155" />
        {segments.filter((segment) => segment.value > 0).map((segment) => {
          const selected = focus === segment.key
          const muted = Boolean(hovered || focus) && hovered !== segment.key && !selected
          const label = `${distributionLabels[segment.key]} · ${segment.value} OTs · ${decimal.format(segment.share)}% del conjunto`
          const select = () => onFocus(selected ? null : segment.key)
          return <circle
            className={`dashboard-distribution__segment range-${segment.index} ${selected ? 'is-selected' : ''} ${muted ? 'is-muted' : ''}`}
            cx="21"
            cy="21"
            r="15.9155"
            pathLength="100"
            strokeDasharray={`${segment.share} ${100 - segment.share}`}
            strokeDashoffset={-segment.offset}
            role="button"
            tabIndex={0}
            aria-label={`${label}. Seleccionar rango.`}
            aria-pressed={selected}
            onMouseEnter={() => setHovered(segment.key)}
            onMouseLeave={() => setHovered(null)}
            onFocus={() => setHovered(segment.key)}
            onBlur={() => setHovered(null)}
            onClick={select}
            onKeyDown={(event) => activationKey(event, select)}
            key={segment.key}
          />
        })}
      </svg>
      <div className="dashboard-distribution__center" aria-hidden="true"><strong>{integer.format(total)}</strong><span>OTs</span></div>
      {activeTooltip && <output className="dashboard-distribution__tooltip" aria-live="polite">
        <strong>{distributionLabels[activeTooltip]}</strong>
        <span>{distribution[activeTooltip]} OTs · {decimal.format(distribution[activeTooltip] / total * 100)}%</span>
      </output>}
    </div>
    <ul className="dashboard-distribution__legend">
      {segments.map((segment) => <li key={segment.key}><button
        type="button"
        className={focus === segment.key ? 'is-selected' : ''}
        disabled={segment.value === 0}
        aria-pressed={focus === segment.key}
        onMouseEnter={() => setHovered(segment.key)}
        onMouseLeave={() => setHovered(null)}
        onFocus={() => setHovered(segment.key)}
        onBlur={() => setHovered(null)}
        onClick={() => onFocus(focus === segment.key ? null : segment.key)}
      ><i className={`range-${segment.index}`} /><span>{distributionLabels[segment.key]}</span><strong>{segment.value}</strong></button></li>)}
    </ul>
  </div>
}

export function OrderProgressBars({ rows }: { rows: DashboardCurrentOrder[] }) {
  const [expanded, setExpanded] = useState(false)
  if (!rows.length) return <EmptyState title="Sin OTs para priorizar" message="No hay órdenes activas dentro de la selección actual." />
  const visible = rows.slice(0, expanded ? 10 : 5)
  return <div className="dashboard-ranked-wrap">
    <ol className="dashboard-ranked-bars" aria-label="OTs con menor avance">
      {visible.map((row) => <li key={row.ot_id}>
        <Link to={orderPath(row.ot)} aria-label={`Abrir ${row.ot}, avance ${decimal.format(row.progress)} por ciento`}>
          <span className="dashboard-ranked-bars__label"><strong>{row.ot}</strong><small>{row.client || 'Sin cliente'}</small></span>
          <span className="dashboard-ranked-bars__track"><i style={variable('--bar-value', `${percentage(row.progress)}%`)} /></span>
          <b>{decimal.format(row.progress)}%</b>
        </Link>
      </li>)}
    </ol>
    {rows.length > 5 && <button type="button" className="dashboard-inline-action" onClick={() => setExpanded((value) => !value)}>{expanded ? 'Ver menos' : rows.length > 10 ? 'Ver top 10' : 'Ver más'}</button>}
    {expanded && rows.length > 10 && <p className="dashboard-limit-note">Mostrando las 10 OTs de menor avance de {rows.length}.</p>}
  </div>
}

export function ClientBars({ rows, total, onSelect }: { rows: Array<{ clientKey: string; client: string; orders: number }>; total: number; onSelect: (clientKey: string) => void }) {
  const [expanded, setExpanded] = useState(false)
  if (!rows.length) return <EmptyState title="Sin clientes en esta vista" message="No hay OTs que coincidan con los filtros." />
  const max = Math.max(...rows.map((row) => row.orders), 1)
  const visible = rows.slice(0, expanded ? 10 : 5)
  return <div className="dashboard-client-wrap">
    <ol className="dashboard-client-bars" aria-label="OTs por cliente">
      {visible.map((row) => {
        const share = total ? row.orders / total * 100 : 0
        const label = `${row.client} · ${row.orders} OTs · ${decimal.format(share)}% del conjunto filtrado`
        return <li key={row.clientKey}><button type="button" className="dashboard-client-bar dashboard-chart-tooltip-control" aria-label={`${label}. Aplicar filtro global de cliente`} data-tooltip={label} onClick={() => onSelect(row.clientKey)}>
          <span title={row.client}>{row.client}</span>
          <div><i role="meter" aria-label={`${row.client}: ${row.orders} OTs`} aria-valuemin={0} aria-valuemax={max} aria-valuenow={row.orders} style={variable('--bar-value', `${row.orders / max * 100}%`)} /></div>
          <strong>{row.orders}</strong>
        </button></li>
      })}
    </ol>
    {rows.length > 5 && <button type="button" className="dashboard-inline-action" onClick={() => setExpanded((value) => !value)}>{expanded ? 'Ver menos' : rows.length > 10 ? 'Ver top 10' : 'Ver todos'}</button>}
    {expanded && rows.length > 10 && <p className="dashboard-limit-note">Mostrando los 10 clientes con más OTs de {rows.length}.</p>}
  </div>
}

export function LaborByOrderProcess({ rows, unavailableMessage }: { rows: DashboardOrderProcessHours[]; unavailableMessage?: string }) {
  if (unavailableMessage) return <BlockEmpty title="Sin HH validadas para el período." message={unavailableMessage} />
  const normalized = rows.map((row) => ({
    ...row,
    processes: row.processes
      .map((process) => ({ ...process, value: Math.max(Number(process.man_hours) || 0, 0) }))
      .filter((process) => process.value > 0),
  })).map((row) => ({ ...row, total: row.processes.reduce((sum, process) => sum + process.value, 0) }))
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total)
  if (!normalized.length) return <BlockEmpty title="Sin HH validadas para el período." message="Ninguna OT de la selección tiene horas de tareo registradas en estas fechas." />
  const max = Math.max(...normalized.map((row) => row.total), 1)
  const visible = normalized.slice(0, 8)
  return <div><div className="dashboard-labor-bars" role="list" aria-label="Horas-hombre por OT y proceso">
    {visible.map((row) => <div className="dashboard-labor-bars__row" role="listitem" key={row.ot_id}>
      <Link to={orderPath(row.ot)}>{row.ot}</Link>
      <div className="dashboard-labor-bars__scale" style={variable('--order-total', `${row.total / max * 100}%`)}>
        <div>{row.processes.map((process) => <i className="dashboard-chart-tooltip-control" tabIndex={0} aria-label={`${process.name}: ${decimal.format(process.value)} HH`} data-tooltip={`${process.name} · ${decimal.format(process.value)} HH`} key={process.code} style={{ width: `${process.value / row.total * 100}%`, background: processIdentity(process.code, process.name).accent }} />)}</div>
      </div>
      <strong>{decimal.format(row.total)} HH</strong>
    </div>)}
  </div>{normalized.length > 8 && <p className="dashboard-limit-note">Mostrando las 8 OTs con más HH de {normalized.length}.</p>}</div>
}

export function LaborCostByDay({ rows }: { rows: Array<{ date: string; labor_cost: number }> }) {
  if (!rows.length) return <BlockEmpty title="Sin costos valorizados en el período." message="Ningún día de la selección tiene jornal aplicado a las horas registradas." />
  const visible = rows.slice(-31)
  const max = Math.max(...visible.map((row) => row.labor_cost), 1)
  return <div className="dashboard-cost-days-wrap">
    <div className="dashboard-cost-days" role="list" aria-label="Costo diario de mano de obra">
      {visible.map((row) => {
        const [year, month, day] = row.date.split('-')
        const label = `${day}/${month}/${year}: ${money.format(row.labor_cost)}`
        return <div className="dashboard-cost-day dashboard-chart-tooltip-control" role="listitem" tabIndex={0} aria-label={label} data-tooltip={label} key={row.date}>
          <div><i style={variable('--bar-value', `${row.labor_cost / max * 100}%`)} /></div>
          <time dateTime={row.date}>{day}/{month}</time>
        </div>
      })}
    </div>
    {rows.length > 31 && <p className="dashboard-limit-note">Mostrando los 31 días con costo más recientes de {rows.length}.</p>}
  </div>
}
