import { deleteJson, getJson, patchJson, postJson } from '../../shared/api/client'

export interface PositionReferences {
  principal_of: number
  secondary_of: number
  tareo: number
}

export interface PersonnelReferences {
  assignments: number
  work_sessions: number
  tareo: number
}

export interface ProductionPosition {
  id: number
  codigo: string
  nombre: string
  activo: boolean
  can_delete?: boolean
  references?: PositionReferences
}

export interface ProductionPerson {
  id: number
  nombre: string
  activo: boolean
  puesto_principal: ProductionPosition | null
  puestos_secundarios: ProductionPosition[]
  codigo_trabajador?: string | null
  linea?: string | null
  jornal_actual?: string | null
  horas_base_jornal?: string | null
  can_delete?: boolean
  references?: PersonnelReferences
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

export interface DeletedRecord {
  id: number
  nombre: string
  deleted: boolean
}

export function deleteProductionPerson(id: number) {
  return deleteJson<{ data: DeletedRecord }>(`/api/v1/production/labor/personnel/${id}`)
}

export function deleteProductionPosition(id: number) {
  return deleteJson<{ data: DeletedRecord }>(`/api/v1/production/labor/positions/${id}`)
}

export function setProductionPersonActive(id: number, activo: boolean) {
  return patchJson<{ data: ProductionPerson }>(
    `/api/v1/production/labor/personnel/${id}`, { activo },
  )
}
