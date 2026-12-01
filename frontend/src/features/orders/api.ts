import { deleteJson, getJson, patchJson, postFormData, postJson, putJson } from '../../shared/api/client'
import type {
  DriveCandidateList,
  DrivePickerMode,
  OrderListItem,
  OrderIncident,
  OrderNote,
  OrderSummary,
  OriginDocumentAnalysis,
  OriginDocumentData,
  OrderWorkspace,
  WorkspaceEvent,
  WorkspaceDocument,
  WorkspacePhoto,
  ImportantMessageLabel,
  OrderHeaderCover,
} from './types'
import type { PageMeta } from '../../shared/types'

export interface OrderQuery {
  page: number
  pageSize: number
  includeOperational?: boolean
  search?: string
  status?: string
  startFrom?: string
  startTo?: string
}

export async function saveOrderHeaderPhoto(orderId: number, payload: {
  kind: OrderHeaderCover['kind']; name: string; x: number; y: number; zoom: number
  expected_version: number; image_data?: string; drive_file_id?: string
}) {
  const response = await postJson<{ data: OrderHeaderCover }>(`/api/v1/orders/${orderId}/header-photo`, payload)
  return response.data
}

export function getHeaderDriveCandidates(orderId: number, signal?: AbortSignal) {
  return getJson<DriveCandidateList>(`/api/v1/orders/${orderId}/header-photo/drive-candidates`, signal)
}

export interface OrderCatalogSummary {
  total: number
  no_empezada: number
  en_proceso: number
  terminado: number
  despachado?: number
  anulado?: number
  fuera_de_fecha: number
}

export async function getOrders(query: OrderQuery, signal?: AbortSignal) {
  const params = new URLSearchParams({
    page: String(query.page),
    page_size: String(query.pageSize),
  })
  if (query.search) params.set('search', query.search)
  if (query.includeOperational) params.set('include', 'operational')
  if (query.status) params.set('status', query.status)
  if (query.startFrom) params.set('start_from', query.startFrom)
  if (query.startTo) params.set('start_to', query.startTo)
  return getJson<{ data: OrderListItem[]; meta: PageMeta; summary: OrderCatalogSummary }>(
    `/api/v1/orders?${params.toString()}`,
    signal,
  )
}

export function updateOrderNote(orderId: number, texto: string) {
  return putJson<{ data: OrderNote | null }>(`/api/v1/orders/${orderId}/note`, { texto })
}

export async function getOrder(orderId: number, signal?: AbortSignal) {
  const response = await getJson<{ data: OrderSummary }>(
    `/api/v1/orders/${orderId}`,
    signal,
  )
  return response.data
}

export interface OrderMutationPayload {
  production_mode?: 'SIMPLE' | 'DETAILED'
  simple_initial?: { description: string; planned: string; unit: string }
  ot: string
  cliente: string
  descripcion: string
  fecha_iniciado: string
  fecha_termino: string
  estado: string
  expected_version?: number
  motivo?: string
  doc_tipo?: string
  doc_numero?: string
  doc_fecha_emision?: string
  doc_fecha_inicio?: string
  doc_fecha_termino?: string
  area_responsable?: string
  lugar_entrega?: string
  documento_origen?: { analisis_id: string; datos: OriginDocumentData }
}

export async function analyzeOriginDocument(file: File, orderId?: number | null, signal?: AbortSignal) {
  const payload = new FormData()
  payload.append('file', file)
  if (orderId) payload.append('order_id', String(orderId))
  const response = await postFormData<{ data: OriginDocumentAnalysis }>(
    '/api/v1/orders/origin-document/analyses',
    payload,
    signal,
  )
  return response.data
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
  _currentPhotos: WorkspacePhoto[],
) {
  const uploaded = await postFormData<{
    success: boolean
    photo: { id: string; nombre?: string; name?: string }
  }>(`/api/seguimiento/${orderId}/fotos/subir`, filePayload(file))

  return putJson<{ success: boolean; photos: WorkspacePhoto[] }>(
    `/api/seguimiento/${orderId}/fotos`,
    { mode: 'append', photos: [{ id: String(uploaded.photo.id) }] },
  )
}

export function unpublishTrackingPhoto(
  orderId: number,
  photoId: WorkspacePhoto['id'],
  currentPhotos: WorkspacePhoto[],
) {
  const photos = currentPhotos
    .filter((photo) => photo.id === photoId)
    .map((photo) => photo.drive_file_id)
    .filter((id): id is string => Boolean(id))
    .map((id) => ({ id }))
  return putJson<{ success: boolean; photos: WorkspacePhoto[] }>(
    `/api/seguimiento/${orderId}/fotos`,
    { mode: 'remove', photos },
  )
}

const DOCUMENT_CATEGORY_BY_MODE: Record<Exclude<DrivePickerMode, 'photos'>, 'reportes' | 'otros'> = {
  reports: 'reportes',
  documents: 'otros',
}

export function driveCandidatesPath(orderId: number, mode: DrivePickerMode) {
  if (mode === 'photos') return `/api/seguimiento/${orderId}/fotos/candidatos`
  return `/api/seguimiento/${orderId}/documentos/${DOCUMENT_CATEGORY_BY_MODE[mode]}/candidatos`
}

export function getDriveCandidates(orderId: number, mode: DrivePickerMode, signal?: AbortSignal) {
  return getJson<DriveCandidateList>(driveCandidatesPath(orderId, mode), signal)
}

export function publishTrackingPhotos(orderId: number, driveFileIds: string[], currentPhotos: WorkspacePhoto[]) {
  return putJson<{ success: boolean; photos: WorkspacePhoto[] }>(
    `/api/seguimiento/${orderId}/fotos`,
    {
      photos: [...new Set(driveFileIds)].map((id) => ({ id })),
      expected_photo_ids: currentPhotos.map((photo) => photo.drive_file_id).filter(Boolean),
    },
  )
}

export function publishTrackingDocuments(
  orderId: number,
  category: 'reportes' | 'otros',
  driveFileIds: string[],
  supportsV2 = true,
) {
  const uniqueIds = [...new Set(driveFileIds)]
  return putJson<{
    success: boolean
    document?: WorkspaceDocument | null
    documents?: WorkspaceDocument[]
    created?: number
    already_linked?: number
  }>(
    `/api/seguimiento/${orderId}/documentos/${category}`,
    supportsV2 ? { file_ids: uniqueIds } : { file_id: uniqueIds[0] },
  )
}

export async function getOrderIncidents(orderId: number, signal?: AbortSignal) {
  const response = await getJson<{ data: OrderIncident[] }>(
    `/api/v1/orders/${orderId}/incidents`,
    signal,
  )
  return response.data
}

export async function sendOrderMessage(
  orderId: number,
  message: string,
  important?: { label: ImportantMessageLabel; idempotencyKey: string },
) {
  const response = await postJson<{ success: boolean; mensaje: WorkspaceEvent; replayed?: boolean }>(
    '/api/mensajes/enviar',
    important
      ? { ot_id: orderId, mensaje: message, importante: true, etiqueta: important.label, idempotency_key: important.idempotencyKey }
      : { ot_id: orderId, mensaje: message },
  )
  return response.mensaje
}

export async function deleteOrderMessage(messageId: number) {
  return deleteJson<{ success: boolean }>(`/api/mensajes/eliminar/${messageId}`)
}

export async function uploadAndPublishTrackingDocument(
  orderId: number,
  category: 'reportes' | 'otros',
  file: File,
  supportsV2 = true,
) {
  const uploaded = await postFormData<{
    success: boolean
    file: { id: string }
  }>(`/api/seguimiento/${orderId}/documentos/${category}/subir`, filePayload(file))

  return publishTrackingDocuments(
    orderId,
    category,
    [uploaded.file.id],
    supportsV2,
  )
}

export function unpublishTrackingDocument(
  orderId: number,
  category: 'reportes' | 'otros',
  documentId: WorkspaceDocument['id'],
) {
  return deleteJson<{ success: boolean; document_id: WorkspaceDocument['id'] }>(
    `/api/seguimiento/${orderId}/documentos/${category}/${documentId}`,
  )
}
