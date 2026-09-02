import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { LoadingState, ErrorState } from '../components/PageState'
import { getDashboard, DashboardData } from '../api/dashboard'
import '../styles/dashboard.css'
import { StatusBadge } from '../components/StatusBadge'

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [loading, setLoading] = useState(true)
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date())

  useEffect(() => {
    let mounted = true
    const controller = new AbortController()
    
    async function fetchDashboard() {
      try {
        const result = await getDashboard(controller.signal)
        if (mounted) {
          setData(result)
          setError(null)
          setLastUpdate(new Date())
        }
      } catch (err: any) {
        if (mounted && err.name !== 'AbortError') {
          setError(err)
        }
      } finally {
        if (mounted) {
          setLoading(false)
        }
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

  if (loading && !data) return <LoadingState label="Cargando panel de control..." />
  if (error && !data) return <ErrorState message="No se pudo cargar el dashboard." />
  if (!data) return null

  const { summary, operations } = data
  const { kpis, orders, processes, supplies, alerts } = operations

  const formatNumber = (num: number) => num.toLocaleString('es-CL')
  const formatTime = (date: Date) => date.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })

  return (
    <section className="mes-dashboard-page" aria-labelledby="dashboard-title">
      <header className="dashboard-heading flex items-center justify-between">
        <div>
          <span className="tsm-eyebrow">OPERACIÓN MES</span>
          <h1 id="dashboard-title" className="tsm-title">Dashboard operacional</h1>
        </div>
        <div className="dashboard-refresh-note" title="Se actualiza cada 15 segundos">
          <Icon name="refresh" />
          <span>Actualización automática</span>
        </div>
      </header>

      <div className="mes-kpi-grid grid">
        <div className="mes-kpi-card flex surface">
          <div className="mes-kpi-icon flex items-center justify-center bg-blue-50">
            <Icon name="orders" />
          </div>
          <div className="mes-kpi-copy flex-1 flex flex-col justify-center">
            <small>OT EN PROCESO</small>
            <strong>{summary.active_orders}</strong>
            <p>Órdenes activas</p>
          </div>
        </div>
        <div className="mes-kpi-card flex surface">
          <div className="mes-kpi-icon flex items-center justify-center bg-blue-50">
            <Icon name="activity" />
          </div>
          <div className="mes-kpi-copy flex-1 flex flex-col justify-center">
            <small>AVANCE FÍSICO</small>
            <strong>{kpis.physical_progress.toFixed(1)}%</strong>
            <p>{formatNumber(kpis.advanced_weight_kg)} kg equivalentes</p>
          </div>
        </div>
        <div className="mes-kpi-card flex surface">
          <div className="mes-kpi-icon flex items-center justify-center bg-red-50">
            <Icon name="warning" />
          </div>
          <div className="mes-kpi-copy flex-1 flex flex-col justify-center">
            <small>OT FUERA DE FECHA</small>
            <strong>{summary.delayed_orders}</strong>
            <p>Según fecha de término</p>
          </div>
        </div>
        <div className="mes-kpi-card flex surface">
          <div className="mes-kpi-icon flex items-center justify-center bg-orange-50">
            <Icon name="timer" />
          </div>
          <div className="mes-kpi-copy flex-1 flex flex-col justify-center">
            <small>PENDIENTE GALVANIZADO</small>
            <strong>{formatNumber(kpis.pending_galvanizing_kg)}</strong>
            <p>kg liberados aún no galvanizados</p>
          </div>
        </div>
        <div className="mes-kpi-card flex surface">
          <div className="mes-kpi-icon flex items-center justify-center bg-green-50">
            <Icon name="truck" />
          </div>
          <div className="mes-kpi-copy flex-1 flex flex-col justify-center">
            <small>PESO DESPACHADO</small>
            <strong>{formatNumber(kpis.dispatched_kg)}</strong>
            <p>kg registrados en despacho</p>
          </div>
        </div>
      </div>

      <div className="mes-dashboard-grid grid">
        <div className="flex flex-col gap-10">
          <section className="mes-panel surface">
            <header className="mes-panel-header flex items-center justify-between">
              <h2>Producción por OT</h2>
              <Link to="/orders">Ver catálogo &rarr;</Link>
            </header>
            <div id="dashboard-orders">
              <table className="mes-table dashboard-orders-table w-full">
                <thead>
                  <tr>
                    <th className="text-left">OT</th>
                    <th className="text-left">CLIENTE / ESTRUCTURA</th>
                    <th className="text-right">PL</th>
                    <th className="text-left">AVANCE FÍSICO</th>
                    <th className="text-right">KG AVANZADOS / TOTAL</th>
                    <th className="text-center">ESTADO</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map(order => (
                    <tr key={order.ot}>
                      <td>
                        <Link to={`/production/orders/${order.ot}`} className="mes-table-link font-bold text-blue-600 hover:underline">{order.ot}</Link>
                      </td>
                      <td>
                        <strong>{order.cliente}</strong>
                        <small className="block truncate">{order.description}</small>
                      </td>
                      <td className="text-right">{order.packing_lists}</td>
                      <td>
                        <div className="mes-progress-cell">
                          <span>{order.progress.toFixed(1)}%</span>
                          <i className="block w-full"><b className="block h-full" style={{ width: `${order.progress}%` }}></b></i>
                        </div>
                      </td>
                      <td className="text-right">
                        {formatNumber(order.advanced_kg)} / {formatNumber(order.weight_kg)}
                      </td>
                      <td className="text-center">
                        <StatusBadge status={order.state} />
                      </td>
                    </tr>
                  ))}
                  {orders.length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-center py-4 text-gray-500">Sin órdenes activas</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="mes-panel surface">
            <header className="mes-panel-header flex items-center justify-between">
              <h2>Abastecimiento por OT</h2>
              <Link to="/warehouse">Abrir almacén &rarr;</Link>
            </header>
            <div id="dashboard-supplies">
              <table className="mes-table dashboard-supplies-table w-full">
                <thead>
                  <tr>
                    <th className="text-left">OT</th>
                    <th className="text-center">REQUERIMIENTOS</th>
                    <th className="text-center">PENDIENTE</th>
                    <th className="text-center">COMPRADO</th>
                    <th className="text-center">DISPONIBLE</th>
                  </tr>
                </thead>
                <tbody>
                  {supplies.map(supply => (
                    <tr key={supply.ot_id}>
                      <td>
                        <Link to={`/warehouse?ot=${supply.ot_id}`} className="mes-table-link font-bold text-blue-600 hover:underline">{supply.ot}</Link>
                        <small className="block truncate">{supply.cliente}</small>
                      </td>
                      <td>{supply.requirements}</td>
                      <td>{supply.pending}</td>
                      <td>{supply.purchased}</td>
                      <td>{supply.available}</td>
                    </tr>
                  ))}
                  {supplies.length === 0 && (
                    <tr>
                      <td colSpan={5} className="text-center py-4 text-gray-500">Sin requerimientos</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-10">
          <section className="mes-panel surface">
            <header className="mes-panel-header flex items-center justify-between">
              <h2>Avance por proceso y OT</h2>
              <span className="mes-panel-hint text-gray-500">Solo órdenes en proceso</span>
            </header>
            <div id="dashboard-processes" className="mes-process-orders">
              {processes.map(proc => (
                <article key={proc.ot} className="mes-process-order">
                  <header>
                    <div className="mes-process-order-identity">
                      <Link to={`/production/orders/${proc.ot}`} className="font-bold text-blue-600 hover:underline">{proc.ot}</Link>
                      <small>{proc.cliente}</small>
                    </div>
                    <div className="mes-process-overall">
                      <small>GLOBAL</small>
                      <div className="mes-progress-cell">
                        <span>{proc.progress.toFixed(1)}%</span>
                        <i className="block w-full"><b className="block h-full" style={{ width: `${proc.progress}%` }}></b></i>
                      </div>
                    </div>
                  </header>
                  <div className="mes-process-order-grid">
                    {proc.processes.map(step => (
                      <div key={step.code} className="mes-process-step">
                        <span>{step.name}</span>
                        <div className="mes-progress-cell">
                          <i className="block w-full"><b className="block h-full" style={{ width: `${step.progress}%` }}></b></i>
                          <span>{step.progress.toFixed(0)}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
              {processes.length === 0 && (
                <div className="mes-empty is-compact text-center text-gray-500">
                  Sin procesos activos
                </div>
              )}
            </div>
          </section>

          <section className="mes-panel surface mes-panel-alerts">
            <header className="mes-panel-header flex items-center justify-between">
              <h2>Alertas y pendientes</h2>
            </header>
            <div id="dashboard-alerts" className="mes-alert-list">
              {alerts.map((alert, idx) => {
                const iconName = alert.level === 'high' ? 'warning' : alert.level === 'medium' ? 'timer' : 'info'
                const severityClass = alert.level === 'high' ? 'is-high' : alert.level === 'medium' ? 'is-medium' : 'is-low'
                const severityLabel = alert.level === 'high' ? 'ALTA' : alert.level === 'medium' ? 'MEDIA' : 'BAJA'
                return (
                  <article key={idx} className={`flex ${severityClass}`}>
                    <Icon name={iconName} className="flex-shrink-0" />
                    <div>
                      <div>
                        <strong>{alert.title}</strong>
                        <span className="mes-alert-severity">{severityLabel}</span>
                      </div>
                      <span className="block text-gray-600 mt-1">{alert.detail}</span>
                    </div>
                  </article>
                )
              })}
              {alerts.length === 0 && (
                <div className="mes-empty is-compact text-center text-gray-500">
                  Sin alertas operativas
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      <div className="mes-report-strip grid items-center">
        <header>
          <h2>Reportes operativos</h2>
          <p>Exportación rápida de datos</p>
        </header>
        <div className="mes-report-actions">
          <Link to="/reports/avance-ot" className="flex items-center justify-center gap-2">
            <Icon name="report" />
            <span>Avance OT</span>
          </Link>
          <Link to="/reports/elementos-faltantes" className="flex items-center justify-center gap-2">
            <Icon name="report" />
            <span>Elementos faltantes</span>
          </Link>
          <Link to="/reports/pendiente-galvanizado" className="flex items-center justify-center gap-2">
            <Icon name="report" />
            <span>Pendiente galvanizado</span>
          </Link>
          <Link to="/reports/abastecimiento" className="flex items-center justify-center gap-2">
            <Icon name="report" />
            <span>Abastecimiento</span>
          </Link>
          <Link to="/reports/export-pdf" className="flex items-center justify-center gap-2">
            <Icon name="download" />
            <span>Exportar PDF</span>
          </Link>
        </div>
      </div>
    </section>
  )
}
