import { deleteJson, getJson, postJson, putJson } from '../../shared/api/client'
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

export function getProductionRoutes(signal?: AbortSignal) {
  return getJson<{ success: boolean; rutas: Array<{ id: number; codigo: string; nombre: string }> }>('/api/produccion/rutas', signal)
}

export function createPackingList(orderId: number, name: string) {
  return postJson<{ success: boolean; pl: { id: number } }>('/api/produccion/packing_lists', { ot_id: orderId, nombre: name })
}

export function renamePackingList(id: number, name: string) {
  return putJson<{ success: boolean }>(`/api/produccion/packing_lists/${id}`, { nombre: name })
}

export function archivePackingList(id: number) {
  return deleteJson<{ success: boolean }>(`/api/produccion/packing_lists/${id}`)
}

export interface PackingListImportPayload {
  pl_id: number
  expected_version: number
  componentes: Array<Record<string, unknown>>
  import_meta: { schema_version: number; archivo: string; hoja: string; site: string; ruta_codigo: string; ot_detectadas: string[]; ot_diferencia_confirmada: boolean; advertencias: string[] }
}

export function importPackingList(payload: PackingListImportPayload) {
  return postJson<{ success: boolean; message: string; version: number }>('/api/produccion/importar', payload)
}
