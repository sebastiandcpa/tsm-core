import { useEffect, useState, type FormEvent } from 'react'
import { ApiClientError } from '../shared/api/client'
import { getProductionOrders } from '../api/production'
import { Icon } from '../shared/ui/Icon'
import { EmptyState, ErrorState, SkeletonTable } from '../shared/ui/PageState'
import { ProductionQueueRow } from '../features/production/ProductionQueueRow'
import type { ProductionOrderListItem, ProductionQueueSummary } from '../features/production/types'
import type { PageMeta } from '../shared/types'

const emptySummary: ProductionQueueSummary = { total: 0, in_progress: 0, prepared: 0, delayed: 0 }

export function ProductionExecutionPage() {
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

  return (
    <section className="page production-queue-page" aria-labelledby="production-title">
      <header className="page-header">
        <div>
          <h1 className="page-title" id="production-title">Ejecución de producción</h1>
          <p className="page-subtitle">Cola de fabricación operativa y avance físico por orden</p>
        </div>
        <span className="page-header__note">{meta?.total ?? 0} órdenes en cola</span>
      </header>

      <section className="summary-strip" aria-label="Resumen de la cola de fabricación">
        <div className="summary-cell summary-cell--dark">
          <span>Órdenes disponibles</span>
          <strong>{summary.total}</strong>
          <small>OTs visibles para fabricación</small>
        </div>
        <div className="summary-cell is-active">
          <span><i aria-hidden="true" />En proceso</span>
          <strong>{summary.in_progress}</strong>
          <small>Fabricación iniciada</small>
        </div>
        <div className="summary-cell is-positive">
          <span><i aria-hidden="true" />Preparadas</span>
          <strong>{summary.prepared}</strong>
          <small>Con Packing List</small>
        </div>
        <div className={`summary-cell ${summary.delayed > 0 ? 'summary-cell--attention is-danger' : ''}`}>
          <span>{summary.delayed > 0 && <i aria-hidden="true" />}Fuera de fecha</span>
          <strong>{summary.delayed}</strong>
          <small>Requieren atención</small>
        </div>
      </section>

      <section className="workspace-panel" aria-label="Cola de fabricación">
        <form className="workspace-toolbar" onSubmit={submitSearch} role="search">
          <div className="toolbar-group">
            <label className="toolbar-search">
              <span className="sr-only">Buscar en Producción</span>
              <Icon name="search" />
              <input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                maxLength={100}
                placeholder="Buscar por OT, cliente o descripción"
              />
            </label>
            <label className="toolbar-select">
              <span className="sr-only">Filtrar por estado productivo</span>
              <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
                <option value="">Todos los estados</option>
                {statuses.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <button className="button button--primary" type="submit">Aplicar</button>
          </div>
          <div className="toolbar-group">
            <span className="toolbar-chip">{orders.length} en esta página</span>
          </div>
        </form>

        {loading && <SkeletonTable rows={8} />}
        {!loading && error && <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />}
        {!loading && !error && orders.length === 0 && (
          <EmptyState title="No hay órdenes disponibles con estos filtros" message="Prueba con otro término o estado de producción." />
        )}
        {!loading && !error && orders.length > 0 && (
          <div className="data-table-scroll">
            <table className="data-table production-queue-table">
              <thead>
                <tr>
                  <th scope="col">OT / cliente</th>
                  <th scope="col">Descripción</th>
                  <th scope="col">Preparación</th>
                  <th scope="col">Ruta de fabricación</th>
                  <th scope="col">Avance físico</th>
                  <th className="is-num" scope="col">Kg av. / total</th>
                  <th scope="col">Término</th>
                  <th className="is-center" scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => <ProductionQueueRow order={order} key={order.id} />)}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !error && meta && meta.total_pages > 1 && (
          <nav className="workspace-pagination" aria-label="Paginación de la cola de producción">
            <span>Página <strong>{meta.page}</strong> de <strong>{meta.total_pages}</strong> · {meta.total} órdenes</span>
            <div>
              <button type="button" className="button button--secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Anterior</button>
              <button type="button" className="button button--secondary" disabled={page >= meta.total_pages} onClick={() => setPage((value) => value + 1)}>Siguiente</button>
            </div>
          </nav>
        )}
      </section>
    </section>
  )
}
