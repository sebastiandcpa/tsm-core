import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getWarehouseOrders, type WarehouseOrder } from './api'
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
export function WarehousePage() {
  const [orders, setOrders] = useState<WarehouseOrder[]>([])
  const [search, setSearch] = useState('')
  const tablistKeys = useTablistKeys()
  const [state, setState] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getWarehouseOrders(controller.signal)
      .then((response) => setOrders(response.data))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof ApiClientError
          ? reason.message
          : 'No se pudieron cargar las órdenes de almacén.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reloadKey])

  // Catalog totals are plain sums of the per-OT counters the API returns.
  const totals = useMemo(() => orders.reduce((acc, order) => ({
    requirements: acc.requirements + (order.requirements || 0),
    pending: acc.pending + (order.pending || 0),
    in_progress: acc.in_progress + (order.in_progress || 0),
    available: acc.available + (order.available || 0),
    not_purchased: acc.not_purchased + (order.not_purchased || 0),
  }), { requirements: 0, pending: 0, in_progress: 0, available: 0, not_purchased: 0 }), [orders])

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return orders.filter((order) => {
      if (state && order.warehouse_state !== state) return false
      if (!needle) return true
      return order.ot.toLowerCase().includes(needle)
        || (order.cliente || '').toLowerCase().includes(needle)
        || (order.description || '').toLowerCase().includes(needle)
    })
  }, [orders, search, state])

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Almacén</h1>
          <p className="page-subtitle">Requerimientos, entregas internas y saldos pendientes por OT</p>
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
              onClick={() => setState('')}
            >
              Todas <b>{orders.length}</b>
            </button>
            {ORDER_STATES.map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                tabIndex={tabStop(state === value)}
                aria-selected={state === value}
                className={`toolbar-tab ${state === value ? 'is-active' : ''}`}
                onClick={() => setState(value)}
              >
                {value} <b>{orders.filter((order) => order.warehouse_state === value).length}</b>
              </button>
            ))}
          </div>

          <label className="toolbar-search">
            <Icon name="search" />
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar OT, cliente o descripción"
              maxLength={100}
              aria-label="Buscar órdenes en almacén"
            />
          </label>
        </div>

        {loading && <div className="table-placeholder"><SkeletonTable rows={10} /></div>}

        {!loading && error && <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />}

        {!loading && !error && orders.length === 0 && (
          <EmptyState
            title="Sin requerimientos de almacén"
            message="Ninguna orden tiene líneas de abastecimiento registradas."
          />
        )}

        {!loading && !error && orders.length > 0 && visible.length === 0 && (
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
      </section>
    </div>
  )
}
