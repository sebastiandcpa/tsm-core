import { useEffect, useState, type FormEvent } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { Link } from 'react-router-dom'
import {
  getWarehouseOrders,
  type WarehouseCatalogSummary,
  type WarehouseListMeta,
  type WarehouseOrder,
} from './api'
import { ApiClientError } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'
import { useTablistKeys, tabStop } from '../../shared/ui/useTablistKeys'
import { EmptyState, ErrorState, SkeletonTable } from '../../shared/ui/PageState'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { warehouseOrderPath } from '../orders/orderRef'

// utils/warehouse_progress.warehouse_work_order_state — derived, never invented.
const ORDER_STATES = ['Pendiente', 'En proceso', 'Con observaciones', 'Completado', 'Sin pernería'] as const

function progressTone(value: number) {
  if (value >= 99.95) return 'is-complete'
  if (value > 0) return 'is-progress'
  return 'is-zero'
}

/**
 * Almacén — the supply operation across every OT. Supply state is NOT
 * production state: they are separate calculations over separate concerns, so
 * both are shown side by side and never merged into one number.
 * Per-OT detail lives in the OT workspace's Abastecimiento tab.
 */
const PAGE_SIZE = 25

export function WarehousePage() {
  const [orders, setOrders] = useState<WarehouseOrder[]>([])
  const [meta, setMeta] = useState<WarehouseListMeta | null>(null)
  // Totales y contadores del catálogo COMPLETO: los calcula el servidor, no
  // esta página. Reducirlos aquí daría las cifras de la página visible.
  const [summary, setSummary] = useState<WarehouseCatalogSummary | null>(null)
  const [facets, setFacets] = useState<Record<string, number>>({})
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const tablistKeys = useTablistKeys()
  const [state, setState] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getWarehouseOrders(
      { page, pageSize: PAGE_SIZE, search, state }, controller.signal,
    )
      .then((response) => {
        setOrders(response.data)
        setMeta(response.meta)
        setSummary(response.summary)
        setFacets(response.facets.states)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof ApiClientError
          ? reason.message
          : 'No se pudieron cargar las órdenes de almacén.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [page, search, state, reloadKey])

  // Cambiar de filtro o de búsqueda vuelve a la primera página: la página 7 de
  // un filtro rara vez existe en el siguiente.
  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  function selectState(value: string) {
    setPage(1)
    setState(value)
  }

  // Los totales del catálogo los suma el servidor sobre todas las OT. Hasta
  // que llega la primera respuesta se muestran en cero, no se inventan.
  const totals = summary
    ?? { requirements: 0, pending: 0, in_progress: 0, available: 0, not_purchased: 0 }

  // La búsqueda y el filtro de estado los aplica el servidor, así que lo que
  // llega ya es lo que se muestra.
  const visible = orders
  const catalogTotal = meta?.catalog_total ?? 0
  const isFiltered = Boolean(search || state)

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Almacén</h1>
          <p className="page-subtitle">{moduleDescription('/warehouse')}</p>
        </div>
        <span className="page-header__note"><Icon name="warehouse" /> Avance de flujo</span>
      </header>

      <section className="summary-strip" aria-label="Resumen de abastecimiento">
        <div className="summary-cell summary-cell--dark">
          <span>Requerimientos</span>
          <strong>{totals.requirements}</strong>
          <small>líneas registradas</small>
        </div>
        <div className={`summary-cell ${totals.pending > 0 ? 'is-warning' : 'is-positive'}`}>
          <span><i aria-hidden="true" />Pendientes</span>
          <strong>{totals.pending}</strong>
          <small>{totals.pending > 0 ? 'sin gestionar todavía' : 'Todo gestionado'}</small>
        </div>
        <div className="summary-cell is-active">
          <span><i aria-hidden="true" />En proceso</span>
          <strong>{totals.in_progress}</strong>
          <small>en compra o tránsito</small>
        </div>
        <div className="summary-cell is-positive">
          <span><i aria-hidden="true" />En almacén</span>
          <strong>{totals.available}</strong>
          <small>disponibles para despacho</small>
        </div>
        <div className={`summary-cell ${totals.not_purchased > 0 ? 'is-warning' : ''}`}>
          <span>No comprados</span>
          <strong>{totals.not_purchased}</strong>
          <small>sin orden de compra</small>
        </div>
      </section>

      <section className="workspace-panel" aria-label="Abastecimiento por orden de trabajo">
        <div className="workspace-toolbar">
          <div className="toolbar-tabs" role="tablist" aria-label="Filtro por estado de almacén" onKeyDown={tablistKeys}>
            <button
              type="button"
              role="tab"
              tabIndex={tabStop(!state)}
              aria-selected={!state}
              className={`toolbar-tab ${!state ? 'is-active' : ''}`}
              onClick={() => selectState('')}
            >
              Todas <b>{catalogTotal}</b>
            </button>
            {ORDER_STATES.map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                tabIndex={tabStop(state === value)}
                aria-selected={state === value}
                className={`toolbar-tab ${state === value ? 'is-active' : ''}`}
                onClick={() => selectState(value)}
              >
                {value} <b>{facets[value] ?? 0}</b>
              </button>
            ))}
          </div>

          <form className="toolbar-group" onSubmit={applySearch} role="search">
            <label className="toolbar-search">
              <Icon name="search" />
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Buscar OT, cliente o descripción"
                maxLength={100}
                aria-label="Buscar órdenes en almacén"
              />
            </label>
          </form>
        </div>

        {loading && <div className="table-placeholder"><SkeletonTable rows={10} /></div>}

        {!loading && error && <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />}

        {!loading && !error && visible.length === 0 && !isFiltered && (
          <EmptyState
            title="Sin requerimientos de almacén"
            message="Ninguna orden tiene líneas de abastecimiento registradas."
          />
        )}

        {!loading && !error && visible.length === 0 && isFiltered && (
          <EmptyState
            title="Sin OTs para este filtro"
            message="Cambia el estado de almacén o el término de búsqueda."
          />
        )}

        {!loading && !error && visible.length > 0 && (
          <div className="data-table-scroll">
            <table className="data-table warehouse-orders-table">
              <thead>
                <tr>
                  <th className="col-ot" scope="col">OT</th>
                  <th scope="col">Cliente</th>
                  <th className="col-num" scope="col">Ítems</th>
                  <th className="col-progress" scope="col">Abastecimiento</th>
                  <th className="col-progress" scope="col">Producción</th>
                  <th className="col-status" scope="col">Estado almacén</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((order) => {
                  const supply = Math.max(0, Math.min(order.progress ?? 0, 100))
                  const production = Math.max(0, Math.min(order.production_progress ?? 0, 100))
                  return (
                    <tr key={order.ot_id}>
                      <th scope="row" className="col-ot">
                        <Link to={warehouseOrderPath(order.ot)} className="ref-link">
                          {order.ot}
                        </Link>
                      </th>
                      <td className="is-truncate">
                        {order.cliente || '—'}
                        {order.description && order.description !== '-' && (
                          <small className="data-table__sub">{order.description}</small>
                        )}
                      </td>
                      <td className="col-num">{order.requirements}</td>
                      <td className="col-progress">
                        <div className="table-progress">
                          <strong className={progressTone(supply)}>{supply.toFixed(1)}%</strong>
                          <i aria-hidden="true"><b className={progressTone(supply)} style={{ width: `${supply}%` }} /></i>
                        </div>
                      </td>
                      <td className="col-progress">
                        <div className="table-progress">
                          <strong className={progressTone(production)}>{production.toFixed(1)}%</strong>
                          <i aria-hidden="true"><b className={progressTone(production)} style={{ width: `${production}%` }} /></i>
                        </div>
                      </td>
                      <td className="col-status"><StatusBadge status={order.warehouse_state} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !error && meta && meta.total_pages > 1 && (
          <nav className="workspace-pagination" aria-label="Paginación de almacén">
            <span>Página <strong>{meta.page}</strong> de <strong>{meta.total_pages}</strong> · {meta.total} OT</span>
            <div>
              <button
                type="button"
                className="button button--secondary"
                disabled={page <= 1}
                onClick={() => setPage((value) => value - 1)}
              ><Icon name="chevron" style={{ transform: 'rotate(180deg)' }} />Anterior</button>
              <button
                type="button"
                className="button button--secondary"
                disabled={page >= meta.total_pages}
                onClick={() => setPage((value) => value + 1)}
              >Siguiente<Icon name="chevron" /></button>
            </div>
          </nav>
        )}
      </section>
    </div>
  )
}
