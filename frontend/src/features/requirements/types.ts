// Los nombres de campo reflejan exactamente la carga de la API
// (controllers/requirements_controller._requirement_json). No traducir claves.

export type RequirementType = 'COMPRA' | 'SERVICIO'

/** Estado de una línea. El terminal depende del tipo: Compra entrega, Servicio completa. */
export type RequirementDetailStatus =
  | 'PENDIENTE'
  | 'EN_PROCESO'
  | 'ENTREGADO'
  | 'COMPLETADO'

/** Estado general derivado por el backend. No existe «Aprobado». */
export type RequirementStatus = 'PENDIENTE' | 'EN_PROCESO' | 'COMPLETADO'

export interface RequirementDetail {
  id: number
  nombre: string
  descripcion: string | null
  /** Sólo Compra; en Servicio llega null. */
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
  solicitante_id: number | null
  solicitante_nombre: string | null
  observaciones: string | null
  estado: RequirementStatus
  total_detalles: number
  resumen: string
}

export interface Requirement extends RequirementSummary {
  detalles: RequirementDetail[]
}

export interface RequirementListMeta {
  page: number
  page_size: number
  total: number
  total_pages: number
}

export interface RequirementListResponse {
  data: RequirementSummary[]
  meta: RequirementListMeta
}

/** Fila del editor. `id` ausente = línea nueva todavía no persistida. */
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
  /** Número de OT tal y como lo escribe el usuario; el backend resuelve la FK. */
  ot: string
  observaciones: string
  detalles: RequirementDetailDraft[]
}

/** Estados que el usuario puede elegir, según el tipo. */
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

/** Etiqueta del estado terminal, que cambia con el tipo. */
export function finalStatusOf(tipo: RequirementType): RequirementDetailStatus {
  return tipo === 'COMPRA' ? 'ENTREGADO' : 'COMPLETADO'
}
