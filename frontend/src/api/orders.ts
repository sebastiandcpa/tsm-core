import { getJson } from '../shared/api/client'
import type { OrderListItem, OrderSummary } from '../features/orders/types'
import type { PageMeta } from '../shared/types'

export interface OrderQuery {
  page: number
  pageSize: number
  search?: string
  status?: string
}

export async function getOrders(query: OrderQuery, signal?: AbortSignal) {
  const params = new URLSearchParams({
    page: String(query.page),
    page_size: String(query.pageSize),
  })
  if (query.search) params.set('search', query.search)
  if (query.status) params.set('status', query.status)
  return getJson<{ data: OrderListItem[]; meta: PageMeta }>(
    `/api/v1/orders?${params.toString()}`,
    signal,
  )
}

export async function getOrder(orderId: number, signal?: AbortSignal) {
  const response = await getJson<{ data: OrderSummary }>(
    `/api/v1/orders/${orderId}`,
    signal,
  )
  return response.data
}
