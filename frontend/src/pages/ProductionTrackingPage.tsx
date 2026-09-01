import { useEffect, useState, type FormEvent } from 'react'
import { ApiClientError } from '../api/client'
import { getProductionTracking } from '../api/productionTracking'
import { Icon } from '../components/Icon'
import { EmptyState, ErrorState, LoadingState } from '../components/PageState'
import { ProductionMonitoringRow } from '../features/production/ProductionMonitoringRow'
import type {
  ProductionTrackingAttention,
  ProductionTrackingData,
} from '../types/api'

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

  const metrics = [
    ['OTs en proceso', data.summary.active_orders, 'Supervisión activa'],
    ['Avance físico', `${data.summary.physical_progress.toFixed(1)}%`, `${number.format(data.summary.advanced_weight_kg)} de ${number.format(data.summary.total_weight_kg)} kg`],
    ['Preparadas', data.summary.prepared_orders, 'Con Packing List'],
    ['Fuera de fecha', data.summary.delayed_orders, 'Según término registrado'],
  ] as const

  return (
    <section className="page-stack tracking-page" aria-labelledby="tracking-title">
      <header className="page-heading production-heading">
        <div><h1 className="sr-only" id="tracking-title">Seguimiento de producción</h1>
          <p>Supervisa prioridades, fechas y avance transversal de las órdenes en proceso.</p></div>
      </header>

      <section className="production-summary surface" aria-label="Resumen de seguimiento">
        <header><span>Estado transversal</span><small>Producción activa</small></header>
        <div className="production-summary__metrics">{metrics.map(([label, value, detail], index) => (
          <article className={index === 3 && Number(value) > 0 ? 'requires-attention' : undefined} key={label}>
            <span>{label}</span><strong>{value}</strong><small>{detail}</small>
          </article>
        ))}</div>
      </section>

      <div className={`tracking-workspace ${data.processes.length === 0 && data.alerts.length === 0 ? 'is-single-column' : ''}`}>
        <section className="surface monitoring-panel" aria-label="Órdenes activas en seguimiento">
          <header className="production-queue__header">
            <div><p className="eyebrow">Supervisión transversal</p><h2>Órdenes activas</h2></div>
            <span>{data.meta.filtered} de {data.meta.total_active}</span>
          </header>
          <form className="orders-toolbar tracking-toolbar" onSubmit={submitSearch} role="search">
            <label className="search-control"><span className="sr-only">Buscar en Seguimiento</span><Icon name="search" />
              <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} placeholder="Buscar por OT, cliente o descripción" />
            </label>
            <label className="select-control"><span className="sr-only">Filtrar alertas de seguimiento</span>
              <select value={attention} onChange={(event) => setAttention(event.target.value as ProductionTrackingAttention)}>
                <option value="all">Todas las OTs activas</option>
                <option value="attention">Con alertas</option>
                <option value="delayed">Fuera de fecha</option>
                <option value="unprepared">Sin Packing List</option>
              </select>
            </label>
            <button className="button button--secondary" type="submit">Aplicar</button>
          </form>
          {loading && <LoadingState label="Consolidando seguimiento de producción" />}
          {!loading && error && <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />}
          {!loading && !error && data.orders.length === 0 && <EmptyState title="No hay OTs con estos filtros" message="Ajusta la búsqueda o el criterio de atención." />}
          {!loading && !error && data.orders.length > 0 && (
            <div className="monitoring-list">{data.orders.map((order) => <ProductionMonitoringRow order={order} key={order.id} />)}</div>
          )}
        </section>

        {(data.processes.length > 0 || data.alerts.length > 0) && <aside className="tracking-insights" aria-label="Indicadores complementarios">
          <section className="surface tracking-insight-panel">
            <header><div><p className="eyebrow">Vista consolidada</p><h2>Avance por proceso</h2></div><span>{data.processes.length}</span></header>
            {data.processes.length > 0 ? <div className="tracking-process-summary">{data.processes.map((process) => (
              <article key={process.code}>
                <div><strong>{process.name}</strong><span>{process.progress.toFixed(1)}%</span></div>
                <i><b style={{ width: `${process.progress}%` }} /></i>
                <small>{number.format(process.advanced_weight_kg)} de {number.format(process.total_weight_kg)} kg</small>
              </article>
            ))}</div> : <EmptyState title="Sin procesos medibles" message="Los avances aparecerán cuando exista fabricación registrada." />}
          </section>
          <section className="surface tracking-insight-panel">
            <header><div><p className="eyebrow">Atención operativa</p><h2>Alertas activas</h2></div><span>{data.alerts.length}</span></header>
            {data.alerts.length > 0 ? <div className="tracking-alert-list">{data.alerts.map((alert, index) => (
              <article className={`is-${alert.level}`} key={`${alert.title}-${index}`}><i /><div><strong>{alert.title}</strong><span>{alert.detail}</span></div></article>
            ))}</div> : <div className="tracking-clear-state"><Icon name="activity" /><strong>Sin alertas activas</strong><span>No hay incidencias derivadas de los datos actuales.</span></div>}
          </section>
        </aside>}
      </div>
    </section>
  )
}
