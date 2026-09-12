import { getJson, putJson } from '../../shared/api/client'

// Field names mirror the API payloads exactly
// (controllers/mes_controller._warehouse_orders / _warehouse_supply_payload and
// utils/warehouse_progress.warehouse_progress_summary). Do not translate keys.

export interface WarehouseOrder {
  ot_id: number
  ot: string
  cliente: string | null
  description: string
  start: string | null
  end: string | null
  ot_state: string | null
  /** Warehouse flow aggregates (warehouse_progress_summary) */
  requirements: number
  pending: number
  in_purchase: number
  purchased: number
  not_purchased: number
  available: number
  dispatched: number
  in_progress: number
  eligible_quantity: number
  advanced_quantity: number
  /** Warehouse flow maturity, NOT inventory and NOT production progress */
  progress: number
  packing_lists: number
  /** Physical production progress of the OT (single progress service) */
  production_progress: number
  warehouse_state: string
}

export interface WarehouseListMeta {
  page: number
  page_size: number
  /** Filas que cumplen el filtro activo (no el catálogo entero). */
  total: number
  total_pages: number
  /** OT del catálogo completo, con filtro o sin él. */
  catalog_total: number
}

/**
 * Sumas del catálogo COMPLETO, no de la página.
 *
 * Antes las reducía el cliente sobre la lista entera; ahora que la lista viene
 * paginada, sumarlas en el cliente daría el total de la página y las tarjetas
 * cambiarían de cifra al pasar de página.
 */
export interface WarehouseCatalogSummary {
  requirements: number
  pending: number
  in_progress: number
  available: number
  not_purchased: number
}

export interface WarehouseOrdersResponse {
  data: WarehouseOrder[]
  meta: WarehouseListMeta
  summary: WarehouseCatalogSummary
  /** Cuántas OT hay en cada estado, en todo el catálogo: el contador de las pestañas. */
  facets: { states: Record<string, number> }
}

export interface WarehouseOrdersQuery {
  page?: number
  pageSize?: number
  search?: string
  state?: string
}

export interface SupplyItem {
  id: number
  ot_id: number
  ot: string
  cliente: string | null
  pl_id: number
  pl: string
  site: string
  code: string | null
  category: string
  subcategory: string
  description: string
  quantity: number
  unit: string
  weight_kg: number
  state: string
  /** Packing List version, used for optimistic locking on state changes */
  pl_version: number
}

export interface WarehouseKPIs {
  requirements: number
  pending: number
  in_purchase: number
  purchased: number
  not_purchased: number
  available: number
  dispatched: number
  in_progress: number
  eligible_quantity: number
  advanced_quantity: number
  progress: number
}

export interface WarehouseSuppliesResponse {
  data: {
    supplies: SupplyItem[]
    kpis: WarehouseKPIs
  }
}

export async function getWarehouseOrders(
  query: WarehouseOrdersQuery = {},
  signal?: AbortSignal,
) {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.pageSize) params.set('page_size', String(query.pageSize))
  if (query.search) params.set('search', query.search)
  if (query.state) params.set('state', query.state)
  const suffix = params.toString()
  return getJson<WarehouseOrdersResponse>(
    `/api/v1/warehouse/orders${suffix ? `?${suffix}` : ''}`,
    signal,
  )
}

export async function getWarehouseSupplies(otId: number, signal?: AbortSignal) {
  return getJson<WarehouseSuppliesResponse>(`/api/v1/warehouse/orders/${otId}/supplies`, signal)
}

// `expected_version` is the optimistic lock guard of the Packing List. It must
// carry the version the UI actually read (supply.pl_version); a hardcoded value
// makes every write fail with 409 as soon as the Packing List has been touched.
export async function updateSupplyState(
  supplyId: number,
  estado: string,
  expectedVersion?: number,
  signal?: AbortSignal,
) {
  const payload: { estado: string; expected_version?: number } = { estado }
  if (typeof expectedVersion === 'number') payload.expected_version = expectedVersion
  return putJson<{ success: boolean; estado: string; packing_list_version: number; kpis: WarehouseKPIs | null }>(
    `/api/mes/almacen/componentes/${supplyId}/estado`,
    payload,
    signal,
  )
}
