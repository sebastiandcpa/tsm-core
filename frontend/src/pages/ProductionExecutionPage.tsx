import { useEffect, useState, type FormEvent } from 'react'
import { ApiClientError } from '../api/client'
import { getProductionOrders } from '../api/production'
import { Icon } from '../components/Icon'
import { EmptyState, ErrorState, LoadingState } from '../components/PageState'
import { ProductionOrderCard } from '../features/production/ProductionOrderCard'
import { ProductionSubnav } from '../features/production/ProductionSubnav'
import type { PageMeta, ProductionOrderListItem, ProductionQueueSummary } from '../types/api'

const emptySummary: ProductionQueueSummary = { total: 0, in_progress: 0, prepared: 0, delayed: 0 }

export function ProductionExecutionPage({ canViewTracking }: { canViewTracking: boolean }) {
  const [orders, setOrders] = useState<ProductionOrderListItem[]>([])
  const [meta, setMeta] = useState<PageMeta | null>(null)
  const [summary, setSummary] = useState(emptySummary)
  const [statuses, setStatuses] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(null)
    getProductionOrders({ page, pageSize: 18, search, status }, controller.signal)
      .then((response) => {
        setOrders(response.data); setMeta(response.meta)
        setSummary(response.summary); setStatuses(response.facets.statuses)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof ApiClientError ? reason.message : 'Ocurrió un error inesperado.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [page, search, status, reloadKey])

  function submitSearch(event: FormEvent) {
    event.preventDefault(); setPage(1); setSearch(searchInput.trim())
  }

  const kpis = [
    ['Órdenes disponibles', summary.total, 'OTs visibles para fabricación', 'blue'],
    ['En proceso', summary.in_progress, 'Fabricación iniciada', 'orange'],
    ['Preparadas', summary.prepared, 'Con Packing List', 'green'],
    ['Fuera de fecha', summary.delayed, 'Requieren atención', 'red'],
  ] as const

  return (
    <section className="page-stack production-page" aria-labelledby="production-title">
      <header className="page-heading production-heading">
        <div><p className="eyebrow">Producción</p><h1 id="production-title">Ejecución</h1>
          <p>Selecciona la próxima OT y continúa su fabricación en el workspace operativo.</p></div>
        <ProductionSubnav canViewTracking={canViewTracking} />
      </header>

      <section className="production-kpis" aria-label="Resumen de ejecución">
        {kpis.map(([label, value, detail, tone]) => (
          <article className={`production-kpi production-kpi--${tone}`} key={label}>
            <span>{label}</span><strong>{value}</strong><small>{detail}</small>
          </article>
        ))}
      </section>

      <section className="surface production-queue" aria-label="Cola de fabricación">
        <header className="production-queue__header">
          <div><p className="eyebrow">Cola de fabricación</p><h2>Trabajo disponible</h2></div>
          <span>{meta?.total ?? 0} órdenes</span>
        </header>
        <form className="orders-toolbar production-toolbar" onSubmit={submitSearch} role="search">
          <label className="search-control"><span className="sr-only">Buscar en Producción</span><Icon name="search" />
            <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} placeholder="Buscar por OT, cliente o descripción" />
          </label>
          <label className="select-control"><span className="sr-only">Filtrar por estado productivo</span>
            <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
              <option value="">Todos los estados</option>{statuses.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <button className="button button--secondary" type="submit">Aplicar</button>
        </form>

        {loading && <LoadingState label="Preparando cola de fabricación" />}
        {!loading && error && <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />}
        {!loading && !error && orders.length === 0 && <EmptyState title="No hay órdenes disponibles con estos filtros" message="Prueba con otro término o estado de producción." />}
        {!loading && !error && orders.length > 0 && (
          <div className="production-grid">{orders.map((order) => <ProductionOrderCard order={order} key={order.id} />)}</div>
        )}
        {!loading && !error && meta && meta.total_pages > 1 && (
          <nav className="pagination" aria-label="Paginación de la cola de producción">
            <button disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Anterior</button>
            <span>Página {meta.page} de {meta.total_pages}</span>
            <button disabled={page >= meta.total_pages} onClick={() => setPage((value) => value + 1)}>Siguiente</button>
          </nav>
        )}
      </section>
    </section>
  )
}
