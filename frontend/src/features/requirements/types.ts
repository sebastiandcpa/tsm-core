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

/** Imputación de la cabecera: una OT real o un centro de costo del catálogo. */
export type RequirementReferenceType = 'OT' | 'CENTRO_COSTO'

/** Respuesta de la resolución del campo OT / Centro de costo. */
export interface RequirementReference {
  tipo: RequirementReferenceType
  codigo: string
  /** Cliente de la OT o área del centro de costo. */
  detalle: string | null
}

/** Catálogo de centros de costo; su fuente de verdad es el backend. */
export interface CostCenterGroup {
  codigo: string
  nombre: string
  centros: { codigo: string; area: string }[]
}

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
  /**
   * Versión que se vio al abrir. Se devuelve al guardar: si otra persona
   * escribió entretanto, el backend responde 409 en vez de pisar su cambio.
   */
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
  /** Nombre que aparecerá en el requerimiento; puede diferir de la cuenta que lo registra. */
  solicitante_nombre: string
  /**
   * Lo que el usuario teclea en «OT / Centro de costo»: un número de OT o un
   * código del catálogo. El backend decide cuál es y dónde se guarda; la clave
   * conserva el nombre `ot` porque es la que espera la API.
   */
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
