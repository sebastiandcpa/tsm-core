
export type RequirementType = 'COMPRA' | 'SERVICIO'

export type RequirementDetailStatus =
  | 'PENDIENTE'
  | 'EN_PROCESO'
  | 'ENTREGADO'
  | 'COMPLETADO'

export type RequirementStatus = 'PENDIENTE' | 'EN_PROCESO' | 'COMPLETADO'

export type RequirementReferenceType = 'OT' | 'CENTRO_COSTO'

export interface RequirementReference {
  tipo: RequirementReferenceType
  codigo: string
  detalle: string | null
}

export interface CostCenterGroup {
  codigo: string
  nombre: string
  centros: { codigo: string; area: string }[]
}

export interface RequirementDetail {
  id: number
  nombre: string
  descripcion: string | null
  cantidad: number | null
  unidad: string | null
  estatus: RequirementDetailStatus
}

export interface RequirementSummary {
  id: number
  numero: string
  fecha: string | null
  tipo: RequirementType
  ot_id: number | null
  ot_numero: string | null
  centro_costo: string | null
  centro_costo_area: string | null
  referencia_tipo: RequirementReferenceType | null
  referencia_codigo: string | null
  solicitante_id: number | null
  solicitante_nombre: string | null
  observaciones: string | null
  estado: RequirementStatus
  total_detalles: number
  resumen: string
  version: string | null
}

export interface Requirement extends RequirementSummary {
  detalles: RequirementDetail[]
}

export interface RequirementListMeta {
  page: number
  page_size: number
  total: number
  total_pages: number
  /** Reparto por estado general con los mismos filtros, sin el de estado. */
  summary?: { total: number; PENDIENTE: number; EN_PROCESO: number; COMPLETADO: number }
}

export interface RequirementListResponse {
  data: RequirementSummary[]
  meta: RequirementListMeta
}

export interface RequirementDetailDraft {
  id?: number
  nombre: string
  descripcion: string
  cantidad: string
  unidad: string
  estatus: RequirementDetailStatus
}

export interface RequirementDraft {
  numero: string
  fecha: string
  tipo: RequirementType
  solicitante_nombre: string
  ot: string
  observaciones: string
  detalles: RequirementDetailDraft[]
}

export const DETAIL_STATUSES: Record<RequirementType, RequirementDetailStatus[]> = {
  COMPRA: ['PENDIENTE', 'EN_PROCESO', 'ENTREGADO'],
  SERVICIO: ['PENDIENTE', 'EN_PROCESO', 'COMPLETADO'],
}

export const STATUS_LABELS: Record<RequirementDetailStatus, string> = {
  PENDIENTE: 'Pendiente',
  EN_PROCESO: 'En proceso',
  ENTREGADO: 'Entregado',
  COMPLETADO: 'Completado',
}

export const TYPE_LABELS: Record<RequirementType, string> = {
  COMPRA: 'Compra',
  SERVICIO: 'Servicio',
}

export function finalStatusOf(tipo: RequirementType): RequirementDetailStatus {
  return tipo === 'COMPRA' ? 'ENTREGADO' : 'COMPLETADO'
}
