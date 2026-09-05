import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getDashboard, type DashboardData } from './api'
import { Icon } from '../../shared/ui/Icon'
import { ErrorState, SkeletonBlock } from '../../shared/ui/PageState'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { processIdentity } from '../../shared/ui/processIdentity'
import './dashboard.css'

const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 })

const ALERT_TONE: Record<string, { className: string; label: string; icon: 'warning' | 'timer' | 'info' }> = {
  high: { className: 'is-high', label: 'Alta', icon: 'warning' },
  medium: { className: 'is-medium', label: 'Media', icon: 'timer' },
  low: { className: 'is-low', label: 'Baja', icon: 'info' },
}

function progressTone(value: number) {
  if (value >= 99.95) return 'is-complete'
  if (value > 0) return 'is-progress'
  return 'is-zero'
}

// PROCESS_DEFINITIONS order (backend/services/production_metrics.py) — the
// same sequence the route stepper and the production matrix use.
const PROCESS_ORDER = ['hab', 'arm', 'sol', 'lim', 'lib', 'gal', 'are', 'pin', 'des']

type ProcessRow = DashboardData['operations']['processes'][number]

// Averages the real per-OT process progress the API already returns (each
// active OT lists only the processes its own route uses) into one bar per
// process code — a different question than the table's per-OT column
// ("which stage is lagging across the floor" vs "how far is this OT"), so it
// earns its own panel instead of duplicating the table.
function aggregateProcesses(rows: ProcessRow[]) {
  const totals = new Map<string, { name: string; sum: number; count: number }>()
  for (const row of rows) {
    for (const step of row.processes) {
      const entry = totals.get(step.code) || { name: step.name, sum: 0, count: 0 }
      entry.sum += step.progress
      entry.count += 1
      totals.set(step.code, entry)
    }
  }
  return PROCESS_ORDER.filter((code) => totals.has(code)).map((code) => {
    const entry = totals.get(code)!
    return { code, name: entry.name, progress: entry.sum / entry.count, otCount: entry.count }
  })
}

function ProcessBreakdown({ rows }: { rows: ProcessRow[] }) {
  const aggregated = useMemo(() => aggregateProcesses(rows), [rows])
  if (aggregated.length === 0) {
    return <p className="panel-note dashboard-empty">Ninguna OT activa tiene ruta de fabricación cargada todavía.</p>
  }
  return (
    <ul className="dashboard-process-list">
      {aggregated.map((step) => {
        const identity = processIdentity(step.code, step.name)
        const tone = progressTone(step.progress)
        return (
          <li key={step.code} title={`${step.name} · ${step.otCount} OT`}>
            <span className="dashboard-process-list__code" style={{ color: identity.accent }}>{identity.short}</span>
            <span className="dashboard-process-list__track">
              <b style={{ width: `${Math.min(step.progress, 100)}%`, background: identity.accent }} />
            </span>
            <span className={`dashboard-process-list__value ${tone}`}>{step.progress.toFixed(0)}%</span>
          </li>
        )
      })}
    </ul>
  )
}

function DashboardSkeleton() {
  return (
    <section className="page dashboard-page" aria-busy="true" aria-label="Cargando panel de control">
      <header className="page-header">
        <div>
          <SkeletonBlock style={{ width: 140, height: 23 }} />
          <SkeletonBlock style={{ width: 280, height: 13, marginTop: 4 }} />
        </div>
        <SkeletonBlock style={{ width: 170, height: 30 }} />
      </header>

      <section className="summary-strip" aria-hidden="true">
        {Array.from({ length: 6 }).map((_, index) => (
          <div className="summary-cell" key={index}>
            <SkeletonBlock style={{ width: 92, height: 9 }} />
            <SkeletonBlock style={{ width: 46, height: 20 }} />
            <SkeletonBlock style={{ width: 108, height: 9 }} />
          </div>
        ))}
      </section>

      <div className="dashboard-main">
        <section className="workspace-panel dashboard-orders">
          <header className="panel-header"><SkeletonBlock style={{ width: 130, height: 9 }} /></header>
          <div className="dashboard-skeleton-rows">
            {Array.from({ length: 7 }).map((_, i) => <SkeletonBlock key={i} style={{ height: 48 }} />)}
          </div>
        </section>

        <aside className="dashboard-rail">
          <section className="workspace-panel dashboard-alerts-compact">
            <header className="panel-header"><SkeletonBlock style={{ width: 110, height: 9 }} /></header>
            <div className="dashboard-skeleton-rows">
              <SkeletonBlock style={{ height: 40 }} />
            </div>
          </section>
          <section className="workspace-panel dashboard-process-panel">
            <header className="panel-header"><SkeletonBlock style={{ width: 130, height: 9 }} /></header>
            <div className="dashboard-skeleton-rows" style={{ padding: '10px 12px' }}>
              {Array.from({ length: 5 }).map((_, i) => <SkeletonBlock key={i} style={{ height: 12 }} />)}
            </div>
          </section>
          <section className="workspace-panel dashboard-supplies">
            <header className="panel-header"><SkeletonBlock style={{ width: 150, height: 9 }} /></header>
            <div className="dashboard-skeleton-rows">
              {Array.from({ length: 3 }).map((_, i) => <SkeletonBlock key={i} style={{ height: 40 }} />)}
            </div>
          </section>
        </aside>
      </div>
    </section>
  )
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [retryToken, setRetryToken] = useState(0)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    let mounted = true
    const controller = new AbortController()

    async function fetchDashboard() {
      try {
        const result = await getDashboard(controller.signal)
        if (mounted) {
          setData(result)
          setError(null)
          const { summary, operations } = result
          setAnnouncement(
            `Panel actualizado: ${summary.active_orders} OT activas, ${operations.alerts.length} alertas.`
          )
        }
      } catch (reason: unknown) {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        if (mounted) setError('No se pudo cargar el dashboard.')
      } finally {
        if (mounted) setLoading(false)
      }
    }

    fetchDashboard()
    const interval = setInterval(fetchDashboard, 15000)
    return () => {
      mounted = false
      controller.abort()
      clearInterval(interval)
    }
  }, [retryToken])

  if (loading && !data) return <DashboardSkeleton />
  if (error && !data) {
    return <ErrorState message={error} retry={() => { setLoading(true); setRetryToken((t) => t + 1) }} />
  }
  if (!data) return null

  const { summary, operations } = data
  const { kpis, orders, processes, supplies, alerts } = operations

  // Derived, not fabricated: both counts read fields the API already returns
  // per order/supply row (packing_lists, pending) — same condition the
  // backend itself uses to generate the "OT sin Packing List" and
  // "Requerimientos pendientes" alerts.
  const blockedOrders = orders.filter((order) => order.packing_lists === 0).length
  const blockedAll = orders.length > 0 && blockedOrders === orders.length
  const readyOrders = orders.length - blockedOrders
  const pendingSupplyItems = supplies.reduce((sum, supply) => sum + supply.pending, 0)
  const otsWithPendingSupply = supplies.filter((supply) => supply.pending > 0).length
  const pendingWeightKg = Math.max(kpis.total_weight_kg - kpis.advanced_weight_kg, 0)
  const truncated = summary.active_orders > orders.length

  const readinessTone = blockedOrders === 0 ? 'is-clear' : 'is-blocking'
  const readinessCopy = blockedOrders === 0
    ? `${readyOrders} listas para fabricar`
    : blockedAll
      ? 'Bloquea el inicio de fabricación'
      : `Bloquea el avance · ${readyOrders} listas`

  const supplyTone = pendingSupplyItems === 0 ? 'is-clear' : 'is-blocking'
  const supplyCopy = pendingSupplyItems === 0
    ? 'Todo disponible'
    : `${otsWithPendingSupply} OT con pendientes`

  const delayedTone = summary.delayed_orders > 0 ? 'is-danger' : 'is-clear'
  const delayedCopy = summary.delayed_orders > 0 ? 'Requiere replanificación' : 'Al día'

  return (
    <section className="page dashboard-page" aria-labelledby="dashboard-title">
      <span className="sr-only" role="status" aria-live="polite">{announcement}</span>

      <header className="page-header">
        <div>
          <h1 className="page-title" id="dashboard-title">Dashboard</h1>
          <p className="page-subtitle">Supervisión en tiempo real de planta, órdenes de trabajo y abastecimiento</p>
        </div>
        <span className="page-header__note" title="El panel se actualiza cada 15 segundos">
          <Icon name="refresh" /> Actualización automática
        </span>
      </header>

      {/* One KPI strip: the four exception counters and the two weight
          figures read as one instrument, not as six unrelated cards. Same
          shared primitive every module now uses (workspace.css). */}
      <section className="summary-strip" aria-label="Estado operativo">
        <div className="summary-cell summary-cell--dark">
          <span>OT activas</span>
          <strong>{summary.active_orders}</strong>
          <small>en producción ahora</small>
        </div>
        <div className={`summary-cell ${readinessTone === 'is-blocking' ? 'is-warning' : 'is-positive'}`}>
          <span><i aria-hidden="true" />Sin Packing List</span>
          <strong>{blockedOrders}<i>/{orders.length}</i></strong>
          <small>{readinessCopy}</small>
        </div>
        <div className={`summary-cell ${supplyTone === 'is-blocking' ? 'is-warning' : 'is-positive'}`}>
          <span><i aria-hidden="true" />Abastecimiento pendiente</span>
          <strong>{number.format(pendingSupplyItems)}<i>ítems</i></strong>
          <small>{supplyCopy}</small>
        </div>
        <div className={`summary-cell ${delayedTone === 'is-danger' ? 'is-danger' : 'is-positive'}`}>
          <span><i aria-hidden="true" />Fuera de fecha</span>
          <strong>{summary.delayed_orders}</strong>
          <small>{delayedCopy}</small>
        </div>
        <div className="summary-cell summary-cell--primary">
          <span>Avance físico</span>
          <strong>{kpis.physical_progress.toFixed(1)}<i>%</i></strong>
          <small>{number.format(kpis.advanced_weight_kg)} de {number.format(kpis.advanced_weight_kg + pendingWeightKg)} kg</small>
        </div>
        <div className="summary-cell">
          <span>Despachado</span>
          <strong>{number.format(kpis.dispatched_kg)}<i>kg</i></strong>
          <small>Pend. galvanizado {number.format(kpis.pending_galvanizing_kg)} kg</small>
        </div>
      </section>

      <div className="dashboard-main">
        <section className="workspace-panel dashboard-orders" aria-label="Producción por OT">
          <header className="panel-header">
            <p>Producción por OT</p>
            <span className="dashboard-panel-meta">
              {truncated && <small>{orders.length} de {summary.active_orders}</small>}
              <Link to="/orders">Ver catálogo →</Link>
            </span>
          </header>
          <div className="data-table-scroll">
            <table className="data-table dashboard-orders-table">
              <thead>
                <tr>
                  <th className="is-center" scope="col">OT</th>
                  <th scope="col">Cliente / estructura</th>
                  <th className="is-center" scope="col">Avance físico</th>
                  <th className="is-num" scope="col">Kg avanzados / total</th>
                  <th className="is-center col-status" scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const isException = order.packing_lists === 0 && !blockedAll
                  return (
                    <tr key={order.id} className={isException ? 'is-blocked' : ''}>
                      <th scope="row">
                        <Link className="data-table__ref" to={`/production/orders/${order.id}`}>{order.ot}</Link>
                        <span className={`dashboard-pl-badge ${order.packing_lists === 0 ? 'is-empty' : ''}`} title="Packing Lists importados">{order.packing_lists} PL</span>
                      </th>
                      <td className="is-truncate">
                        {order.cliente || '—'}
                        <small className="data-table__sub">{order.description || 'Sin descripción'}</small>
                      </td>
                      <td className="is-center">
                        {order.packing_lists === 0 ? (
                          <span className="dashboard-cell-empty" title="Sin Packing List: todavía no hay avance que medir">—</span>
                        ) : (
                          <div className="dashboard-progress">
                            <strong className={progressTone(order.progress)}>{order.progress.toFixed(1)}%</strong>
                            <i aria-hidden="true"><b className={progressTone(order.progress)} style={{ width: `${Math.min(order.progress, 100)}%` }} /></i>
                          </div>
                        )}
                      </td>
                      <td className="is-num">
                        {order.packing_lists === 0
                          ? <span className="dashboard-cell-empty">—</span>
                          : `${number.format(order.advanced_kg)} / ${number.format(order.weight_kg)}`}
                      </td>
                      <td className="is-center col-status"><StatusBadge status={order.state} /></td>
                    </tr>
                  )
                })}
                {orders.length === 0 && (
                  <tr><td className="data-table__empty" colSpan={5}><p className="panel-note dashboard-empty">Sin órdenes activas</p></td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="dashboard-rail">
          <section className="workspace-panel dashboard-alerts-compact" aria-label="Alertas y pendientes">
            <header className="panel-header">
              <p>Alertas</p>
              <small>{alerts.length > 0 ? `${alerts.length} activas` : 'Sin alertas'}</small>
            </header>
            {alerts.length === 0 ? (
              <p className="panel-note dashboard-alerts__empty">Sin alertas operativas registradas.</p>
            ) : (
              <ul className="dashboard-alert-compact-list">
                {alerts.map((alert, index) => {
                  const tone = ALERT_TONE[alert.level] || ALERT_TONE.low
                  return (
                    <li className={`dashboard-alert-compact ${tone.className}`} key={`${alert.title}-${index}`}>
                      <span className="dashboard-alert-compact__icon"><Icon name={tone.icon} /></span>
                      <div>
                        <strong>{alert.title}</strong>
                        <span>{alert.detail}</span>
                      </div>
                      <em>{tone.label}</em>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="workspace-panel dashboard-process-panel" aria-label="Avance por proceso">
            <header className="panel-header">
              <p>Avance por proceso</p>
              <small>OTs activas</small>
            </header>
            <ProcessBreakdown rows={processes} />
          </section>

          <section className="workspace-panel dashboard-supplies" aria-label="Abastecimiento por OT">
            <header className="panel-header">
              <p>Abastecimiento por OT</p>
              <Link to="/warehouse">Abrir almacén →</Link>
            </header>
            <div className="data-table-scroll">
              <table className="data-table dashboard-supplies-table">
                <thead>
                  <tr>
                    <th scope="col">OT</th>
                    <th className="is-num" scope="col">Pendiente</th>
                    <th className="is-num" scope="col">Disponible</th>
                  </tr>
                </thead>
                <tbody>
                  {supplies.map((supply) => (
                    <tr key={supply.ot_id}>
                      <th scope="row">
                        <Link className="data-table__ref" to="/warehouse">{supply.ot}</Link>
                        <small className="data-table__sub">{supply.cliente || 'Sin cliente'}</small>
                      </th>
                      <td className="is-num">{supply.pending}</td>
                      <td className="is-num">{supply.available}</td>
                    </tr>
                  ))}
                  {supplies.length === 0 && (
                    <tr><td className="data-table__empty" colSpan={3}><p className="panel-note dashboard-empty">Sin requerimientos</p></td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </aside>
      </div>
    </section>
  )
}
