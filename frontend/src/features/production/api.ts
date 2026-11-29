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

export interface ManualRouteDraftInput {
  name: string
  steps: Array<{ process_id: number; weight: string }>
}

export function saveManualProductionRoute(
  orderId: number,
  payload: ManualRouteDraftInput,
) {
  return putJson<{ data: {
    route_id: number
    route_code: string
    version_id: number
    version: number
    state: string
    total_weight: number
  } }>(`/api/v1/production/orders/${orderId}/route`, payload)
}

export function activateManualProductionRoute(orderId: number) {
  return postJson<{ data: {
    route_id: number
    route_code: string
    version_id: number
    version: number
    state: string
  } }>(`/api/v1/production/orders/${orderId}/route/activate`, {})
}

export function createPackingList(orderId: number, name: string, structureIds?: number[], site?: string) {
  return postJson<{ success: boolean; pl: { id: number } }>('/api/produccion/packing_lists', {
    ot_id: orderId, nombre: name, ...(site !== undefined ? { site } : {}),
    ...(structureIds !== undefined ? { estructura_ids: structureIds } : {}),
  })
}

export function updatePackingListIdentity(id: number, name: string, site: string, coverage?: { structureIds: number[]; version: number }) {
  return putJson<{ success: boolean }>(`/api/produccion/packing_lists/${id}`, {
    nombre: name,
    site,
    ...(coverage ? { estructura_ids: coverage.structureIds, expected_version: coverage.version } : {}),
  })
}

export function archivePackingList(id: number) {
  return deleteJson<{ success: boolean }>(`/api/produccion/packing_lists/${id}`)
}

export function deletePackingList(id: number, version: number) {
  return deleteJson<{ success: boolean; deleted: boolean }>(`/api/produccion/packing_lists/${id}?permanent=1&expected_version=${version}`)
}

interface PackingListWorkbook {
  production_day_import?: boolean
  source_file?: { base64: string; rows: Array<Record<string, unknown>> }
  componentes: Array<Record<string, unknown>>
  import_meta: { schema_version: number; archivo: string; hoja: string; site: string; ruta_codigo: string; ot_detectadas: string[]; ot_diferencia_confirmada: boolean; advertencias: string[]; ajustes?: Array<Record<string, unknown>>; avance_sin_ruta?: boolean }
}

export interface PackingListImportPayload extends PackingListWorkbook {
  reconcile_avance?: boolean
  expected_progress_version?: number
  revision_observation?: string
  revision_retry_key?: string
  revision_date?: string
  pl_id: number
  expected_version: number
}

export function importPackingList(payload: PackingListImportPayload) {
  return postJson<{ success: boolean; message: string; version: number }>('/api/produccion/importar', payload)
}

export function importNewPackingList(orderId: number, name: string, workbook: PackingListWorkbook) {
  return postJson<{ pl: { id: number }; version: number }>('/api/produccion/packing_lists/importar', {
    ...workbook, ot_id: orderId, nombre: name,
  })
}
