import { deleteJson, getJson, patchJson, postJson, putJson } from '../../shared/api/client'
import type {
  CostCenterGroup,
  Requirement,
  RequirementReference,
  RequirementDetailStatus,
  RequirementDraft,
  RequirementListResponse,
  RequirementType,
} from './types'

export interface RequirementQuery {
  q?: string
  tipo?: RequirementType | ''
  estado?: string
  page?: number
  page_size?: number
}

function toQueryString(query: RequirementQuery): string {
  const params = new URLSearchParams()
  if (query.q?.trim()) params.set('q', query.q.trim())
  if (query.tipo) params.set('tipo', query.tipo)
  if (query.estado) params.set('estado', query.estado)
  if (query.page) params.set('page', String(query.page))
  if (query.page_size) params.set('page_size', String(query.page_size))
  const text = params.toString()
  return text ? `?${text}` : ''
}

export function listRequirements(
  query: RequirementQuery, signal?: AbortSignal,
): Promise<RequirementListResponse> {
  return getJson<RequirementListResponse>(
    `/api/v1/requirements${toQueryString(query)}`, signal,
  )
}

export function getRequirement(
  id: number, signal?: AbortSignal,
): Promise<{ data: Requirement }> {
  return getJson<{ data: Requirement }>(`/api/v1/requirements/${id}`, signal)
}

/**
 * Una fila vacía no viaja al backend: el editor siempre mantiene una línea en
 * blanco al final para que se pueda escribir sin pulsar «Agregar» primero.
 */
function serializeDraft(draft: RequirementDraft) {
  return {
    numero: draft.numero.trim(),
    fecha: draft.fecha,
    tipo: draft.tipo,
    solicitante_nombre: draft.solicitante_nombre.trim() || null,
    ot: draft.ot.trim() || null,
    observaciones: draft.observaciones.trim() || null,
    detalles: draft.detalles
      .filter((row) => row.nombre.trim() || row.descripcion.trim()
        || row.cantidad.trim() || row.unidad.trim())
      .map((row) => ({
        ...(row.id ? { id: row.id } : {}),
        nombre: row.nombre.trim(),
        descripcion: row.descripcion.trim() || null,
        cantidad: draft.tipo === 'COMPRA' ? row.cantidad.trim() : null,
        unidad: draft.tipo === 'COMPRA' ? row.unidad.trim() || null : null,
        estatus: row.estatus,
      })),
  }
}

export function createRequirement(draft: RequirementDraft): Promise<{ data: Requirement }> {
  return postJson<{ data: Requirement }>('/api/v1/requirements', serializeDraft(draft))
}

export function updateRequirement(
  id: number, draft: RequirementDraft, expectedVersion: string | null,
): Promise<{ data: Requirement }> {
  return putJson<{ data: Requirement }>(
    `/api/v1/requirements/${id}`,
    { ...serializeDraft(draft), expected_version: expectedVersion },
  )
}

export function updateDetailStatus(
  id: number, detailId: number, estatus: RequirementDetailStatus,
): Promise<{ data: Requirement }> {
  return patchJson<{ data: Requirement }>(
    `/api/v1/requirements/${id}/details/${detailId}`, { estatus },
  )
}

/** Con la versión vista: no se completa un detalle que nadie revisó todavía. */
export function completeRequirement(
  id: number, expectedVersion: string | null,
): Promise<{ data: Requirement }> {
  return postJson<{ data: Requirement }>(
    `/api/v1/requirements/${id}/complete`, { expected_version: expectedVersion },
  )
}

export function deleteRequirement(
  id: number, expectedVersion: string | null,
): Promise<{ data: { id: number } }> {
  const query = expectedVersion ? `?expected_version=${encodeURIComponent(expectedVersion)}` : ''
  return deleteJson<{ data: { id: number } }>(`/api/v1/requirements/${id}${query}`)
}

/**
 * Resuelve lo que el usuario escribe en «OT / Centro de costo».
 *
 * La regla vive en el backend y el formulario la consulta: no hay una segunda
 * validación en el cliente que pueda divergir. Un código desconocido llega
 * como `ApiClientError` con el mensaje del dominio.
 */
export function resolveReference(
  codigo: string, signal?: AbortSignal,
): Promise<{ data: RequirementReference | null }> {
  return getJson<{ data: RequirementReference | null }>(
    `/api/v1/requirements/reference?codigo=${encodeURIComponent(codigo)}`, signal,
  )
}

/** Catálogo de centros de costo, para sugerir códigos válidos al escribir. */
export function listCostCenters(
  signal?: AbortSignal,
): Promise<{ data: CostCenterGroup[] }> {
  return getJson<{ data: CostCenterGroup[] }>('/api/v1/cost-centers', signal)
}

/** URL de descarga; la sirve Flask como adjunto. */
export function exportUrl(id: number): string {
  return `/api/v1/requirements/${id}/export`
}
