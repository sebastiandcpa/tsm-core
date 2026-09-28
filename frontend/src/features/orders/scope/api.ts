import { getJson, patchJson, postJson } from '../../../shared/api/client'
import type {
  OrderScope,
  ScopeGranularity,
  ScopeSite,
  StructurePreview,
  StructureSeries,
} from './types'

interface ScopeResponse { data: OrderScope }

const base = (orderId: number) => `/api/v1/orders/${orderId}`

export async function getOrderScope(orderId: number, signal?: AbortSignal) {
  return (await getJson<ScopeResponse>(`${base(orderId)}/scope`, signal)).data
}

export async function prepareScope(orderId: number, payload: {
  sub_ot_id: number | null
  granularidad: ScopeGranularity
  unidad: string
  descripcion?: string | null
}) {
  return (await postJson<ScopeResponse>(`${base(orderId)}/scope/items`, payload)).data
}

export async function updateScope(orderId: number, itemId: number, payload: {
  expected_version: number
  descripcion?: string | null
  unidad?: string
}) {
  return (await patchJson<ScopeResponse>(`${base(orderId)}/scope/items/${itemId}`, payload)).data
}

export async function clarifyScope(orderId: number, itemId: number, payload: {
  confirmar: boolean
  motivo: string
  referencia?: string | null
  cantidad_confirmada?: number | string | null
  unidad?: string | null
  expected_version?: number
}) {
  return (await postJson<ScopeResponse>(
    `${base(orderId)}/scope/items/${itemId}/clarifications`, payload,
  )).data
}

export async function retireScope(orderId: number, itemId: number, payload: {
  expected_version: number
  motivo: string
}) {
  return (await postJson<ScopeResponse>(`${base(orderId)}/scope/items/${itemId}/retire`, payload)).data
}

type StructureOptions = StructureSeries & { tipo_diseno?: string | null; site_id?: number | null }

export async function previewStructures(orderId: number, itemId: number, payload: StructureOptions) {
  return (await postJson<{ data: StructurePreview }>(
    `${base(orderId)}/scope/items/${itemId}/structures?dry_run=1`, payload,
  )).data
}

export async function createStructures(orderId: number, itemId: number, payload: StructureOptions) {
  return (await postJson<ScopeResponse>(
    `${base(orderId)}/scope/items/${itemId}/structures`, payload,
  )).data
}

export async function updateStructure(orderId: number, structureId: number, payload: {
  expected_version: number
  codigo?: string
  codigo_cliente?: string | null
  tipo_diseno?: string | null
}) {
  return (await patchJson<ScopeResponse>(`${base(orderId)}/structures/${structureId}`, payload)).data
}

export async function assignStructureSite(orderId: number, payload: {
  site_id: number | null
  motivo?: string | null
  estructuras: { id: number; version: number }[]
}) {
  return (await postJson<ScopeResponse>(`${base(orderId)}/structures/site`, payload)).data
}

export async function retireStructure(orderId: number, structureId: number, payload: {
  expected_version: number
  motivo: string
}) {
  return (await postJson<ScopeResponse>(
    `${base(orderId)}/structures/${structureId}/retire`, payload,
  )).data
}

export async function searchSites(search: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ search, limit: '25' })
  return (await getJson<{ data: ScopeSite[] }>(`/api/v1/sites?${params}`, signal)).data
}

export async function createSite(payload: {
  nombre: string
  codigo?: string | null
  cliente?: string | null
  referencia?: string | null
  permitir_homonimo?: boolean
}) {
  return (await postJson<{ data: ScopeSite }>('/api/v1/sites', payload)).data
}
