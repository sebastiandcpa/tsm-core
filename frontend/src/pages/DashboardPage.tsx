import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { getDashboard, type DashboardData } from '../api/dashboard'
import { Icon } from '../components/Icon'
import { ErrorState, LoadingState } from '../components/PageState'
import { StatusBadge } from '../components/StatusBadge'
import { processIdentity } from '../features/production/processIdentity'
import '../styles/dashboard.css'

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

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    const controller = new AbortController()

    async function fetchDashboard() {
      try {
        const result = await getDashboard(controller.signal)
        if (mounted) {
          setData(result)
          setError(null)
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
  }, [])

  if (loading && !data) return <LoadingState label="Cargando panel de control" />
  if (error && !data) return <ErrorState message={error} />
  if (!data) return null

  const { summary, operations } = data
  const { kpis, orders, processes, supplies, alerts } = operations

  return (
    <section className="page dashboard-page" aria-labelledby="dashboard-title">
      <header className="page-header">
        <div>
          <h1 className="page-title" id="dashboard-title">Dashboard operacional</h1>
          <p className="page-subtitle">Operación MES · datos en vivo del catálogo de OTs</p>
        </div>
        <span className="page-header__note" title="El panel se actualiza cada 15 segundos">
          <Icon name="refresh" /> Actualización automática
        </span>
      </header>

      <section className="summary-strip" aria-label="Indicadores operativos">
        <div className="summary-cell summary-cell--dark">
          <span>OT en proceso</span>
          <strong>{summary.active_orders}</strong>
          <small>Órdenes activas</small>
        </div>
        <div className="summary-cell">
          <span>Avance físico</span>
          <strong>{kpis.physical_progress.toFixed(1)}%</strong>
          <small>{number.format(kpis.advanced_weight_kg)} kg equivalentes</small>
        </div>
        <div className={`summary-cell ${summary.delayed_orders > 0 ? 'summary-cell--attention is-danger' : ''}`}>
          <span>{summary.delayed_orders > 0 && <i aria-hidden="true" />}OT fuera de fecha</span>
          <strong>{summary.delayed_orders}</strong>
          <small>Según fecha de término</small>
        </div>
        <div className="summary-cell">
          <span>Pendiente galvanizado</span>
          <strong>{number.format(kpis.pending_galvanizing_kg)}</strong>
          <small>kg liberados sin galvanizar</small>
        </div>
        <div className="summary-cell">
          <span>Peso despachado</span>
          <strong>{number.format(kpis.dispatched_kg)}</strong>
          <small>kg registrados en despacho</small>
        </div>
      </section>

      <section className="workspace-panel dashboard-alerts" aria-label="Alertas y pendientes">
        <header className="panel-header">
          <p>Alertas y pendientes</p>
          <small>{alerts.length > 0 ? `${alerts.length} activas` : 'Sin alertas'}</small>
        </header>
        {alerts.length === 0 ? (
          <p className="panel-note dashboard-alerts__empty">Sin alertas operativas registradas.</p>
        ) : (
          <ul className="dashboard-alert-list">
            {alerts.map((alert, index) => {
              const tone = ALERT_TONE[alert.level] || ALERT_TONE.low
              return (
                <li className={`dashboard-alert ${tone.className}`} key={`${alert.title}-${index}`}>
                  <Icon name={tone.icon} />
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

      <div className="dashboard-grid">
        <section className="workspace-panel" aria-label="Producción por OT">
          <header className="panel-header">
            <p>Producción por OT</p>
            <Link to="/orders">Ver catálogo →</Link>
          </header>
          <div className="data-table-scroll dashboard-scroll">
            <table className="data-table dashboard-orders-table">
              <thead>
                <tr>
                  <th scope="col">OT</th>
                  <th scope="col">Cliente / estructura</th>
                  <th className="is-num" scope="col">PL</th>
                  <th scope="col">Avance físico</th>
                  <th className="is-num" scope="col">Kg avanzados / total</th>
                  <th className="is-center" scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <th scope="row">
                      <Link className="data-table__ref" to={`/production/orders/${order.id}`}>{order.ot}</Link>
                    </th>
                    <td className="is-truncate">
                      {order.cliente || '—'}
                      <small className="data-table__sub">{order.description || 'Sin descripción'}</small>
                    </td>
                    <td className="is-num">{order.packing_lists}</td>
                    <td>
                      <div className="table-progress">
                        <strong className={progressTone(order.progress)}>{order.progress.toFixed(1)}%</strong>
                        <i aria-hidden="true"><b className={progressTone(order.progress)} style={{ width: `${Math.min(order.progress, 100)}%` }} /></i>
                      </div>
                    </td>
                    <td className="is-num">{number.format(order.advanced_kg)} / {number.format(order.weight_kg)}</td>
                    <td className="is-center"><StatusBadge status={order.state} /></td>
                  </tr>
                ))}
                {orders.length === 0 && (
                  <tr><td className="data-table__empty" colSpan={6}><p className="panel-note dashboard-empty">Sin órdenes activas</p></td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="workspace-panel" aria-label="Avance por proceso y OT">
          <header className="panel-header">
            <p>Avance por proceso</p>
            <small>Solo órdenes en proceso</small>
          </header>
          <div className="dashboard-process-list">
            {processes.length === 0 && <p className="panel-note">Sin procesos activos</p>}
            {processes.map((row) => (
              <article className="dashboard-process" key={row.id}>
                <header>
                  <div>
                    <Link className="data-table__ref" to={`/production/orders/${row.id}`}>{row.ot}</Link>
                    <small>{row.cliente || 'Sin cliente'}</small>
                  </div>
                  <strong className={progressTone(row.progress)}>{row.progress.toFixed(1)}%</strong>
                </header>
                <div className="dashboard-process__steps">
                  {row.processes.map((step) => (
                    <div
                      key={step.code}
                      style={{ '--process-accent': processIdentity(step.code, step.name).accent } as CSSProperties}
                    >
                      <span title={step.name}>{processIdentity(step.code, step.name).short}</span>
                      <i aria-hidden="true"><b style={{ width: `${Math.min(step.progress, 100)}%` }} /></i>
                      <strong>{step.progress.toFixed(0)}%</strong>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="workspace-panel dashboard-supplies" aria-label="Abastecimiento por OT">
          <header className="panel-header">
            <p>Abastecimiento por OT</p>
            <Link to="/warehouse">Abrir almacén →</Link>
          </header>
          <div className="data-table-scroll dashboard-scroll">
            <table className="data-table dashboard-supplies-table">
              <thead>
                <tr>
                  <th scope="col">OT</th>
                  <th className="is-num" scope="col">Requerimientos</th>
                  <th className="is-num" scope="col">Pendiente</th>
                  <th className="is-num" scope="col">Comprado</th>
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
                    <td className="is-num">{supply.requirements}</td>
                    <td className="is-num">{supply.pending}</td>
                    <td className="is-num">{supply.purchased}</td>
                    <td className="is-num">{supply.available}</td>
                  </tr>
                ))}
                {supplies.length === 0 && (
                  <tr><td className="data-table__empty" colSpan={5}><p className="panel-note dashboard-empty">Sin requerimientos</p></td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </section>
  )
}
