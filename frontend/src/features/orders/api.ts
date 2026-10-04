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
  search?: string
  status?: string
  /** Rango sobre la fecha de inicio de la OT (AAAA-MM-DD). */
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
  if (query.startFrom) params.set('start_from', query.startFrom)
  if (query.startTo) params.set('start_to', query.startTo)
  return getJson<{ data: OrderListItem[]; meta: PageMeta; summary: OrderCatalogSummary }>(
    `/api/v1/orders?${params.toString()}`,
    signal,
  )
}

/**
 * Guarda la nota operativa vigente de la OT. Un texto vacío la quita.
 * No toca estado, fechas ni avance; el cambio queda en la auditoría.
 */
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
  ot: string
  cliente: string
  descripcion: string
  fecha_iniciado: string
  fecha_termino: string
  estado: string
  expected_version?: number
  /**
   * Opcional al corregir fechas de fabricación. El servidor conserva siempre
   * el valor anterior, el nuevo y el autor.
   */
  motivo?: string
  /**
   * Documento que originó la OT. El formulario «ORDEN DE TRABAJO» trae los
   * cinco y hasta ahora se descartaban enteros. Son opcionales: una OT puede
   * darse de alta antes de tener el documento delante, y una edición posterior
   * completa lo que quedó vacío.
   */
  doc_tipo?: string
  doc_numero?: string
  doc_fecha_emision?: string
  doc_fecha_inicio?: string
  doc_fecha_termino?: string
  area_responsable?: string
  lugar_entrega?: string
  /**
   * El PDF de origen revisado. `datos` es lo que la persona confirmó, no la
   * propuesta del analizador; si llega, los cinco campos manuales se omiten.
   */
  documento_origen?: { analisis_id: string; datos: OriginDocumentData }
}

/** Analiza el PDF de origen. Con `orderId` compara contra esa OT. No guarda nada en la OT. */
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

/**
 * Drive selection — the historical workflow restored for the three file tabs.
 *
 * The candidate listing is only requested when the operator opens the picker;
 * a normal workspace render never reaches Google Drive. Publishing stores a
 * reference, never the bytes: Drive stays the file truth and TSM Core keeps
 * the metadata.
 */
const DOCUMENT_CATEGORY_BY_MODE: Record<Exclude<DrivePickerMode, 'photos'>, 'planos' | 'otros'> = {
  drawings: 'planos',
  documents: 'otros',
}

export function driveCandidatesPath(orderId: number, mode: DrivePickerMode) {
  if (mode === 'photos') return `/api/seguimiento/${orderId}/fotos/candidatos`
  return `/api/seguimiento/${orderId}/documentos/${DOCUMENT_CATEGORY_BY_MODE[mode]}/candidatos`
}

export function getDriveCandidates(orderId: number, mode: DrivePickerMode, signal?: AbortSignal) {
  return getJson<DriveCandidateList>(driveCandidatesPath(orderId, mode), signal)
}

/** Publishes the whole photo selection; the endpoint replaces the set. */
export function publishTrackingPhotos(orderId: number, driveFileIds: string[], currentPhotos: WorkspacePhoto[]) {
  return putJson<{ success: boolean; photos: WorkspacePhoto[] }>(
    `/api/seguimiento/${orderId}/fotos`,
    {
      photos: [...new Set(driveFileIds)].map((id) => ({ id })),
      expected_photo_ids: currentPhotos.map((photo) => photo.drive_file_id).filter(Boolean),
    },
  )
}

/** Appends existing Drive files; pre-0030 callers retain the scalar contract. */
export function publishTrackingDocuments(
  orderId: number,
  category: 'planos' | 'otros',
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

/**
 * Publica un mensaje en la OT. Destacado como aviso llega a la campana; su
 * clave de idempotencia hace que reenviarlo tras un fallo no lo duplique.
 */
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

/**
 * Retira un mensaje manual. El backend rechaza los eventos de auditoría y
 * exige ser el autor (o administrador), así que esto nunca borra historial.
 */
export async function deleteOrderMessage(messageId: number) {
  return deleteJson<{ success: boolean }>(`/api/mensajes/eliminar/${messageId}`)
}

export async function uploadAndPublishTrackingDocument(
  orderId: number,
  category: 'planos' | 'otros',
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
  category: 'planos' | 'otros',
  documentId: WorkspaceDocument['id'],
) {
  return deleteJson<{ success: boolean; document_id: WorkspaceDocument['id'] }>(
    `/api/seguimiento/${orderId}/documentos/${category}/${documentId}`,
  )
}
