import { getJson, patchJson, postJson } from '../../../shared/api/client'
import type {
  OrderScope,
  ScopeGranularity,
  ScopeSite,
  StructurePreview,
  StructureSeries,
  TemplatePreview,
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

type StructureOptions = StructureSeries & {
  tipo_diseno?: string | null
  site_id?: number | null
  tipo_id?: number | null
}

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
  alcance_id?: number
  expected_alcance_version?: number
  motivo?: string
}) {
  return (await patchJson<ScopeResponse>(`${base(orderId)}/structures/${structureId}`, payload)).data
}

export async function saveScopeDestination(orderId: number, payload: {
  sub_ot_id: number | null
  alcance_id?: number
  expected_alcance_version?: number
  estructura_id?: number
  expected_version?: number
  tipo_diseno?: string | null
  site_id?: number
  site?: { nombre: string; codigo?: string | null; cliente: string; permitir_homonimo?: boolean }
  motivo?: string
  confirmacion?: { cantidad_confirmada: number; unidad: string; motivo: string; referencia: string }
}) {
  return (await postJson<ScopeResponse>(`${base(orderId)}/scope/destinations`, payload)).data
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

export async function createStructureType(orderId: number, payload: { codigo: string; nombre?: string | null }) {
  return (await postJson<ScopeResponse>(`${base(orderId)}/scope/types`, payload)).data
}

export async function updateStructureType(orderId: number, typeId: number, payload: {
  expected_version: number
  codigo?: string
  nombre?: string | null
}) {
  return (await patchJson<ScopeResponse>(`${base(orderId)}/scope/types/${typeId}`, payload)).data
}

type TemplatePayload = { pl_id: number | null; expected_version: number }

export async function previewTypeTemplate(orderId: number, typeId: number, payload: TemplatePayload) {
  return (await postJson<{ data: { plantilla: TemplatePreview | null } }>(
    `${base(orderId)}/scope/types/${typeId}/template?dry_run=1`, payload,
  )).data.plantilla
}

export async function setTypeTemplate(orderId: number, typeId: number, payload: TemplatePayload) {
  return (await postJson<ScopeResponse>(`${base(orderId)}/scope/types/${typeId}/template`, payload)).data
}

export async function assignStructureType(orderId: number, payload: {
  tipo_id: number | null
  estructuras: { id: number; version: number }[]
}) {
  return (await postJson<ScopeResponse>(`${base(orderId)}/structures/type`, payload)).data
}
