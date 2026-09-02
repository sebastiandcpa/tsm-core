import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { getOrders } from '../api/orders'
import { ApiClientError } from '../api/client'
import { Icon } from '../components/Icon'
import { EmptyState, ErrorState, SkeletonTable } from '../components/PageState'
import { StatusBadge } from '../components/StatusBadge'
import type { OrderListItem, PageMeta } from '../types/api'

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

function displayDate(value: string | null) {
  return value ? dateFormatter.format(new Date(`${value}T00:00:00Z`)) : '—'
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
    setLoading(true)
    setError(null)
    getOrders({ page, pageSize: 25, search, status }, controller.signal)
      .then((response) => {
        setOrders(response.data)
        setMeta(response.meta)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof ApiClientError ? reason.message : 'Ocurrió un error inesperado al cargar las órdenes.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [page, search, status, reloadKey])

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  function handleTabChange(newStatus: string) {
    setStatus(newStatus)
    setPage(1)
  }

  function clearSearch() {
    setSearchInput('')
    setSearch('')
    setPage(1)
  }

  return (
    <div className="orders-page-container">
      {/* Header */}
      <header className="tsm-page-header">
        <div className="tsm-page-heading">
          <h1 id="orders-title">Órdenes de trabajo</h1>
          <p>
            Catálogo centralizado de OTs.{' '}
            <strong>{meta?.total ?? '—'} órdenes registradas.</strong>
          </p>
        </div>
      </header>

      {/* Operational Summary Strip */}
      <section className="orders-summary-strip" aria-label="Resumen operativo">
        <div className="summary-tile">
          <span className="summary-tile-label">Total Órdenes</span>
          <strong className="summary-tile-value">{meta?.total ?? '—'}</strong>
          <small className="summary-tile-sub">En catálogo</small>
        </div>
        <div className="summary-tile">
          <span className="summary-tile-label">Filtro Estado</span>
          <strong className="summary-tile-value">{status || 'Todas'}</strong>
          <small className="summary-tile-sub">Vista activa</small>
        </div>
        <div className="summary-tile">
          <span className="summary-tile-label">Página Actual</span>
          <strong className="summary-tile-value">
            {meta ? `${meta.page} / ${meta.total_pages}` : '—'}
          </strong>
          <small className="summary-tile-sub">25 OTs por página</small>
        </div>
        <div className="summary-tile">
          <span className="summary-tile-label">Búsqueda</span>
          <strong className="summary-tile-value">
            {search ? `"${search}"` : 'Sin filtro de texto'}
          </strong>
          <small className="summary-tile-sub">
            {search ? 'Filtrado activo' : 'Todas las OTs'}
          </small>
        </div>
      </section>

      {/* Main Data Region */}
      <section className="orders-data-region" aria-label="Listado de órdenes de trabajo">
        {/* Toolbar */}
        <div className="catalog-toolbar">
          <div className="catalog-tabs" role="tablist" aria-label="Filtro por estado">
            <button
              type="button"
              role="tab"
              aria-selected={!status}
              className={`catalog-tab ${!status ? 'is-active' : ''}`}
              onClick={() => handleTabChange('')}
            >
              Todas las órdenes
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={status === 'En Proceso'}
              className={`catalog-tab ${status === 'En Proceso' ? 'is-active' : ''}`}
              onClick={() => handleTabChange('En Proceso')}
            >
              En Proceso
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={status === 'No Empezado'}
              className={`catalog-tab ${status === 'No Empezado' ? 'is-active' : ''}`}
              onClick={() => handleTabChange('No Empezado')}
            >
              No Empezado
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={status === 'Terminado'}
              className={`catalog-tab ${status === 'Terminado' ? 'is-active' : ''}`}
              onClick={() => handleTabChange('Terminado')}
            >
              Terminado
            </button>
          </div>

          <form className="catalog-search-form" onSubmit={submitSearch} role="search">
            <div className="catalog-search-box">
              <Icon name="search" className="catalog-search-icon" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar por OT, cliente o descripción..."
                maxLength={100}
                aria-label="Buscar órdenes de trabajo"
              />
              {searchInput && (
                <button
                  type="button"
                  className="catalog-search-clear"
                  onClick={clearSearch}
                  aria-label="Limpiar búsqueda"
                  title="Limpiar búsqueda"
                >
                  <Icon name="close" />
                </button>
              )}
            </div>
            <button className="tsm-button tsm-button-secondary catalog-search-submit" type="submit">
              Buscar
            </button>
          </form>
        </div>

        {/* Content Table / Loading / Error / Empty */}
        {loading && (
          <div className="skeleton-table-wrap">
            <SkeletonTable rows={8} />
          </div>
        )}

        {!loading && error && (
          <ErrorState
            message={error}
            retry={() => setReloadKey((key) => key + 1)}
          />
        )}

        {!loading && !error && orders.length === 0 && (
          <EmptyState
            title="No hay órdenes para mostrar"
            message={
              search || status
                ? 'No se encontraron órdenes con los filtros actuales. Prueba modificando los términos de búsqueda.'
                : 'No se encontraron órdenes registradas en el catálogo.'
            }
          />
        )}

        {!loading && !error && orders.length > 0 && (
          <div className="catalog-table-scroll">
            <table className="tsm-data-table">
              <thead>
                <tr>
                  <th style={{ width: '13%' }}>Referencia</th>
                  <th style={{ width: '18%' }}>Cliente</th>
                  <th style={{ width: '27%' }}>Descripción</th>
                  <th style={{ width: '17%' }}>Fechas</th>
                  <th style={{ width: '13%' }}>Avance</th>
                  <th style={{ width: '8%' }}>Estado</th>
                  <th style={{ width: '4%' }} aria-label="Acciones"></th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const prodProgress = Math.max(0, Math.min(order.progress?.production ?? 0, 100))
                  return (
                    <tr key={order.id} className="ot-row-desktop">
                      {/* Referencia */}
                      <td>
                        <Link
                          className="order-number-link"
                          to={`/orders/${order.id}`}
                          title={`Ver detalle de OT ${order.number}`}
                        >
                          <span className="order-number-text">{order.number}</span>
                        </Link>
                      </td>

                      {/* Cliente */}
                      <td>
                        <strong className="order-client-text">
                          {order.client || '—'}
                        </strong>
                      </td>

                      {/* Descripción */}
                      <td>
                        <span className="order-description-text" title={order.description || undefined}>
                          {order.description || '—'}
                        </span>
                      </td>

                      {/* Fechas */}
                      <td>
                        <div className="order-dates-block">
                          <div className="order-date-line">
                            <span className="order-date-label">Inicio</span>
                            <span className="order-date-value">{displayDate(order.dates.start)}</span>
                          </div>
                          <div className="order-date-line">
                            <span className="order-date-label">Término</span>
                            <span className="order-date-value">{displayDate(order.dates.end)}</span>
                          </div>
                        </div>
                      </td>

                      {/* Avance */}
                      <td>
                        <div className="order-progress-cell">
                          <div className="order-progress-header">
                            <span>Producción</span>
                            <strong>{prodProgress.toFixed(0)}%</strong>
                          </div>
                          <div className="order-progress-track" aria-hidden="true">
                            <span
                              className="order-progress-fill"
                              style={{ width: `${prodProgress}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Estado */}
                      <td>
                        <StatusBadge status={order.status} />
                      </td>

                      {/* Acciones */}
                      <td className="is-functions">
                        <Link
                          to={`/orders/${order.id}`}
                          className="work-order-action-button is-primary"
                          aria-label={`Ver orden ${order.number}`}
                          title="Ver detalle"
                        >
                          <Icon name="chevron" />
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!loading && !error && meta && meta.total_pages > 1 && (
          <nav className="catalog-pagination" aria-label="Paginación de órdenes">
            <span className="catalog-pagination-info">
              Página <strong>{meta.page}</strong> de <strong>{meta.total_pages}</strong>{' '}
              <span className="catalog-pagination-total">({meta.total} órdenes)</span>
            </span>
            <div className="catalog-pagination-controls">
              <button
                type="button"
                className="tsm-button tsm-button-secondary"
                disabled={page <= 1}
                onClick={() => setPage((value) => value - 1)}
              >
                Anterior
              </button>
              <button
                type="button"
                className="tsm-button tsm-button-secondary"
                disabled={page >= meta.total_pages}
                onClick={() => setPage((value) => value + 1)}
              >
                Siguiente
              </button>
            </div>
          </nav>
        )}
      </section>
    </div>
  )
}
