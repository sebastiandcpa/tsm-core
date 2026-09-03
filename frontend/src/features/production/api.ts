import { getJson } from '../../shared/api/client'
import type {
  ProductionOrderListItem,
  ProductionOrderWorkspace,
  ProductionQueueSummary,
  ProductionTrackingAttention,
  ProductionTrackingData,
} from './types'
import type { PageMeta } from '../../shared/types'

export interface ProductionOrderQuery {
  page: number
  pageSize: number
  search?: string
  status?: string
}

export async function getProductionOrder(
  orderId: number,
  packingListId?: number,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams()
  if (packingListId) params.set('packing_list_id', String(packingListId))
  const query = params.size ? `?${params.toString()}` : ''
  const response = await getJson<{ data: ProductionOrderWorkspace }>(
    `/api/v1/production/orders/${orderId}${query}`,
    signal,
  )
  return response.data
}

export interface ProductionOrderResponse {
  data: ProductionOrderListItem[]
  meta: PageMeta
  summary: ProductionQueueSummary
  facets: { statuses: string[] }
}

export async function getProductionOrders(
  query: ProductionOrderQuery,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({
    page: String(query.page),
    page_size: String(query.pageSize),
  })
  if (query.search) params.set('search', query.search)
  if (query.status) params.set('status', query.status)
  return getJson<ProductionOrderResponse>(
    `/api/v1/production/orders?${params.toString()}`,
    signal,
  )
}

export interface ProductionTrackingQuery {
  search?: string
  attention?: ProductionTrackingAttention
}

export async function getProductionTracking(
  query: ProductionTrackingQuery,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams()
  if (query.search) params.set('search', query.search)
  if (query.attention && query.attention !== 'all') {
    params.set('attention', query.attention)
  }
  const suffix = params.size ? `?${params.toString()}` : ''
  return getJson<{ data: ProductionTrackingData }>(
    `/api/v1/production/tracking${suffix}`,
    signal,
  )
}
