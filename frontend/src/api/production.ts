import { getJson } from './client'
import type {
  PageMeta,
  ProductionOrderListItem,
  ProductionQueueSummary,
} from '../types/api'

export interface ProductionOrderQuery {
  page: number
  pageSize: number
  search?: string
  status?: string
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
