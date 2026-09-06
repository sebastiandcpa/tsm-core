import { useEffect, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { useCan } from '../../shared/session'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorNotice, ApiErrorState, EmptyState, SkeletonBlock } from '../../shared/ui/PageState'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { getDashboard, type DashboardAlert, type DashboardData, type DashboardOrderRow } from './api'
import { ManHoursByOrderBars, ManHoursDonut } from './DashboardCharts'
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

const integer = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const compactMoney = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const date = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' })

const ALERT_TONE: Record<string, { className: string; label: string; icon: 'warning' | 'timer' | 'info' }> = {
  alta: { className: 'is-high', label: 'Alta', icon: 'warning' },
  high: { className: 'is-high', label: 'Alta', icon: 'warning' },
  media: { className: 'is-medium', label: 'Media', icon: 'timer' },
  medium: { className: 'is-medium', label: 'Media', icon: 'timer' },
  baja: { className: 'is-low', label: 'Baja', icon: 'info' },
  low: { className: 'is-low', label: 'Baja', icon: 'info' },
}

function asError(reason: unknown) {
  return reason instanceof Error ? reason : new Error('No se pudo cargar el dashboard.')
}

function numeric(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function formatDate(value: string | null) {
  if (!value) return null
  const parts = value.split('-').map(Number)
  if (parts.length !== 3) return value
  const parsed = new Date(parts[0], parts[1] - 1, parts[2])
  return Number.isNaN(parsed.getTime()) ? value : date.format(parsed)
}

function valueOrUnknown(value: string | number | null, suffix = '', decimals = false) {
  const parsed = numeric(value)
  if (parsed === null) return <span className="dashboard-unknown">Sin datos</span>
  return <>{decimals ? decimal.format(parsed) : integer.format(parsed)}{suffix && <small>{suffix}</small>}</>
}

function DashboardKpi({ label, value, helper, tone = '' }: { label: string; value: ReactNode; helper: string; tone?: string }) {
  return <article className={`dashboard-kpi workspace-panel ${tone}`}>
    <span>{label}</span>
    <strong>{value}</strong>
    <small>{helper}</small>
  </article>
}

function DashboardSkeleton() {
  return <section className="page dashboard-page" aria-busy="true" aria-label="Cargando dashboard">
    <header className="page-header"><div><SkeletonBlock style={{ width: 140, height: 23 }} /><SkeletonBlock style={{ width: 280, height: 13, marginTop: 4 }} /></div><SkeletonBlock style={{ width: 360, height: 36 }} /></header>
    <div className="dashboard-kpi-grid" aria-hidden="true">{Array.from({ length: 4 }).map((_, index) => <div className="dashboard-kpi workspace-panel" key={index}><SkeletonBlock style={{ width: 110, height: 10 }} /><SkeletonBlock style={{ width: 64, height: 24 }} /><SkeletonBlock style={{ width: 130, height: 10 }} /></div>)}</div>
    <div className="dashboard-chart-grid" aria-hidden="true">{Array.from({ length: 2 }).map((_, index) => <section className="workspace-panel dashboard-chart-panel" key={index}><header className="panel-header"><SkeletonBlock style={{ width: 170, height: 13 }} /></header><SkeletonBlock style={{ height: 260, margin: 16 }} /></section>)}</div>
    <section className="workspace-panel" aria-hidden="true"><header className="panel-header"><SkeletonBlock style={{ width: 210, height: 13 }} /></header><div className="dashboard-skeleton-rows">{Array.from({ length: 6 }).map((_, index) => <SkeletonBlock style={{ height: 42 }} key={index} />)}</div></section>
  </section>
}

function ProductionSummaryTable({ rows, tareoAvailable }: { rows: DashboardOrderRow[]; tareoAvailable: boolean }) {
  const showProgress = rows.some((row) => row.physical_progress !== null)
  const showKg = rows.some((row) => row.related_kg !== null)

  if (rows.length === 0) {
    return <EmptyState title="Sin OTs en fabricación" message="Ninguna OT con fechas reales de fabricación se cruza con el período seleccionado." />
  }

  return <div className="data-table-scroll dashboard-table-scroll">
    <table className="data-table dashboard-production-table">
      <thead><tr>
        <th scope="col">OT</th>
        <th scope="col">Cliente / estructura</th>
        <th scope="col">Inicio fabricación</th>
        <th scope="col">Fin producción</th>
        {showProgress && <th className="is-center" scope="col">Avance</th>}
        <th className="is-num" scope="col">Días calendario</th>
        {tareoAvailable && <><th className="is-num" scope="col">Días efectivos</th><th className="is-num" scope="col">Worker-days</th><th className="is-num" scope="col">Horas-hombre</th><th className="is-num" scope="col">Personal</th></>}
        {showKg && <th className="is-num" scope="col">Kg relacionados</th>}
        <th className="is-center" scope="col">Estado / atraso</th>
      </tr></thead>
      <tbody>
        {rows.map((row) => <tr key={row.ot_id} className={row.delayed ? 'is-delayed' : ''}>
          <th scope="row"><Link className="data-table__ref" to={`/orders/${row.ot_id}`}>{row.ot}</Link></th>
          <td className="is-truncate">{row.client || <span className="dashboard-unknown">Sin datos</span>}<small className="data-table__sub">{row.description || 'Sin descripción'}</small></td>
          <td className="text-nowrap">{formatDate(row.fabrication_start) || <span className="dashboard-unknown">Sin datos</span>}</td>
          <td className="text-nowrap">{formatDate(row.production_end) || <span className="dashboard-in-progress">En curso</span>}</td>
          {showProgress && <td className="is-center">{valueOrUnknown(row.physical_progress, '%', true)}</td>}
          <td className="is-num">{valueOrUnknown(row.calendar_days)}</td>
          {tareoAvailable && <>
            <td className="is-num">{valueOrUnknown(row.effective_days)}</td>
            <td className="is-num">{valueOrUnknown(row.worker_days)}</td>
            <td className="is-num">{valueOrUnknown(row.man_hours, ' HH', true)}</td>
            <td className="is-num">{valueOrUnknown(row.participating_workers)}</td>
          </>}
          {showKg && <td className="is-num">{valueOrUnknown(row.related_kg, ' kg', true)}</td>}
          <td className="is-center"><div className="dashboard-status-cell"><StatusBadge status={row.status || 'Sin estado'} />{row.delayed && <span className="chip chip--danger">Con atraso</span>}</div></td>
        </tr>)}
      </tbody>
    </table>
  </div>
}

function AlertRows({ alerts }: { alerts: DashboardAlert[] }) {
  if (alerts.length === 0) return <p className="panel-note dashboard-alerts-empty">Sin alertas reales para el período seleccionado.</p>
  return <ul className="dashboard-alert-list">{alerts.map((alert, index) => {
    const tone = ALERT_TONE[alert.severity.toLowerCase()] || ALERT_TONE.baja
    return <li className={`dashboard-alert ${tone.className}`} key={`${alert.code}-${alert.ot_id || 'global'}-${index}`}>
      <span className="dashboard-alert__icon"><Icon name={tone.icon} /></span>
      <div>{alert.ot && <strong>{alert.ot}</strong>}<span>{alert.message}</span></div>
      <em>{tone.label}</em>
    </li>
  })}</ul>
}

export function DashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [today] = useState(() => new Date())
  const [preset, setPreset] = useState<DashboardPeriodPreset>(() => validPreset(searchParams.get('period')))
  const [range, setRange] = useState<DashboardPeriodRange>(() => rangeFromQuery(validPreset(searchParams.get('period')), searchParams.get('from'), searchParams.get('to'), today))
  const [customFrom, setCustomFrom] = useState(range.from)
  const [customTo, setCustomTo] = useState(range.to)
  const [periodError, setPeriodError] = useState('')
  const [data, setData] = useState<DashboardData | null>(null)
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

  if (loading && !data) return <DashboardSkeleton />
  if (error && !data) return <ApiErrorState error={error} retry={() => setRefreshToken((token) => token + 1)} />
  if (!data) return null

  const tareoAvailable = data.data_quality.tareo_available
  const productionAvailable = data.data_quality.production_metadata_available
  const unavailableMessage = !tareoAvailable
    ? data.data_quality.notes[0] || 'Datos de tareo no disponibles en esta base.'
    : undefined
  const schemaError = (!tareoAvailable || !productionAvailable)
    ? new ApiClientError('SCHEMA_REQUIRED', unavailableMessage || 'Los metadatos de fabricación no están disponibles en esta base.', 503)
    : null
  const confidential = canViewLaborCost ? data.confidential : undefined

  return <section className="page dashboard-page" aria-labelledby="dashboard-title" aria-busy={loading}>
    <header className="page-header dashboard-header">
      <div><h1 className="page-title" id="dashboard-title">Dashboard</h1><p className="page-subtitle">Supervisión de fabricación y participación real de producción</p></div>
      <div className="dashboard-period-wrap">
        <label className="dashboard-period-select"><span>Período</span><select aria-label="Período global" value={preset} onChange={(event) => selectPreset(event.target.value as DashboardPeriodPreset)}>{DASHBOARD_PERIODS.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
        <button type="button" className="button button--secondary" disabled={loading} onClick={() => setRefreshToken((token) => token + 1)}><Icon name="refresh" /> {loading ? 'Actualizando…' : 'Actualizar'}</button>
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

    {error && <ApiErrorNotice error={error} retry={() => setRefreshToken((token) => token + 1)} />}
    {schemaError && <ApiErrorNotice error={schemaError} />}
    {data.data_quality.notes.length > 0 && !schemaError && <ul className="dashboard-data-notes">{data.data_quality.notes.map((note) => <li key={note}><Icon name="info" /> {note}</li>)}</ul>}

    <div className="dashboard-kpi-grid" aria-label="Indicadores del período">
      <DashboardKpi label="OTs en fabricación" value={productionAvailable ? integer.format(data.kpis.orders_in_fabrication) : '—'} helper={productionAvailable ? 'En el período seleccionado' : 'Datos no disponibles'} />
      <DashboardKpi label="Horas-hombre" value={tareoAvailable ? <>{decimal.format(Number(data.kpis.man_hours))}<small>HH</small></> : '—'} helper={tareoAvailable ? 'Tareo validado' : 'Datos de tareo no disponibles'} tone="is-primary" />
      <DashboardKpi label="Personal participante" value={tareoAvailable ? integer.format(data.kpis.participating_workers) : '—'} helper={tareoAvailable ? 'Participación real en el período' : 'Datos de tareo no disponibles'} />
      <DashboardKpi label="OTs con atraso" value={productionAvailable ? integer.format(data.kpis.delayed_orders) : '—'} helper={productionAvailable ? 'Según término programado' : 'Datos no disponibles'} tone={productionAvailable && data.kpis.delayed_orders > 0 ? 'is-danger' : ''} />
    </div>

    <div className="dashboard-chart-grid">
      <section className="workspace-panel dashboard-chart-panel" aria-labelledby="process-hours-title"><header className="panel-header"><div><h2 id="process-hours-title">Horas-hombre por proceso</h2><small>{data.period.from} — {data.period.to}</small></div></header><div className="dashboard-chart-body"><ManHoursDonut rows={data.charts.man_hours_by_process} unavailableMessage={unavailableMessage} /></div></section>
      <section className="workspace-panel dashboard-chart-panel" aria-labelledby="order-hours-title"><header className="panel-header"><div><h2 id="order-hours-title">Horas-hombre por OT</h2><small>Mayor consumo de horas en el período</small></div></header><div className="dashboard-chart-body"><ManHoursByOrderBars rows={data.charts.man_hours_by_order} unavailableMessage={unavailableMessage} /></div></section>
    </div>

    <section className="workspace-panel dashboard-production" aria-labelledby="production-summary-title">
      <header className="panel-header"><div><h2 id="production-summary-title">Resumen de producción por OT</h2><small>{data.orders.length} OTs en el período</small></div></header>
      {productionAvailable ? <ProductionSummaryTable rows={data.orders} tareoAvailable={tareoAvailable} /> : <EmptyState title="Datos de fabricación no disponibles" message={unavailableMessage || 'La base actual no contiene los metadatos requeridos.'} />}
    </section>

    <section className="workspace-panel dashboard-alerts" aria-labelledby="dashboard-alerts-title"><header className="panel-header"><h2 id="dashboard-alerts-title">Alertas / pendientes</h2><small>{data.alerts.length ? `${data.alerts.length} activas` : 'Sin alertas'}</small></header><AlertRows alerts={data.alerts} /></section>

    {confidential && <section className="workspace-panel dashboard-confidential" aria-labelledby="labor-cost-title">
      <header className="panel-header"><div><h2 id="labor-cost-title"><Icon name="access" /> Costo de mano de obra</h2><small>Información confidencial</small></div></header>
      {confidential.available === false || confidential.labor_cost_total === null ? <p className="panel-note">Los costos de mano de obra no están disponibles en esta base.</p> : <div className="dashboard-confidential__body">
        <dl><div><dt>Total del período</dt><dd>{compactMoney.format(Number(confidential.labor_cost_total))}</dd></div></dl>
        {confidential.labor_cost_by_order.length > 0 && <ol>{confidential.labor_cost_by_order.slice(0, 8).map((row) => <li key={row.ot_id}><Link to={`/orders/${row.ot_id}`}>{row.ot}</Link><strong>{compactMoney.format(Number(row.labor_cost))}</strong></li>)}</ol>}
      </div>}
    </section>}
  </section>
}
