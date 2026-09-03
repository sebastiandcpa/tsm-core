import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { getOrders } from '../api/orders'
import { ApiClientError } from '../shared/api/client'
import { Icon } from '../shared/ui/Icon'
import { EmptyState, ErrorState, SkeletonTable } from '../shared/ui/PageState'
import { StatusBadge } from '../shared/ui/StatusBadge'
import type { OrderListItem } from '../features/orders/types'
import type { PageMeta } from '../shared/types'

const PAGE_SIZE = 25

// Canonical OT states (controllers/gestion_ot_controller.ALLOWED_OT_STATES).
const STATES = ['En Proceso', 'No Empezado', 'Terminado'] as const
type State = (typeof STATES)[number]

const STATE_TONE: Record<State, string> = {
  'En Proceso': 'is-active',
  'No Empezado': 'is-neutral',
  Terminado: 'is-positive',
}

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
})

function displayDate(value: string | null) {
  return value ? dateFormatter.format(new Date(`${value}T00:00:00Z`)) : 'Sin fecha'
}

function progressState(value: number) {
  if (value >= 99.95) return 'is-complete'
  if (value > 0) return 'is-progress'
  return 'is-zero'
}

interface ScopeCounts {
  total: number
  byState: Record<State, number>
}

export function OrdersPage() {
  const [orders, setOrders] = useState<OrderListItem[]>([])
  const [meta, setMeta] = useState<PageMeta | null>(null)
  const [counts, setCounts] = useState<ScopeCounts | null>(null)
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
    getOrders({ page, pageSize: PAGE_SIZE, search, status }, controller.signal)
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

  // Real per-state counts for the active search scope. The catalog endpoint
  // exposes no facets, so each count is the `meta.total` of the same endpoint
  // filtered by state (page_size 1 — the rows are discarded).
  useEffect(() => {
    const controller = new AbortController()
    setCounts(null)
    Promise.all([
      getOrders({ page: 1, pageSize: 1, search }, controller.signal),
      ...STATES.map((state) => getOrders({ page: 1, pageSize: 1, search, status: state }, controller.signal)),
    ])
      .then(([all, ...byState]) => {
        setCounts({
          total: all.meta.total,
          byState: STATES.reduce((acc, state, index) => {
            acc[state] = byState[index].meta.total
            return acc
          }, {} as Record<State, number>),
        })
      })
      .catch(() => { /* counts are supplementary: the table stays authoritative */ })
    return () => controller.abort()
  }, [search, reloadKey])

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

  const share = (value: number) => (counts && counts.total > 0
    ? `${Math.round((value / counts.total) * 100)}% del alcance`
    : 'Sin referencia')

  return (
    <div className="page orders-page">
      <header className="page-header">
        <div>
          <h1 className="page-title" id="orders-title">Órdenes de trabajo</h1>
          <p className="page-subtitle">Catálogo centralizado de OTs</p>
        </div>
        <span className="page-header__note">
          {search ? `Búsqueda: "${search}"` : 'Catálogo completo'}
        </span>
      </header>

      <section className="summary-strip" aria-label="Resumen operativo del catálogo">
        <div className="summary-cell summary-cell--dark">
          <span>Total órdenes</span>
          <strong>{counts ? counts.total : '—'}</strong>
          <small>{search ? 'En la búsqueda actual' : 'En catálogo'}</small>
        </div>
        {STATES.map((state) => (
          <div key={state} className={`summary-cell ${STATE_TONE[state]}`}>
            <span><i aria-hidden="true" />{state}</span>
            <strong>{counts ? counts.byState[state] : '—'}</strong>
            <small>{counts ? share(counts.byState[state]) : 'Sin referencia'}</small>
          </div>
        ))}
        <div>
          <span>Vista activa</span>
          <strong>{status || 'Todas'}</strong>
          <small>{meta ? `Página ${meta.page} de ${meta.total_pages || 1} · ${PAGE_SIZE} por página` : '—'}</small>
        </div>
      </section>

      <section className="workspace-panel" aria-label="Listado de órdenes de trabajo">
        <div className="workspace-toolbar">
          <div className="toolbar-tabs" role="tablist" aria-label="Filtro por estado">
            <button
              type="button"
              role="tab"
              aria-selected={!status}
              className={`toolbar-tab ${!status ? 'is-active' : ''}`}
              onClick={() => handleTabChange('')}
            >
              Todas {counts && <b>{counts.total}</b>}
            </button>
            {STATES.map((state) => (
              <button
                key={state}
                type="button"
                role="tab"
                aria-selected={status === state}
                className={`toolbar-tab ${status === state ? 'is-active' : ''}`}
                onClick={() => handleTabChange(state)}
              >
                {state} {counts && <b>{counts.byState[state]}</b>}
              </button>
            ))}
          </div>

          <form className="toolbar-group orders-search-form" onSubmit={submitSearch} role="search">
            <label className="toolbar-search">
              <Icon name="search" />
              <input
                type="text"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Buscar por OT, cliente o descripción"
                maxLength={100}
                aria-label="Buscar órdenes de trabajo"
              />
              {searchInput && (
                <button
                  type="button"
                  className="orders-search__clear"
                  onClick={clearSearch}
                  aria-label="Limpiar búsqueda"
                  title="Limpiar búsqueda"
                >
                  <Icon name="close" />
                </button>
              )}
            </label>
            <button className="button button--primary orders-search__submit" type="submit">Buscar</button>
          </form>
        </div>

        {loading && (
          <div className="orders-table-placeholder">
            <SkeletonTable rows={10} />
          </div>
        )}

        {!loading && error && (
          <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />
        )}

        {!loading && !error && orders.length === 0 && (
          <EmptyState
            title="No hay órdenes para mostrar"
            message={search || status
              ? 'Ninguna orden coincide con los filtros actuales.'
              : 'No se encontraron órdenes registradas en el catálogo.'}
          />
        )}

        {!loading && !error && orders.length > 0 && (
          <div className="data-table-scroll">
            <table className="data-table orders-table">
              <thead>
                <tr>
                  <th className="orders-col-ot" scope="col">OT</th>
                  <th className="orders-col-client" scope="col">Cliente</th>
                  <th className="orders-col-desc" scope="col">Descripción</th>
                  <th className="orders-col-dates" scope="col">Inicio / Término</th>
                  <th className="orders-col-progress" scope="col">Avance producción</th>
                  <th className="orders-col-status" scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const progress = Math.max(0, Math.min(order.progress?.production ?? 0, 100))
                  return (
                    <tr key={order.id}>
                      <th scope="row" className="orders-col-ot">
                        <Link to={`/orders/${order.id}`} title={`Abrir OT ${order.number}`}>
                          {order.number}
                          <Icon name="chevron" />
                        </Link>
                      </th>
                      <td className="orders-col-client" title={order.client || undefined}>
                        {order.client || '—'}
                      </td>
                      <td className="orders-col-desc" title={order.description || undefined}>
                        {order.description || '—'}
                      </td>
                      <td className="orders-col-dates">
                        <span>{displayDate(order.dates.start)}</span>
                        <span>{displayDate(order.dates.end)}</span>
                      </td>
                      <td className="orders-col-progress">
                        <div className="table-progress">
                          <strong className={progressState(progress)}>{progress.toFixed(1)}%</strong>
                          <i aria-hidden="true"><b className={progressState(progress)} style={{ width: `${progress}%` }} /></i>
                        </div>
                      </td>
                      <td className="orders-col-status">
                        <StatusBadge status={order.status} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !error && meta && meta.total_pages > 1 && (
          <nav className="workspace-pagination" aria-label="Paginación de órdenes">
            <span>
              Página <strong>{meta.page}</strong> de <strong>{meta.total_pages}</strong> · {meta.total} órdenes
            </span>
            <div>
              <button
                type="button"
                className="button button--secondary"
                disabled={page <= 1}
                onClick={() => setPage((value) => value - 1)}
              >
                Anterior
              </button>
              <button
                type="button"
                className="button button--secondary"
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
