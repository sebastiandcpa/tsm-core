import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { Link, useSearchParams } from 'react-router-dom'
import { useCan } from '../../shared/session'
import { Icon } from '../../shared/ui/Icon'
import { FilterMenu } from '../../shared/ui/FilterMenu'
import { ContextFilterPanel } from '../../shared/ui/ContextFilterPanel'
import { ApiErrorNotice, ApiErrorState, EmptyState, SkeletonBlock } from '../../shared/ui/PageState'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { getDashboard, type DashboardCurrentOrder, type DashboardData, type DashboardProcessStatus } from './api'
import {
  AverageProcessBars,
  BlockEmpty,
  ClientBars,
  LaborByOrderProcess,
  LaborCostByDay,
  OrderProgressBars,
  ProcessStatusBars,
  ProgressDistributionDonut,
  type ProcessFocus,
  type ProgressRangeKey,
} from './DashboardCharts'
import {
  DASHBOARD_PERIODS,
  periodRange,
  rangeFromQuery,
  validIsoDate,
  validPreset,
  type DashboardPeriodPreset,
  type DashboardPeriodRange,
} from './period'
import './dashboard.css'
import { orderPath } from '../orders/orderRef'

const integer = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const compactMoney = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const shortDay = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const shortDayYear = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/**
 * El período se enunciaba cuatro veces, en ISO crudo, dentro de cada panel.
 * Vive una sola vez en la cabecera de la sección y en lenguaje legible; los
 * paneles recuperan su subtítulo para explicar qué miden.
 */
function periodLabel(from: string, to: string) {
  const start = new Date(`${from}T00:00:00Z`)
  const end = new Date(`${to}T00:00:00Z`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return `${from} al ${to}`
  if (from === to) return shortDayYear.format(start)
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  return `${(sameYear ? shortDay : shortDayYear).format(start)} – ${shortDayYear.format(end)}`
}

function periodDays(from: string, to: string) {
  const start = Date.parse(`${from}T00:00:00Z`)
  const end = Date.parse(`${to}T00:00:00Z`)
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null
  return Math.round((end - start) / 86400000) + 1
}

type OrderScope = 'all' | 'active' | 'production' | 'completed'
const NO_CLIENT_FILTER = '__without_client__'

interface ExplorationFilters {
  process: ProcessFocus | null
  progressRange: ProgressRangeKey | null
  completionState: 'pending_close' | null
}

const emptyExploration: ExplorationFilters = {
  process: null,
  progressRange: null,
  completionState: null,
}

function asError(reason: unknown) {
  return reason instanceof Error ? reason : new Error('No se pudo cargar el dashboard.')
}

function DashboardKpi({
  label,
  value,
  helper,
  tone = '',
  onActivate,
  pressed = false,
}: {
  label: string
  value: ReactNode
  helper: string
  tone?: string
  onActivate?: () => void
  pressed?: boolean
}) {
  const content = <>
    <span>{label}</span>
    <strong>{value}</strong>
    <small>{helper}</small>
  </>
  if (onActivate) return <button type="button" className={`dashboard-kpi ${tone} is-actionable`} aria-pressed={pressed} onClick={onActivate}>{content}</button>
  return <article className={`dashboard-kpi ${tone}`}>{content}</article>
}

function DashboardSkeleton() {
  return <section className="page dashboard-page" aria-busy="true" aria-label="Cargando dashboard">
    <header className="page-header dashboard-header"><div><SkeletonBlock style={{ width: 150, height: 25 }} /><SkeletonBlock style={{ width: 310, height: 13, marginTop: 6 }} /></div><SkeletonBlock style={{ width: 330, height: 36 }} /></header>
    <SkeletonBlock style={{ height: 58 }} />
    <section className="workspace-panel dashboard-now"><SkeletonBlock style={{ height: 38 }} /><div className="dashboard-now__grid">{Array.from({ length: 6 }).map((_, index) => <SkeletonBlock style={{ height: 76 }} key={index} />)}</div></section>
    <div className="dashboard-kpi-grid" aria-hidden="true">{Array.from({ length: 6 }).map((_, index) => <div className="dashboard-kpi" key={index}><SkeletonBlock style={{ width: 100, height: 10 }} /><SkeletonBlock style={{ width: 62, height: 26 }} /><SkeletonBlock style={{ width: 125, height: 10 }} /></div>)}</div>
    <div className="dashboard-primary-grid" aria-hidden="true"><SkeletonBlock style={{ height: 250 }} /><SkeletonBlock style={{ height: 250 }} /></div>
  </section>
}

function summarize(orders: DashboardCurrentOrder[]) {
  const processGroups = new Map<number, DashboardProcessStatus & { progressTotal: number }>()
  for (const order of orders) {
    for (const process of order.processes) {
      const current = processGroups.get(process.process_id) || {
        process_id: process.process_id,
        code: process.code,
        name: process.name,
        order: process.order,
        not_started: 0,
        in_progress: 0,
        completed: 0,
        total: 0,
        average_progress: 0,
        progressTotal: 0,
      }
      current[process.status] += 1
      current.total += 1
      current.progressTotal += process.progress
      current.average_progress = current.progressTotal / current.total
      processGroups.set(process.process_id, current)
    }
  }
  const processStatus = Array.from(processGroups.values())
    .map(({ progressTotal: _progressTotal, ...row }) => ({ ...row, average_progress: Math.round(row.average_progress * 10) / 10 }))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
  const distribution = {
    not_started: 0,
    between_1_49: 0,
    between_50_99: 0,
    completed: 0,
    total: orders.length,
  }
  const clients = new Map<string, number>()
  for (const order of orders) {
    const clientKey = order.client || NO_CLIENT_FILTER
    clients.set(clientKey, (clients.get(clientKey) || 0) + 1)
    if (order.progress <= 0) distribution.not_started += 1
    else if (order.progress < 50) distribution.between_1_49 += 1
    else if (order.progress < 99.95) distribution.between_50_99 += 1
    else distribution.completed += 1
  }
  return {
    kpis: {
      active_orders: orders.filter((order) => order.active).length,
      average_progress: orders.length ? orders.reduce((sum, order) => sum + order.progress, 0) / orders.length : 0,
      in_production: orders.filter((order) => order.production_started && !order.production_completed).length,
      production_completed: orders.filter((order) => order.production_completed).length,
      pending_close: orders.filter((order) => order.production_completed && !order.closed).length,
      with_tracking: orders.filter((order) => order.tracking_count > 0).length,
      without_fabrication_start: orders.filter((order) => order.active && !order.fabrication_start).length,
    },
    processStatus,
    distribution,
    lowest: [...orders].sort((a, b) => a.progress - b.progress || a.ot.localeCompare(b.ot)),
    clients: Array.from(clients, ([clientKey, count]) => ({ clientKey, client: clientKey === NO_CLIENT_FILTER ? 'Sin cliente' : clientKey, orders: count }))
      .sort((a, b) => b.orders - a.orders || a.client.localeCompare(b.client)),
    photos: orders.reduce((sum, order) => sum + order.photo_count, 0),
    documents: orders.reduce((sum, order) => sum + order.document_count, 0),
  }
}

function progressMatches(order: DashboardCurrentOrder, focus: ProgressRangeKey) {
  if (focus === 'not_started') return order.progress <= 0
  if (focus === 'between_1_49') return order.progress > 0 && order.progress < 50
  if (focus === 'between_50_99') return order.progress >= 50 && order.progress < 99.95
  return order.progress >= 99.95
}

function ProductionNow({ rows, onViewAll }: { rows: DashboardCurrentOrder[]; onViewAll: () => void }) {
  const visible = rows.slice(0, 3)
  return <section className="workspace-panel dashboard-now" aria-labelledby="production-now-title">
    <header className="panel-header dashboard-now__header">
      <div><h2 id="production-now-title">OTs en producción ahora</h2><small>{rows.length ? `${rows.length} OTs con producción iniciada` : 'Estado actual de planta'}</small></div>
      {rows.length > 3 && <button type="button" className="dashboard-inline-action" onClick={onViewAll}>Ver todas las OTs en producción</button>}
    </header>
    {visible.length === 0
      ? <div className="dashboard-now__empty"><strong>No hay OTs produciéndose ahora</strong><span>La selección actual no contiene procesos iniciados pendientes de completar.</span></div>
      : <div className="dashboard-now__grid">{visible.map((row) => <article className="dashboard-now-card" key={row.ot_id}>
        <Link to={orderPath(row.ot)} aria-label={`Abrir ${row.ot}, ${decimal.format(row.progress)} por ciento, etapa ${row.current_stage}`}>
          <span className="dashboard-now-card__top"><strong>{row.ot}</strong><small>En producción</small></span>
          <span className="dashboard-now-card__client">{row.client || 'Sin cliente'}</span>
          <span className="dashboard-now-card__stage"><b>{row.current_stage}</b><em>{decimal.format(row.progress)}%</em></span>
          <span className="dashboard-now-card__progress"><i style={{ width: `${Math.max(0, Math.min(row.progress, 100))}%` }} /></span>
          <span className="dashboard-now-card__tracking">{row.tracking_count > 0 ? `${row.photo_count} fotos · ${row.document_count} documentos` : 'Sin seguimiento disponible'}<b>Abrir OT</b></span>
        </Link>
      </article>)}</div>}
  </section>
}

function completionMoment(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-')
    return `${day}/${month}/${year}`
  }
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed)
}

function RecentCompletions({ rows }: { rows: DashboardCurrentOrder[] }) {
  if (!rows.length) return <BlockEmpty title="No hay OT finalizadas en este período." message="Ninguna OT de la selección registró fin de producción dentro de estas fechas." />
  return <><ol className="dashboard-recent-list" aria-label="Completadas recientemente">
    {rows.slice(0, 5).map((row) => <li key={row.ot_id}>
      <Link to={orderPath(row.ot)} aria-label={`Abrir ${row.ot}, producción completada ${completionMoment(row.production_completed_at!)}`}>
        <span><strong>{row.ot}</strong><small>{row.client || 'Sin cliente'}</small></span>
        <time dateTime={row.production_completed_at!}>{completionMoment(row.production_completed_at!)}</time>
        <b>{decimal.format(row.progress)}%</b>
        <em className={row.closed ? 'is-closed' : 'is-pending'}>{row.closed ? 'OT cerrada' : 'Pendiente de cierre'}</em>
      </Link>
    </li>)}
  </ol>{rows.length > 5 && <p className="dashboard-limit-note">Mostrando las 5 finalizaciones más recientes de {rows.length}.</p>}</>
}

type RecentActivityEvent = DashboardData['temporal']['recent_activity']['events'][number]

function RecentActivity({ events, available, truncated, note }: { events: RecentActivityEvent[]; available: boolean; truncated: boolean; note: string | null }) {
  if (!available) return <BlockEmpty title="Actividad reciente no disponible." message="Esta base no expone el registro de eventos de producción." />
  return <div className="dashboard-activity-block">
    {events.length ? <ol className="dashboard-activity-list" aria-label="Actividad reciente">
      {events.slice(0, 8).map((event) => <li key={event.id}>
        <time dateTime={event.occurred_at}>{completionMoment(event.occurred_at)}</time>
        <Link to={orderPath(event.ot)}>{event.ot}</Link>
        <span title={event.message}>{event.message}</span>
      </li>)}
    </ol> : truncated
      ? <BlockEmpty title="Sin coincidencias entre los eventos recientes." message="Ninguno de los 100 eventos más recientes coincide con la selección; podrían existir eventos anteriores en el período." />
      : <BlockEmpty title="No hay eventos de producción en este período." message="Los eventos aparecen cuando un proceso se inicia o se completa dentro de estas fechas." />}
    {events.length > 8 && <p className="dashboard-limit-note">Mostrando 8 de {events.length} eventos que coinciden con la selección.</p>}
    {note && <p className="dashboard-temporal-note">{note}</p>}
  </div>
}

function ProductionSummaryTable({ rows, tareoAvailable }: { rows: DashboardCurrentOrder[]; tareoAvailable: boolean }) {
  if (!rows.length) return <EmptyState title="Sin OTs en esta vista" message="Quita el filtro de exploración o amplía la selección principal." />
  const visible = rows.slice(0, 100)
  return <div className="data-table-scroll dashboard-table-scroll">
    <table className="data-table dashboard-production-table">
      <thead><tr>
        <th scope="col">OT</th>
        <th scope="col">Cliente</th>
        <th scope="col">Avance</th>
        <th scope="col">Etapa actual</th>
        <th className="is-num" scope="col">Seguimiento</th>
        <th className="is-num" scope="col">HH período</th>
        <th className="is-center" scope="col">Estado</th>
      </tr></thead>
      <tbody>{visible.map((row) => <tr key={row.ot_id}>
        <th scope="row"><Link className="data-table__ref" to={orderPath(row.ot)}>{row.ot}</Link><small className="data-table__sub">{row.sites.join(', ') || 'Sin site'}</small></th>
        <td className="is-truncate">{row.client || <span className="dashboard-unknown">Sin cliente</span>}<small className="data-table__sub">{row.description || 'Sin descripción'}</small></td>
        <td><div className="dashboard-table-progress"><span><i style={{ width: `${Math.max(0, Math.min(row.progress, 100))}%` }} /></span><strong>{decimal.format(row.progress)}%</strong></div></td>
        <td>{row.current_stage}</td>
        <td className="is-num">{row.tracking_count > 0 ? <span>{row.photo_count} fotos · {row.document_count} docs</span> : <span className="dashboard-unknown">Sin archivos</span>}</td>
        <td className="is-num">{tareoAvailable ? `${decimal.format(Number(row.man_hours_period))} HH` : '—'}</td>
        <td className="is-center"><StatusBadge status={row.lifecycle_state || row.status || 'Sin estado'} /></td>
      </tr>)}</tbody>
    </table>
  </div>
}

export function DashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [today] = useState(() => new Date())
  const [preset, setPreset] = useState<DashboardPeriodPreset>(() => validPreset(searchParams.get('period')))
  const [range, setRange] = useState<DashboardPeriodRange>(() => rangeFromQuery(validPreset(searchParams.get('period')), searchParams.get('from'), searchParams.get('to'), today))
  const [customFrom, setCustomFrom] = useState(range.from)
  const [customTo, setCustomTo] = useState(range.to)
  const [periodError, setPeriodError] = useState('')
  const [scope, setScope] = useState<OrderScope>('active')
  const [client, setClient] = useState('')
  const [site, setSite] = useState('')
  const [exploration, setExploration] = useState<ExplorationFilters>(emptyExploration)
  const [data, setData] = useState<Awaited<ReturnType<typeof getDashboard>> | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshToken, setRefreshToken] = useState(0)
  const canViewLaborCost = useCan('production.labor_cost.view')

  useEffect(() => {
    if (!searchParams.has('period') || !searchParams.has('from') || !searchParams.has('to')) {
      setSearchParams({ period: preset, from: range.from, to: range.to }, { replace: true })
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getDashboard(range, controller.signal)
      .then(setData)
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(asError(reason))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [range.from, range.to, refreshToken])

  const filteredOrders = useMemo(() => {
    if (!data) return []
    return data.current.orders.filter((order) => {
      if (scope === 'active' && !order.active) return false
      if (scope === 'production' && !(order.active && order.production_started && !order.production_completed)) return false
      if (scope === 'completed' && !order.production_completed) return false
      if (client === NO_CLIENT_FILTER && order.client) return false
      if (client && client !== NO_CLIENT_FILTER && order.client !== client) return false
      if (site && !order.sites.includes(site)) return false
      return true
    })
  }, [client, data, scope, site])
  const focusedOrders = useMemo(() => filteredOrders.filter((order) => {
    if (exploration.process && !order.processes.some((process) => process.process_id === exploration.process!.processId && process.status === exploration.process!.status)) return false
    if (exploration.progressRange && !progressMatches(order, exploration.progressRange)) return false
    if (exploration.completionState === 'pending_close' && !(order.production_completed && !order.closed)) return false
    return true
  }), [exploration, filteredOrders])
  const view = useMemo(() => summarize(filteredOrders), [filteredOrders])
  const focusedView = useMemo(() => summarize(focusedOrders), [focusedOrders])
  const productionNow = useMemo(() => filteredOrders
    .filter((order) => order.active && order.production_started && !order.production_completed)
    .sort((a, b) => a.progress - b.progress || a.ot.localeCompare(b.ot)), [filteredOrders])
  const recentCompletions = useMemo(() => focusedOrders
    .filter((order) => order.production_completed && order.production_completed_at && order.production_completed_at.slice(0, 10) >= range.from && order.production_completed_at.slice(0, 10) <= range.to)
    .sort((a, b) => b.production_completed_at!.localeCompare(a.production_completed_at!)), [focusedOrders, range.from, range.to])
  const recentActivity = useMemo(() => {
    const focusedIds = new Set(focusedOrders.map((order) => order.ot_id))
    return data?.temporal.recent_activity.events.filter((event) => focusedIds.has(event.ot_id)) || []
  }, [data, focusedOrders])

  function updateUrl(nextPreset: DashboardPeriodPreset, nextRange: DashboardPeriodRange) {
    setSearchParams({ period: nextPreset, from: nextRange.from, to: nextRange.to }, { replace: true })
  }

  function selectPreset(nextPreset: DashboardPeriodPreset) {
    setPreset(nextPreset)
    setPeriodError('')
    if (nextPreset === 'custom') {
      setCustomFrom(range.from)
      setCustomTo(range.to)
      updateUrl(nextPreset, range)
      return
    }
    const nextRange = periodRange(nextPreset, today)
    setRange(nextRange)
    setCustomFrom(nextRange.from)
    setCustomTo(nextRange.to)
    updateUrl(nextPreset, nextRange)
  }

  function applyCustomPeriod() {
    if (!validIsoDate(customFrom) || !validIsoDate(customTo)) {
      setPeriodError('Selecciona fechas válidas para Desde y Hasta.')
      return
    }
    if (customFrom > customTo) {
      setPeriodError('Desde no puede ser posterior a Hasta.')
      return
    }
    const nextRange = { from: customFrom, to: customTo }
    setPeriodError('')
    setRange(nextRange)
    updateUrl('custom', nextRange)
  }

  function clearExploration() {
    setExploration({ ...emptyExploration })
  }

  function resetFilters() {
    setScope('active')
    setClient('')
    setSite('')
    clearExploration()
  }

  function showProductionSummary() {
    setScope('production')
    clearExploration()
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    document.getElementById('production-summary-title')?.scrollIntoView({ behavior, block: 'start' })
  }

  if (loading && !data) return <DashboardSkeleton />
  if (error && !data) return <ApiErrorState error={error} retry={() => setRefreshToken((token) => token + 1)} />
  if (!data) return null

  const tareoAvailable = data.data_quality.tareo_available
  const unavailableMessage = !tareoAvailable
    ? data.data_quality.notes[0] || 'Los datos de tareo no están disponibles en esta base.'
    : undefined
  const processFocus = exploration.process
  const progressFocus = exploration.progressRange
  const explorationActive = Boolean(processFocus || progressFocus || exploration.completionState)
  const filtersChanged = scope !== 'active' || Boolean(client) || Boolean(site)
  const confidential = canViewLaborCost ? data.confidential : undefined
  const focusedOrderIds = new Set(focusedOrders.map((order) => order.ot_id))
  const contextualLabor = data.charts.man_hours_by_order_process.filter((row) => focusedOrderIds.has(row.ot_id))
  const contextualCosts = confidential?.labor_cost_by_order.filter((row) => focusedOrderIds.has(row.ot_id)) || []
  const contextualCostTotal = contextualCosts.reduce((sum, row) => sum + Number(row.labor_cost || 0), 0)
  const contextualDailyCost = Array.from(
    (confidential?.labor_cost_by_day || []).reduce((costs, row) => {
      if (focusedOrderIds.has(row.ot_id)) costs.set(row.date, (costs.get(row.date) || 0) + Number(row.labor_cost || 0))
      return costs
    }, new Map<string, number>()),
    ([date, labor_cost]) => ({ date, labor_cost }),
  ).sort((a, b) => a.date.localeCompare(b.date))
  const laborQuality = data.labor_quality
  const hasLabor = tareoAvailable && contextualLabor.some((row) => row.processes.some((process) => Number(process.man_hours) > 0))
  const trackingCoverage = focusedOrders.length ? focusedView.kpis.with_tracking / focusedOrders.length * 100 : 0
  const dataQualityCount = data.data_quality.orders_without_fabrication_dates || data.data_quality.notes.length
  const processFocusName = processFocus ? view.processStatus.find((row) => row.process_id === processFocus.processId)?.name : null
  const progressFocusLabel: Record<ProgressRangeKey, string> = {
    not_started: 'Sin iniciar',
    between_1_49: 'Avance 1–49%',
    between_50_99: 'Avance 50–99%',
    completed: 'Avance 100%',
  }
  const processStatusLabel = processFocus?.status === 'not_started' ? 'No iniciado' : processFocus?.status === 'in_progress' ? 'En proceso' : 'Completado'
  const periodSpan = periodLabel(range.from, range.to)
  const periodDayCount = periodDays(range.from, range.to)

  return <section className="page dashboard-page" aria-labelledby="dashboard-title" aria-busy={loading}>
    <header className="page-header dashboard-header">
      <div><h1 className="page-title" id="dashboard-title">Dashboard</h1><p className="page-subtitle">{moduleDescription('/dashboard')}</p></div>
      <button type="button" className="button button--secondary" disabled={loading} onClick={() => setRefreshToken((token) => token + 1)}><Icon name="refresh" /> {loading ? 'Actualizando…' : 'Actualizar'}</button>
    </header>

    {error && <ApiErrorNotice error={error} retry={() => setRefreshToken((token) => token + 1)} />}
    <div className="dashboard-kpi-grid" aria-label="Indicadores actuales">
      <DashboardKpi label="OTs activas" value={integer.format(view.kpis.active_orders)} helper="Abiertas y no canceladas" tone="is-anchor" />
      <DashboardKpi label="En producción" value={integer.format(view.kpis.in_production)} helper="Con algún proceso iniciado" tone="is-progress" />
      <DashboardKpi label="Avance promedio" value={<>{decimal.format(view.kpis.average_progress)}<small>%</small></>} helper="De las OTs en vista" />
      <DashboardKpi
        label="Producción completa"
        value={integer.format(view.kpis.production_completed)}
        helper={`${integer.format(view.kpis.pending_close)} pendientes de cierre`}
        tone={view.kpis.pending_close > 0 ? 'is-warning' : ''}
        pressed={exploration.completionState === 'pending_close'}
        onActivate={view.kpis.pending_close > 0 ? () => setExploration((current) => ({ ...current, completionState: current.completionState ? null : 'pending_close' })) : undefined}
      />
      <DashboardKpi label="Con seguimiento" value={integer.format(view.kpis.with_tracking)} helper="Con fotos o documentos" />
      <DashboardKpi label="Sin fecha de inicio" value={integer.format(view.kpis.without_fabrication_start)} helper="Dato de fabricación pendiente" tone={view.kpis.without_fabrication_start > 0 ? 'is-warning' : ''} />
    </div>
    <div className="dashboard-filter-bar" aria-label="Filtros del dashboard">
      <ContextFilterPanel context="Dashboard" active={filtersChanged}>
      <FilterMenu
        label="Estado OT"
        ariaLabel="Estado de OT"
        value={scope}
        options={[
          { value: 'all', label: 'Todas' },
          { value: 'active', label: 'Activas' },
          { value: 'production', label: 'En producción' },
          { value: 'completed', label: 'Producción completada' },
        ]}
        onChange={(nextScope) => { setScope(nextScope as OrderScope); clearExploration() }}
      />
      <FilterMenu
        label="Cliente"
        value={client}
        options={[
          { value: '', label: 'Todos los clientes' },
          ...(data.current.orders.some((order) => !order.client)
            ? [{ value: NO_CLIENT_FILTER, label: 'Sin cliente' }]
            : []),
          ...data.current.filters.clients.map((option) => ({ value: option, label: option })),
        ]}
        onChange={(nextClient) => { setClient(nextClient); clearExploration() }}
      />
      <FilterMenu
        label="Site"
        value={site}
        options={[
          { value: '', label: 'Todos los sites' },
          ...data.current.filters.sites.map((option) => ({ value: option, label: option })),
        ]}
        onChange={(nextSite) => { setSite(nextSite); clearExploration() }}
      />
      </ContextFilterPanel>
      <div className="dashboard-filter-result"><strong>{integer.format(filteredOrders.length)}</strong><span>OTs en vista</span></div>
      <button type="button" className="button button--quiet" disabled={!filtersChanged && !explorationActive} onClick={resetFilters}>Restablecer</button>
      {/* La calidad de datos ocupaba una franja propia a todo el ancho para una
          sola línea de texto. Vive aquí, plegada, y se despliega como popover
          para que abrirla no empuje los KPI hacia abajo. */}
      {data.data_quality.notes.length > 0 && (
        <details className="dashboard-data-notes">
          <summary><Icon name="info" /> Calidad de datos · {dataQualityCount}</summary>
          <ul>{data.data_quality.notes.map((note) => <li key={note}>{note}</li>)}</ul>
        </details>
      )}
    </div>

    <ProductionNow rows={productionNow} onViewAll={showProductionSummary} />

    {explorationActive && <div className="dashboard-exploration" aria-label="Filtros de exploración activos">
      <span>Exploración</span>
      <div className="dashboard-exploration__chips">
        {processFocus && <button type="button" aria-label={`Quitar filtro ${processFocusName || 'Proceso'} ${processStatusLabel}`} onClick={() => setExploration((current) => ({ ...current, process: null }))}>{processFocusName || 'Proceso'} · {processStatusLabel}<i aria-hidden="true">×</i></button>}
        {progressFocus && <button type="button" aria-label={`Quitar filtro ${progressFocusLabel[progressFocus]}`} onClick={() => setExploration((current) => ({ ...current, progressRange: null }))}>{progressFocusLabel[progressFocus]}<i aria-hidden="true">×</i></button>}
        {exploration.completionState && <button type="button" aria-label="Quitar filtro pendiente de cierre" onClick={() => setExploration((current) => ({ ...current, completionState: null }))}>Pendiente de cierre<i aria-hidden="true">×</i></button>}
      </div>
      <small aria-live="polite">{focusedOrders.length} de {filteredOrders.length} OTs</small>
      <button type="button" className="dashboard-exploration__clear" onClick={clearExploration}>Limpiar selección</button>
    </div>}

    <div className="dashboard-primary-grid">
      <section className="workspace-panel dashboard-panel dashboard-process-panel" aria-labelledby="process-status-title">
        <header className="panel-header"><div><h2 id="process-status-title">Estado por proceso</h2><small>Selecciona un segmento para enfocar OTs relacionadas</small></div></header>
        <div className="dashboard-panel__body"><ProcessStatusBars rows={focusedView.processStatus} populationSize={focusedOrders.length} focus={processFocus} onFocus={(next) => setExploration((current) => ({ ...current, process: next }))} /></div>
      </section>
      <section className="workspace-panel dashboard-panel" aria-labelledby="lowest-progress-title"><header className="panel-header"><div><h2 id="lowest-progress-title">OTs con menor avance</h2><small>Las 5 OTs con menor avance · abre una para revisar</small></div></header><div className="dashboard-panel__body"><OrderProgressBars rows={focusedView.lowest} /></div></section>
    </div>

    <div className="dashboard-analysis-grid">
      <section className="workspace-panel dashboard-panel" aria-labelledby="average-process-title"><header className="panel-header"><div><h2 id="average-process-title">Avance promedio por proceso</h2><small>Promedio de la selección</small></div></header><div className="dashboard-panel__body"><AverageProcessBars rows={focusedView.processStatus} /></div></section>
      <section className="workspace-panel dashboard-panel dashboard-distribution-panel" aria-labelledby="distribution-title">
        <header className="panel-header"><div><h2 id="distribution-title">Distribución de avance</h2><small>OTs de la selección actual</small></div></header>
        <div className="dashboard-panel__body"><ProgressDistributionDonut distribution={focusedView.distribution} focus={progressFocus} onFocus={(next) => setExploration((current) => ({ ...current, progressRange: next }))} /></div>
      </section>
      <section className="workspace-panel dashboard-panel" aria-labelledby="clients-title"><header className="panel-header"><div><h2 id="clients-title">OTs por cliente</h2><small>Top 5 · selecciona para aplicar el filtro global</small></div></header><div className="dashboard-panel__body"><ClientBars rows={focusedView.clients} total={focusedOrders.length} onSelect={(nextClient) => { setClient(nextClient); clearExploration() }} /></div></section>
    </div>

    <section className="workspace-panel dashboard-panel dashboard-tracking-strip" aria-labelledby="tracking-title">
      <header className="panel-header"><div><h2 id="tracking-title">Seguimiento</h2><small>Archivos publicados en la selección</small></div></header>
      <div className="dashboard-tracking-compact">
        <div className="dashboard-tracking-compact__lead"><strong>{focusedView.kpis.with_tracking} / {focusedOrders.length}</strong><span>OTs con seguimiento</span></div>
        <p><strong>{integer.format(focusedView.photos)}</strong> fotos <i /> <strong>{integer.format(focusedView.documents)}</strong> documentos</p>
        <div className="dashboard-tracking-compact__meter"><span>{decimal.format(trackingCoverage)}% de cobertura</span><div className="dashboard-tracking-compact__track" role="meter" aria-label={`${decimal.format(trackingCoverage)} por ciento de OTs con seguimiento`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={trackingCoverage}><i style={{ width: `${trackingCoverage}%` }} /></div></div>
        <p className="dashboard-source-note"><Icon name="info" /> {data.current.tracking.process_breakdown_note}</p>
      </div>
    </section>

    <section className="dashboard-period-section" aria-labelledby="period-results-title">
      <header className="dashboard-section-header">
        <div>
          <h2 id="period-results-title">Resultados del período</h2>
          <p className="dashboard-period-meta">
            <strong>{periodSpan}</strong>
            {periodDayCount !== null && <span>{integer.format(periodDayCount)} {periodDayCount === 1 ? 'día' : 'días'}</span>}
            <span>Horas, costo y movimiento registrados en estas fechas</span>
          </p>
        </div>
        <div className="dashboard-period-wrap">
          <label className="dashboard-period-select"><span>Período</span><select aria-label="Período de actividad" value={preset} onChange={(event) => selectPreset(event.target.value as DashboardPeriodPreset)}>{DASHBOARD_PERIODS.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
        </div>
      </header>

      {preset === 'custom' && <div className="workspace-toolbar dashboard-custom-period">
        <div className="toolbar-group">
          <label className="field"><span className="field-label">Desde</span><input type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} /></label>
          <label className="field"><span className="field-label">Hasta</span><input type="date" value={customTo} onChange={(event) => setCustomTo(event.target.value)} /></label>
          <button type="button" className="button button--primary" onClick={applyCustomPeriod}>Aplicar</button>
        </div>
        {periodError && <p className="dashboard-period-error" role="alert">{periodError}</p>}
      </div>}

      <div className={`dashboard-period-rail dashboard-period-metrics ${confidential ? 'has-cost' : ''}`}>
        <section className={`workspace-panel dashboard-panel dashboard-labor-panel ${hasLabor ? '' : 'is-empty'}`} aria-labelledby="labor-title">
          <header className="panel-header"><div><h2 id="labor-title">Mano de obra</h2><small>Horas-hombre validadas por OT y proceso</small></div></header>
          <div className="dashboard-panel__body"><LaborByOrderProcess rows={contextualLabor} unavailableMessage={unavailableMessage} /></div>
          {tareoAvailable && laborQuality && <div className="dashboard-labor-quality">
            <ul aria-label="Indicadores de horas del período completo">
              <li>
                <span>Horas extra</span>
                <strong>{decimal.format(Number(laborQuality.overtime_hours || 0))}<i>HH</i></strong>
              </li>
              <li className={laborQuality.unpriced_records > 0 ? 'is-warning' : ''}>
                <span>Sin valorizar</span>
                <strong>{decimal.format(Number(laborQuality.unpriced_hours || 0))}<i>HH</i></strong>
                {laborQuality.unpriced_records > 0 && <em>Falta el jornal en {integer.format(laborQuality.unpriced_records)}</em>}
              </li>
              {laborQuality.cost_center_hours.map((centre) => <li key={centre.code}>
                <span title={centre.name}>{centre.name}</span>
                <strong>{decimal.format(Number(centre.man_hours))}<i>HH</i></strong>
              </li>)}
            </ul>
            <p>Totales del período completo, sin los filtros de exploración aplicados arriba.</p>
          </div>}
        </section>

        {confidential && <section className="workspace-panel dashboard-panel dashboard-confidential" aria-labelledby="labor-cost-title">
          <header className="panel-header"><div><h2 id="labor-cost-title">Costo de mano de obra</h2><small>Información confidencial</small></div></header>
          {confidential.available === false || confidential.labor_cost_total === null
            ? <BlockEmpty title="Los costos de mano de obra no están disponibles en esta base." message="Las horas se siguen mostrando; el jornal que las valoriza no está configurado." />
            : <><div className="dashboard-confidential__body">
              <dl><div><dt>Total de la selección</dt><dd>{compactMoney.format(contextualCostTotal)}</dd></div></dl>
              <div className="dashboard-confidential__chart">
                <strong>Costo diario</strong>
                <span>Días con costo valorizado</span>
                <LaborCostByDay rows={contextualDailyCost} />
              </div>
              {contextualCosts.length > 0 && <div className="dashboard-confidential__orders">
                <strong>Por OT</strong>
                <ol>{contextualCosts.slice(0, 8).map((row) => <li key={row.ot_id}><Link to={orderPath(row.ot)}>{row.ot}</Link><strong>{compactMoney.format(Number(row.labor_cost))}</strong></li>)}</ol>
              </div>}
            </div>{contextualCosts.length > 8 && <p className="dashboard-limit-note">Mostrando 8 de {contextualCosts.length} OTs con costo en la selección.</p>}</>}
        </section>}
      </div>

      <div className="dashboard-period-rail dashboard-temporal-grid">
        <section className="workspace-panel dashboard-panel" aria-labelledby="recent-activity-title">
          <header className="panel-header"><div><h2 id="recent-activity-title">Actividad reciente</h2><small>Eventos de producción persistidos</small></div></header>
          <RecentActivity events={recentActivity} available={data.temporal.recent_activity.available} truncated={data.temporal.recent_activity.truncated} note={data.temporal.recent_activity.note} />
        </section>
        <section className="workspace-panel dashboard-panel" aria-labelledby="recent-completions-title">
          <header className="panel-header"><div><h2 id="recent-completions-title">Completadas recientemente</h2><small>Fin de producción según filtros activos</small></div></header>
          <RecentCompletions rows={recentCompletions} />
        </section>
      </div>
    </section>

    <section className="workspace-panel dashboard-panel dashboard-production" aria-labelledby="production-summary-title">
      <header className="panel-header"><div><h2 id="production-summary-title">Resumen de OTs</h2><small>{focusedOrders.length > 100 ? `Mostrando 100 de ${focusedOrders.length}` : `${focusedOrders.length} OTs`}{explorationActive ? ' · filtros de exploración aplicados' : ''}</small></div></header>
      <ProductionSummaryTable rows={focusedOrders} tareoAvailable={tareoAvailable} />
    </section>

  </section>
}
