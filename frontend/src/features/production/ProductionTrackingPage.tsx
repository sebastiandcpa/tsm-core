import { useEffect, useState, type FormEvent } from 'react'
import { ApiClientError } from '../../shared/api/client'
import { getProductionTracking } from './api'
import { Icon } from '../../shared/ui/Icon'
import { EmptyState, ErrorState, SkeletonTable } from '../../shared/ui/PageState'
import { ProductionQueueRow } from './components/ProductionQueueRow'
import type {
  ProductionTrackingAttention,
  ProductionTrackingData,
} from './types'

const emptyData: ProductionTrackingData = {
  summary: {
    active_orders: 0,
    physical_progress: 0,
    delayed_orders: 0,
    prepared_orders: 0,
    total_weight_kg: 0,
    advanced_weight_kg: 0,
  },
  orders: [],
  processes: [],
  alerts: [],
  meta: { total_active: 0, filtered: 0, attention: 'all' },
}

const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 })

export function ProductionTrackingPage() {
  const [data, setData] = useState(emptyData)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [attention, setAttention] = useState<ProductionTrackingAttention>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(null)
    getProductionTracking({ search, attention }, controller.signal)
      .then((response) => setData(response.data))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof ApiClientError ? reason.message : 'Ocurrió un error inesperado.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [search, attention, reloadKey])

  function submitSearch(event: FormEvent) {
    event.preventDefault(); setSearch(searchInput.trim())
  }

  return (
    <section className="page tracking-page" aria-labelledby="tracking-title">
      <header className="page-header">
        <div>
          <h1 className="page-title" id="tracking-title">Seguimiento de producción</h1>
          <p className="page-subtitle">Supervisión transversal de prioridades, fechas y avance de órdenes activas</p>
        </div>
        <span className="page-header__note">{data.meta.total_active} OTs activas</span>
      </header>

      <section className="production-readout" aria-label="Resumen de seguimiento">
        <div className="production-readout__item production-readout__item--primary">
          <span>OTs en proceso</span>
          <strong>{data.summary.active_orders}</strong>
        </div>
        <div className="production-readout__item">
          <span>Avance físico</span>
          <strong className="is-active">{data.summary.physical_progress.toFixed(1)}%</strong>
        </div>
        <div className="production-readout__item">
          <span>Preparadas</span>
          <strong className="is-positive">{data.summary.prepared_orders}</strong>
        </div>
        <div className={`production-readout__item ${data.summary.delayed_orders > 0 ? 'is-danger' : ''}`}>
          <span>Fuera de fecha</span>
          <strong className={data.summary.delayed_orders > 0 ? 'is-danger' : ''}>{data.summary.delayed_orders}</strong>
        </div>
      </section>

      <div className="tracking-workspace">
        <section className="monitoring-panel" aria-label="Órdenes activas en seguimiento">
          <header className="panel-header">
            <p>Órdenes activas</p>
            <small>{data.meta.filtered} de {data.meta.total_active}</small>
          </header>
          <form className="workspace-toolbar tracking-toolbar" onSubmit={submitSearch} role="search">
            <label className="toolbar-search"><span className="sr-only">Buscar en Seguimiento</span><Icon name="search" />
              <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} placeholder="Buscar por OT, cliente o descripción" />
            </label>
            <label className="toolbar-select"><span className="sr-only">Filtrar alertas de seguimiento</span>
              <select value={attention} onChange={(event) => setAttention(event.target.value as ProductionTrackingAttention)}>
                <option value="all">Todas las OTs activas</option>
                <option value="attention">Con alertas</option>
                <option value="delayed">Fuera de fecha</option>
                <option value="unprepared">Sin Packing List</option>
              </select>
            </label>
            <button className="button button--primary" type="submit">Aplicar</button>
          </form>
          {loading && <SkeletonTable rows={8} />}
          {!loading && error && <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />}
          {!loading && !error && data.orders.length === 0 && <EmptyState title="No hay OTs con estos filtros" message="Ajusta la búsqueda o el criterio de atención." />}
          {!loading && !error && data.orders.length > 0 && (
            <div className="data-table-scroll tracking-table-scroll">
              <table className="data-table production-queue-table tracking-table">
                <thead>
                  <tr>
                    <th scope="col">OT / cliente</th>
                    <th scope="col">Descripción</th>
                    <th scope="col">Preparación</th>
                    <th scope="col">Ruta</th>
                    <th className="is-center" scope="col">Avance</th>
                    <th className="is-center" scope="col">Kg av. / total</th>
                    <th scope="col">Término</th>
                    <th className="is-center" scope="col">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {data.orders.map((order) => <ProductionQueueRow order={order} key={order.id} />)}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {(data.processes.length > 0 || data.alerts.length > 0) && <aside className="tracking-insights" aria-label="Indicadores complementarios">
          <section className="tracking-insight-panel">
            <header className="panel-header"><p>Avance por proceso</p><small>{data.processes.length} procesos</small></header>
            {data.processes.length > 0 ? <div className="tracking-process-summary">{data.processes.map((process) => (
              <article key={process.code}>
                <div><strong>{process.name}</strong><span>{process.progress.toFixed(1)}%</span></div>
                <i><b style={{ width: `${process.progress}%` }} /></i>
                <small>{number.format(process.advanced_weight_kg)} de {number.format(process.total_weight_kg)} kg</small>
              </article>
            ))}</div> : <p className="panel-note tracking-panel-empty">Sin procesos medibles todavía.</p>}
          </section>
          <section className="tracking-insight-panel">
            <header className="panel-header"><p>Alertas activas</p><small>{data.alerts.length} activas</small></header>
            {data.alerts.length > 0 ? <div className="tracking-alert-list">{data.alerts.map((alert, index) => (
              <article className={`is-${alert.level}`} key={`${alert.title}-${index}`}><i /><div><strong>{alert.title}</strong><span>{alert.detail}</span></div></article>
            ))}</div> : <div className="tracking-clear-state"><Icon name="activity" /><strong>Sin alertas activas</strong><span>No hay incidencias derivadas de los datos actuales.</span></div>}
          </section>
        </aside>}
      </div>
    </section>
  )
}
