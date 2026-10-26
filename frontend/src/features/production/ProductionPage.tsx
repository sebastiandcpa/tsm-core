import './production.css'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useCan } from '../../shared/session'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { ApiClientError } from '../../shared/api/client'
import { getProductionTracking } from './api'
import { Icon } from '../../shared/ui/Icon'
import { FilterMenu } from '../../shared/ui/FilterMenu'
import { ContextFilterPanel } from '../../shared/ui/ContextFilterPanel'
import { EmptyState, ErrorState, SkeletonSummary, SkeletonTable } from '../../shared/ui/PageState'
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
const ATTENTION_FILTERS = [
  { value: 'all', label: 'Todas las OTs' },
  { value: 'attention', label: 'Con alertas' },
  { value: 'delayed', label: 'Fuera de fecha' },
  { value: 'unprepared', label: 'Sin Packing List' },
]

export function ProductionPage() {
  const canGenerateReports = useCan('reports.generate')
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

  const hasInsights = !loading && !error && (data.processes.length > 0 || data.alerts.length > 0)

  return (
    <section className="page tracking-page" aria-label="Seguimiento general de producción" aria-busy={loading || undefined}>
      <header className="page-header">
        <div>
          <h1 className="page-title">Producción</h1>
          <p className="page-subtitle">{moduleDescription('/production')}</p>
        </div>
        {canGenerateReports ? <Link className="button button--secondary" to="/production/informes-generales">Informes generales</Link> : <span className="page-header__note"><Icon name="production" /> Seguimiento de planta</span>}
      </header>

      {loading ? <SkeletonSummary label="Cargando resumen de producción" /> : !error && <section className="summary-strip" aria-label="Resumen de producción">
        <div className="summary-cell summary-cell--dark">
          <span>OTs en proceso</span>
          <strong>{data.summary.active_orders}</strong>
          <small>activas en planta</small>
        </div>
        <div className="summary-cell summary-cell--primary">
          <span>Avance físico</span>
          <strong>{data.summary.physical_progress.toFixed(1)}<i>%</i></strong>
          <small>{number.format(data.summary.advanced_weight_kg)} de {number.format(data.summary.total_weight_kg)} kg</small>
        </div>
        <div className="summary-cell is-positive">
          <span><i aria-hidden="true" />Preparadas</span>
          <strong>{data.summary.prepared_orders}</strong>
          <small>con packing o entregables</small>
        </div>
        <div className={`summary-cell ${data.summary.delayed_orders > 0 ? 'is-danger' : 'is-positive'}`}>
          <span><i aria-hidden="true" />Fuera de fecha</span>
          <strong>{data.summary.delayed_orders}</strong>
          <small>{data.summary.active_orders === 0 ? 'Sin OT activas' : data.summary.delayed_orders > 0 ? 'Requiere replanificación' : 'Al día'}</small>
        </div>
        <div className="summary-cell">
          <span>Kg avanzados</span>
          <strong>{number.format(data.summary.advanced_weight_kg)}</strong>
          <small>sobre {number.format(data.summary.total_weight_kg)} kg totales</small>
        </div>
      </section>}

      <div className={`tracking-workspace${hasInsights ? '' : ' is-single-column'}`}>
        <section className="monitoring-panel" aria-label="Órdenes activas en seguimiento">
          <header className="panel-header">
            <p>Órdenes activas</p>
            <small>{loading ? 'Actualizando…' : error ? 'Datos no disponibles' : `${data.meta.filtered} de ${data.meta.total_active}`}</small>
          </header>
          <form className="workspace-toolbar tracking-toolbar" onSubmit={submitSearch} role="search">
            <label className="toolbar-search">
              <span className="sr-only">Buscar en Seguimiento</span>
              <Icon name="search" />
              <input type="text" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} placeholder="Buscar por OT, cliente o descripción" />
              {searchInput && (
                <button type="button" className="orders-search__clear" onClick={() => { setSearchInput(''); setSearch('') }} aria-label="Limpiar búsqueda" title="Limpiar búsqueda">
                  <Icon name="close" />
                </button>
              )}
            </label>
            <div className="tracking-toolbar__actions">
              <ContextFilterPanel context="Producción" active={attention !== 'all'}>
              <FilterMenu
                className="tracking-filter-menu"
                label="Alerta"
                ariaLabel="Filtrar alertas de seguimiento"
                value={attention}
                options={ATTENTION_FILTERS}
                onChange={(value) => setAttention(value as ProductionTrackingAttention)}
              />
              </ContextFilterPanel>
              <button className="button button--primary tracking-apply-btn" type="submit">Aplicar</button>
            </div>
          </form>
          {loading && <SkeletonTable rows={8} />}
          {!loading && error && <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />}
          {!loading && !error && data.orders.length === 0 && <EmptyState
            title={search || attention !== 'all' ? 'Sin resultados' : 'No hay OT en seguimiento'}
            message={search || attention !== 'all' ? 'Ninguna OT coincide con los filtros aplicados.' : 'No se encontraron órdenes activas para mostrar.'}
            action={search || attention !== 'all' ? <button type="button" className="button button--secondary" onClick={() => { setSearchInput(''); setSearch(''); setAttention('all') }}>Restablecer filtros</button> : undefined}
          />}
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

        {hasInsights && <aside className="tracking-insights" aria-label="Indicadores complementarios">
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
            ))}</div> : <div className="tracking-clear-state"><Icon name="activity" /><strong>Sin alertas activas</strong><span>No hay incidencias por ahora.</span></div>}
          </section>
        </aside>}
      </div>
    </section>
  )
}
