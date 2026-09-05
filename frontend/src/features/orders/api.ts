import { getJson } from '../../shared/api/client'
import type { OrderListItem, OrderSummary } from './types'
import type { PageMeta } from '../../shared/types'

export interface OrderQuery {
  page: number
  pageSize: number
  search?: string
  status?: string
}

// Catalog-wide status counts (read_models/order_read_model._catalog_status_summary) —
// computed once per request over every non-archived OT, independent of the current page.
export interface OrderCatalogSummary {
  total: number
  no_empezada: number
  en_proceso: number
  terminado: number
  fuera_de_fecha: number
}

export async function getOrders(query: OrderQuery, signal?: AbortSignal) {
  const params = new URLSearchParams({
    page: String(query.page),
    page_size: String(query.pageSize),
  })
  if (query.search) params.set('search', query.search)
  if (query.status) params.set('status', query.status)
  return getJson<{ data: OrderListItem[]; meta: PageMeta; summary: OrderCatalogSummary }>(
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
