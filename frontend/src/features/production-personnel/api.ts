import { getJson, patchJson, postJson } from '../../shared/api/client'

export interface ProductionPosition {
  id: number
  codigo: string
  nombre: string
  activo: boolean
}

export interface ProductionPerson {
  id: number
  nombre: string
  activo: boolean
  puesto_principal: ProductionPosition | null
  puestos_secundarios: ProductionPosition[]
  jornal_actual?: string | null
  horas_base_jornal?: string | null
}

export interface PersonnelPayload {
  nombre: string
  activo: boolean
  puesto_principal_id: number | null
  puestos_secundarios_ids: number[]
  jornal_actual?: string
  horas_base_jornal?: string
}

export function getProductionPersonnel(signal?: AbortSignal) {
  return getJson<{ data: ProductionPerson[] }>('/api/v1/production/labor/personnel', signal)
}

export function getProductionPositions(signal?: AbortSignal) {
  return getJson<{ data: ProductionPosition[] }>('/api/v1/production/labor/positions', signal)
}

export function createProductionPerson(payload: PersonnelPayload) {
  return postJson<{ data: ProductionPerson }>('/api/v1/production/labor/personnel', payload)
}

export function updateProductionPerson(id: number, payload: PersonnelPayload) {
  return patchJson<{ data: ProductionPerson }>(`/api/v1/production/labor/personnel/${id}`, payload)
}

export function createProductionPosition(payload: { codigo: string; nombre: string }) {
  return postJson<{ data: ProductionPosition }>('/api/v1/production/labor/positions', payload)
}

export function updateProductionPosition(id: number, payload: Partial<Pick<ProductionPosition, 'codigo' | 'nombre' | 'activo'>>) {
  return patchJson<{ data: ProductionPosition }>(`/api/v1/production/labor/positions/${id}`, payload)
}
