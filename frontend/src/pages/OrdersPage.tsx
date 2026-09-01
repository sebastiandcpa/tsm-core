import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { getOrders } from '../api/orders'
import { ApiClientError, legacyUrl } from '../api/client'
import { Icon } from '../components/Icon'
import { EmptyState, ErrorState, LoadingState } from '../components/PageState'
import { ProgressBar } from '../components/ProgressBar'
import { StatusBadge } from '../components/StatusBadge'
import type { OrderListItem, PageMeta } from '../types/api'

const dateFormatter = new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
function displayDate(value: string | null) {
  return value ? dateFormatter.format(new Date(`${value}T00:00:00Z`)) : 'Sin fecha'
}

export function OrdersPage() {
  const [orders, setOrders] = useState<OrderListItem[]>([])
  const [meta, setMeta] = useState<PageMeta | null>(null)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError(null)
    getOrders({ page, pageSize: 25, search, status }, controller.signal)
      .then((response) => { setOrders(response.data); setMeta(response.meta) })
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
    <section className="page-stack orders-page" aria-labelledby="orders-title">
      <header className="page-heading">
        <div>
          <h1 id="orders-title">Órdenes de trabajo</h1>
          <p>Valor total estimado y listado general de OTs. <strong>{meta?.total ?? '—'} órdenes registradas.</strong></p>
        </div>
        <a className="button button--primary" href={legacyUrl('/catalogo-ot')}>
          Gestionar órdenes <Icon name="external" />
        </a>
      </header>

      <section className="surface orders-surface" aria-label="Listado de órdenes">
        <form className="orders-toolbar" onSubmit={submitSearch} role="search">
          <div className="orders-toolbar-tabs">
            <button type="button" className={`toolbar-tab ${!status ? 'is-active' : ''}`} onClick={() => { setStatus(''); setPage(1) }}>Todas las órdenes</button>
            <button type="button" className={`toolbar-tab ${status === 'En Proceso' ? 'is-active' : ''}`} onClick={() => { setStatus('En Proceso'); setPage(1) }}>En Proceso</button>
            <button type="button" className={`toolbar-tab ${status === 'No Empezado' ? 'is-active' : ''}`} onClick={() => { setStatus('No Empezado'); setPage(1) }}>No Empezado</button>
            <button type="button" className={`toolbar-tab ${status === 'Terminado' ? 'is-active' : ''}`} onClick={() => { setStatus('Terminado'); setPage(1) }}>Terminado</button>
          </div>
          
          <div className="orders-toolbar-actions">
            <label className="search-control">
              <span className="sr-only">Buscar órdenes</span><Icon name="search" />
              <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Buscar por OT..." maxLength={100} />
            </label>
            <button className="button button--secondary" type="submit">Buscar</button>
          </div>
        </form>

        {loading && <LoadingState label="Cargando órdenes" />}
        {!loading && error && <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />}
        {!loading && !error && orders.length === 0 && <EmptyState title="No hay órdenes para mostrar" message="Ajusta los filtros o crea la OT desde la versión actual." />}
        {!loading && !error && orders.length > 0 && (
          <div className="orders-table-wrap">
            <table className="orders-table">
              <thead><tr><th>Referencia</th><th>Cliente</th><th>Descripción</th><th>Fechas</th><th>Avance</th><th>Estado</th><th className="cell-action"></th></tr></thead>
              <tbody>{orders.map((order) => (
                <tr key={order.id}>
                  <td data-label="Referencia"><Link className="order-number" to={`/orders/${order.id}`}>{order.number}</Link></td>
                  <td data-label="Cliente"><strong>{order.client || '—'}</strong></td>
                  <td data-label="Descripción"><span className="cell-subtitle">{order.description || '—'}</span></td>
                  <td data-label="Fechas"><span className="date-pair"><span><small>Inicio</small>{displayDate(order.dates.start)}</span><span><small>Término</small>{displayDate(order.dates.end)}</span></span></td>
                  <td data-label="Avance"><div className="progress-pair"><ProgressBar value={order.progress.production} label="Producción" /></div></td>
                  <td data-label="Estado"><StatusBadge status={order.status} /></td>
                  <td className="cell-action"><Link to={`/orders/${order.id}`} className="row-action-link"><Icon name="chevron" /></Link></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}

        {!loading && !error && meta && meta.total_pages > 1 && (
          <nav className="pagination" aria-label="Paginación de órdenes">
            <span>Página {meta.page} de {meta.total_pages}</span>
            <div className="pagination-controls">
              <button disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Anterior</button>
              <button disabled={page >= meta.total_pages} onClick={() => setPage((value) => value + 1)}>Siguiente</button>
            </div>
          </nav>
        )}
      </section>
    </section>
  )
}
