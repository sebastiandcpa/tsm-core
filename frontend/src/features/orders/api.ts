import { getJson, patchJson, postFormData, postJson, putJson } from '../../shared/api/client'
import type { OrderListItem, OrderSummary, OrderWorkspace, WorkspaceDocument, WorkspacePhoto } from './types'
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

export interface OrderMutationPayload {
  ot: string
  cliente: string
  descripcion: string
  fecha_iniciado: string
  fecha_termino: string
  estado: string
  expected_version?: number
}

export function createOrder(payload: OrderMutationPayload) {
  return postJson<{ data: OrderSummary }>('/api/v1/orders', payload)
}

export function updateOrder(orderId: number, payload: OrderMutationPayload) {
  return patchJson<{ data: OrderSummary }>(`/api/v1/orders/${orderId}`, payload)
}

export async function getOrderWorkspace(orderId: number, signal?: AbortSignal) {
  const response = await getJson<{ data: OrderWorkspace }>(
    `/api/v1/orders/${orderId}/workspace`,
    signal,
  )
  return response.data
}

function filePayload(file: File) {
  const payload = new FormData()
  payload.append('file', file)
  return payload
}

export async function uploadAndPublishTrackingPhoto(
  orderId: number,
  file: File,
  currentPhotos: WorkspacePhoto[],
) {
  const uploaded = await postFormData<{
    success: boolean
    photo: { id: string; nombre?: string; name?: string }
  }>(`/api/seguimiento/${orderId}/fotos/subir`, filePayload(file))

  const photoIds = currentPhotos
    .map((photo) => photo.drive_file_id)
    .filter((id): id is string => Boolean(id))
  photoIds.push(String(uploaded.photo.id))

  return putJson<{ success: boolean; photos: WorkspacePhoto[] }>(
    `/api/seguimiento/${orderId}/fotos`,
    { photos: [...new Set(photoIds)].map((id) => ({ id })) },
  )
}

export function unpublishTrackingPhoto(
  orderId: number,
  photoId: WorkspacePhoto['id'],
  currentPhotos: WorkspacePhoto[],
) {
  const photos = currentPhotos
    .filter((photo) => photo.id !== photoId)
    .map((photo) => photo.drive_file_id)
    .filter((id): id is string => Boolean(id))
    .map((id) => ({ id }))
  return putJson<{ success: boolean; photos: WorkspacePhoto[] }>(
    `/api/seguimiento/${orderId}/fotos`,
    { photos },
  )
}

export async function uploadAndPublishTrackingDocument(
  orderId: number,
  category: 'planos' | 'otros',
  file: File,
) {
  const uploaded = await postFormData<{
    success: boolean
    file: { id: string }
  }>(`/api/seguimiento/${orderId}/documentos/${category}/subir`, filePayload(file))

  return putJson<{ success: boolean; document: WorkspaceDocument | null }>(
    `/api/seguimiento/${orderId}/documentos/${category}`,
    { file_id: uploaded.file.id },
  )
}

export function unpublishTrackingDocument(orderId: number, category: 'planos' | 'otros') {
  return putJson<{ success: boolean; document: null }>(
    `/api/seguimiento/${orderId}/documentos/${category}`,
    { file_id: '' },
  )
}
