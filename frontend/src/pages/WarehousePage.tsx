import { useEffect, useMemo, useState } from 'react'
import { ApiClientError } from '../shared/api/client'
import {
  getWarehouseOrders,
  getWarehouseSupplies,
  updateSupplyState,
  type SupplyItem,
  type WarehouseKPIs,
  type WarehouseOrder,
} from '../api/warehouse'
import { Icon } from '../shared/ui/Icon'
import { EmptyState, ErrorState, SkeletonTable } from '../shared/ui/PageState'
import { StatusBadge } from '../shared/ui/StatusBadge'
import { useCan } from '../shared/session'
import '../styles/warehouse.css'

// controllers/mes_controller.SUPPLY_STATES — the backend rejects anything else.
const SUPPLY_STATES = [
  'Pendiente', 'No requerido', 'No comprado', 'En compra', 'Comprado', 'En almacén', 'Despachado',
] as const

const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 })

// utils/warehouse_progress.warehouse_work_order_state — derived, never invented.
const ORDER_STATES = ['Pendiente', 'En proceso', 'Con observaciones', 'Completado', 'Sin pernería'] as const

export function WarehousePage() {
  const [orders, setOrders] = useState<WarehouseOrder[]>([])
  const [selectedOtId, setSelectedOtId] = useState<number | null>(null)
  const [supplies, setSupplies] = useState<SupplyItem[]>([])
  const [kpis, setKpis] = useState<WarehouseKPIs | null>(null)
  const [activeTab, setActiveTab] = useState<string>('Todos')
  const [searchTerm, setSearchTerm] = useState('')
  const [orderSearch, setOrderSearch] = useState('')
  const [orderState, setOrderState] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  // The backend requires warehouse.movements.create for this mutation; do not
  // offer a control the API will reject.
  const canEditSupplies = useCan('warehouse.movements.create')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getWarehouseOrders(controller.signal)
      .then((response) => setOrders(response.data))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof ApiClientError ? reason.message : 'No se pudieron cargar las órdenes de almacén.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reloadKey])

  useEffect(() => {
    if (!selectedOtId) {
      setSupplies([])
      setKpis(null)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getWarehouseSupplies(selectedOtId, controller.signal)
      .then((response) => {
        setSupplies(response.data.supplies)
        setKpis(response.data.kpis)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof ApiClientError ? reason.message : 'No se pudieron cargar los suministros de la orden.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [selectedOtId, reloadKey])

  function handleStateChange(supply: SupplyItem, newState: string) {
    setError(null)
    updateSupplyState(supply.id, newState, supply.pl_version)
      .then(() => setReloadKey((key) => key + 1))
      .catch((reason: unknown) => {
        setError(reason instanceof ApiClientError ? reason.message : 'No se pudo actualizar el estado del suministro.')
      })
  }

  const filteredSupplies = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase()
    return supplies.filter((supply) => {
      if (activeTab !== 'Todos' && supply.state !== activeTab) return false
      if (!needle) return true
      return (supply.code || '').toLowerCase().includes(needle)
        || (supply.description || '').toLowerCase().includes(needle)
    })
  }, [supplies, activeTab, searchTerm])

  const selectedOrder = orders.find((order) => order.ot_id === selectedOtId) || null
  const countByState = (state: string) => supplies.filter((supply) => supply.state === state).length

  // Catalog-level totals are plain sums of the per-OT counters the API returns.
  const catalog = useMemo(() => orders.reduce((acc, order) => ({
    requirements: acc.requirements + (order.requirements || 0),
    pending: acc.pending + (order.pending || 0),
    in_progress: acc.in_progress + (order.in_progress || 0),
    available: acc.available + (order.available || 0),
    not_purchased: acc.not_purchased + (order.not_purchased || 0),
  }), { requirements: 0, pending: 0, in_progress: 0, available: 0, not_purchased: 0 }), [orders])

  const visibleOrders = useMemo(() => {
    const needle = orderSearch.trim().toLowerCase()
    return orders.filter((order) => {
      if (orderState && order.warehouse_state !== orderState) return false
      if (!needle) return true
      return order.ot.toLowerCase().includes(needle)
        || (order.cliente || '').toLowerCase().includes(needle)
        || (order.description || '').toLowerCase().includes(needle)
    })
  }, [orders, orderSearch, orderState])

  return (
    <div className="page warehouse-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Almacén</h1>
          <p className="page-subtitle">Requerimientos de abastecimiento por orden de trabajo</p>
        </div>
        <span className="page-header__note">
          {selectedOrder ? `OT ${selectedOrder.ot}` : `${orders.length} OTs con requerimientos`}
        </span>
      </header>

      {!selectedOrder && orders.length > 0 && (
        <section className="summary-strip" aria-label="Resumen de abastecimiento del catálogo">
          <div className="summary-cell summary-cell--dark">
            <span>OTs con requerimientos</span>
            <strong>{orders.length}</strong>
            <small>{catalog.requirements} ítems de pernería</small>
          </div>
          <div className="summary-cell is-warning">
            <span><i aria-hidden="true" />Pendientes</span>
            <strong>{catalog.pending}</strong>
            <small>Sin gestión confirmada</small>
          </div>
          <div className="summary-cell is-active">
            <span><i aria-hidden="true" />En gestión</span>
            <strong>{catalog.in_progress}</strong>
            <small>En compra o comprado</small>
          </div>
          <div className="summary-cell is-positive">
            <span><i aria-hidden="true" />Disponibles</span>
            <strong>{catalog.available}</strong>
            <small>En almacén o despachado</small>
          </div>
          <div className={`summary-cell ${catalog.not_purchased > 0 ? 'summary-cell--attention is-danger' : ''}`}>
            <span>{catalog.not_purchased > 0 && <i aria-hidden="true" />}No comprados</span>
            <strong>{catalog.not_purchased}</strong>
            <small>Excepción a resolver</small>
          </div>
        </section>
      )}

      {selectedOrder && kpis && (
        <section className="summary-strip" aria-label="Resumen de abastecimiento de la orden">
          <div className="summary-cell summary-cell--dark">
            <span>Avance abastecimiento</span>
            <strong>{kpis.progress.toFixed(1)}%</strong>
            <small>{kpis.requirements} requerimientos</small>
          </div>
          <div className="summary-cell is-warning">
            <span><i aria-hidden="true" />Pendiente</span>
            <strong>{kpis.pending}</strong>
            <small>Sin gestión confirmada</small>
          </div>
          <div className="summary-cell is-active">
            <span><i aria-hidden="true" />En compra</span>
            <strong>{kpis.in_purchase}</strong>
            <small>Gestión iniciada</small>
          </div>
          <div className="summary-cell is-active">
            <span><i aria-hidden="true" />Comprado</span>
            <strong>{kpis.purchased}</strong>
            <small>Aún no disponible</small>
          </div>
          <div className="summary-cell is-positive">
            <span><i aria-hidden="true" />Disponible</span>
            <strong>{kpis.available}</strong>
            <small>{kpis.dispatched} despachados</small>
          </div>
          <div className={`summary-cell ${kpis.not_purchased > 0 ? 'summary-cell--attention is-danger' : ''}`}>
            <span>{kpis.not_purchased > 0 && <i aria-hidden="true" />}No comprado</span>
            <strong>{kpis.not_purchased}</strong>
            <small>Excepción a resolver</small>
          </div>
        </section>
      )}

      <section className="workspace-panel" aria-label={selectedOrder ? 'Suministros de la orden' : 'Órdenes con requerimientos'}>
        <div className="workspace-toolbar">
          <div className="toolbar-group">
            <label className="toolbar-select">
              <span className="sr-only">Seleccionar orden de trabajo</span>
              <select
                value={selectedOtId || ''}
                onChange={(event) => {
                  setSelectedOtId(event.target.value ? Number(event.target.value) : null)
                  setActiveTab('Todos')
                  setSearchTerm('')
                }}
              >
                <option value="">Todas las OTs</option>
                {orders.map((order) => (
                  <option key={order.ot_id} value={order.ot_id}>{order.ot} — {order.cliente || 'Sin cliente'}</option>
                ))}
              </select>
            </label>
            {selectedOrder && (
              <button type="button" className="toolbar-tab" onClick={() => setSelectedOtId(null)}>
                <Icon name="back" /> Volver al listado
              </button>
            )}
            {!selectedOrder && (
              <>
                <label className="toolbar-search">
                  <Icon name="search" />
                  <input
                    type="search"
                    value={orderSearch}
                    onChange={(event) => setOrderSearch(event.target.value)}
                    placeholder="Buscar por OT, cliente o descripción"
                    aria-label="Buscar órdenes de almacén"
                  />
                </label>
                <label className="toolbar-select">
                  <span className="sr-only">Filtrar por estado de almacén</span>
                  <select value={orderState} onChange={(event) => setOrderState(event.target.value)}>
                    <option value="">Todos los estados de almacén</option>
                    {ORDER_STATES.map((state) => <option key={state} value={state}>{state}</option>)}
                  </select>
                </label>
                <span className="toolbar-chip">
                  {orderSearch.trim() || orderState ? `${visibleOrders.length} de ${orders.length} OTs` : `${orders.length} OTs`}
                </span>
              </>
            )}
          </div>

          {selectedOrder && (
            <div className="toolbar-group">
              <label className="toolbar-search">
                <Icon name="search" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Buscar por código o descripción"
                  aria-label="Buscar suministros"
                />
              </label>
              <span className="toolbar-chip">{filteredSupplies.length} de {supplies.length} ítems</span>
            </div>
          )}
        </div>

        {selectedOrder && (
          <div className="workspace-toolbar warehouse-state-tabs" role="tablist" aria-label="Filtro por estado de suministro">
            <div className="toolbar-tabs">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'Todos'}
                className={`toolbar-tab ${activeTab === 'Todos' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('Todos')}
              >
                Todos <b>{supplies.length}</b>
              </button>
              {SUPPLY_STATES.map((state) => (
                <button
                  key={state}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === state}
                  className={`toolbar-tab ${activeTab === state ? 'is-active' : ''}`}
                  onClick={() => setActiveTab(state)}
                >
                  {state} <b>{countByState(state)}</b>
                </button>
              ))}
            </div>
          </div>
        )}

        {loading && <SkeletonTable rows={8} />}

        {!loading && error && <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />}

        {!loading && !error && !selectedOrder && orders.length === 0 && (
          <EmptyState title="Sin requerimientos de almacén" message="Ninguna orden tiene líneas de abastecimiento registradas." />
        )}

        {!loading && !error && !selectedOrder && orders.length > 0 && visibleOrders.length === 0 && (
          <EmptyState
            title="Sin OTs para este filtro"
            message="Cambia el estado de almacén o el término de búsqueda."
          />
        )}

        {!loading && !error && !selectedOrder && visibleOrders.length > 0 && (
          <div className="data-table-scroll">
            <table className="data-table warehouse-orders-table">
              <thead>
                <tr>
                  <th scope="col">OT</th>
                  <th scope="col">Cliente</th>
                  <th className="is-num" scope="col">Ítems</th>
                  <th scope="col">Avance abastecimiento</th>
                  <th className="is-num" scope="col">Avance producción</th>
                  <th className="is-center" scope="col">Estado almacén</th>
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map((order) => {
                  const progress = Math.max(0, Math.min(order.progress ?? 0, 100))
                  return (
                    <tr key={order.ot_id}>
                      <th scope="row">
                        <button type="button" className="data-table__ref warehouse-ref" onClick={() => setSelectedOtId(order.ot_id)}>
                          {order.ot}
                        </button>
                      </th>
                      <td className="is-truncate">
                        {order.cliente || '—'}
                        {order.description && order.description !== '-' && (
                          <small className="data-table__sub">{order.description}</small>
                        )}
                      </td>
                      <td className="is-num">{order.requirements}</td>
                      <td>
                        <div className="table-progress">
                          <strong className={progress >= 99.95 ? 'is-complete' : progress > 0 ? 'is-progress' : 'is-zero'}>
                            {progress.toFixed(1)}%
                          </strong>
                          <i aria-hidden="true"><b style={{ width: `${progress}%` }} /></i>
                        </div>
                      </td>
                      <td className="is-num is-muted">{(order.production_progress ?? 0).toFixed(1)}%</td>
                      <td className="is-center"><StatusBadge status={order.warehouse_state} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !error && selectedOrder && filteredSupplies.length === 0 && (
          <EmptyState
            title="Sin suministros para este filtro"
            message="Cambia el estado o el término de búsqueda para ver otros requerimientos de la orden."
          />
        )}

        {!loading && !error && selectedOrder && filteredSupplies.length > 0 && (
          <div className="data-table-scroll">
            <table className="data-table warehouse-supplies-table">
              <thead>
                <tr>
                  <th scope="col">Código</th>
                  <th scope="col">Descripción</th>
                  <th className="is-num" scope="col">Cantidad</th>
                  <th scope="col">Unidad</th>
                  <th className="is-num" scope="col">Peso kg</th>
                  <th scope="col">Packing List / site</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {filteredSupplies.map((supply) => (
                  <tr key={supply.id}>
                    <th scope="row" className="warehouse-code">{supply.code || '—'}</th>
                    <td className="is-truncate is-muted" title={supply.description || undefined}>{supply.description || '—'}</td>
                    <td className="is-num">{number.format(supply.quantity ?? 0)}</td>
                    <td className="is-muted">{supply.unit || '—'}</td>
                    <td className="is-num">{number.format(supply.weight_kg ?? 0)}</td>
                    <td className="is-truncate is-muted">
                      {supply.pl || '—'}
                      <small className="data-table__sub">{supply.site || 'Sin site'}</small>
                    </td>
                    <td>
                      {canEditSupplies ? (
                        <label className="toolbar-select warehouse-state-select">
                          <span className="sr-only">Estado del suministro {supply.code}</span>
                          <select value={supply.state} onChange={(event) => handleStateChange(supply, event.target.value)}>
                            {SUPPLY_STATES.map((state) => <option key={state} value={state}>{state}</option>)}
                          </select>
                        </label>
                      ) : (
                        <StatusBadge status={supply.state} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
