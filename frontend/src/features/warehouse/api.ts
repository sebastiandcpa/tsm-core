import { getJson, putJson } from '../../shared/api/client'


export interface WarehouseOrder {
  ot_id: number
  ot: string
  cliente: string | null
  description: string
  start: string | null
  end: string | null
  ot_state: string | null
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
  packing_lists: number
  production_progress: number
  warehouse_state: string
}

export interface WarehouseListMeta {
  page: number
  page_size: number
  total: number
  total_pages: number
  catalog_total: number
}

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
