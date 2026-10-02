/**
 * Alcance operativo de la OT (`GET /api/v1/orders/:id/scope`).
 *
 * La cantidad del documento y la cantidad confirmada viajan por separado a
 * propósito: confirmar 20 torres no borra que la tabla decía 40.
 */

export type ScopeGranularity = 'ESTRUCTURAS' | 'CANTIDAD'
export type ScopeState = 'BORRADOR' | 'CONFIRMADO' | 'RETIRADO'
export type StructureState = 'ACTIVA' | 'RETIRADA'

export interface ScopeAlert {
  code: string
  level: 'warning' | 'info'
  message: string
}

export interface ScopeSite {
  id: number
  nombre: string
  codigo: string | null
  cliente: string | null
  referencia: string | null
  activo: boolean
}

export interface ScopeSubOt {
  id: number
  orden: number
  numero: string | null
  descripcion: string | null
  /** Cantidad documental, sin unidad declarada. */
  cantidad: number | null
  estado: 'VIGENTE' | 'RETIRADA'
}

export interface ScopeClarification {
  id: number
  alcance_id: number
  confirma: boolean
  cantidad_documental: number | null
  texto_documental: string | null
  cantidad_confirmada: number | null
  unidad: string | null
  motivo: string
  referencia: string | null
  registrada_por: string | null
  fecha: string | null
}

export interface ScopeItem {
  id: number
  ot_id: number
  sub_ot_id: number | null
  granularidad: ScopeGranularity
  descripcion: string | null
  unidad: string
  cantidad_confirmada: number | null
  estado: ScopeState
  version: number
  creado_por: string | null
  fecha_creacion: string | null
  confirmado_por: string | null
  fecha_confirmacion: string | null
  motivo_retiro: string | null
  fecha_retiro: string | null
  sub_ot: { id: number; numero: string | null; estado: 'VIGENTE' | 'RETIRADA' } | null
  documental: { cantidad: number | null; texto: string | null } | null
  estructuras: { activas: number; retiradas: number; sin_site: number }
  alertas: ScopeAlert[]
  aclaraciones: ScopeClarification[]
}

export interface ScopeStructure {
  id: number
  alcance_id: number
  codigo: string
  codigo_cliente: string | null
  tipo_diseno: string | null
  site: ScopeSite | null
  estado: StructureState
  motivo_retiro: string | null
  fecha_retiro: string | null
  version: number
  /** `null` sin tipo, o mientras la base no tenga la revisión 0074. */
  tipo_id: number | null
}

/** Estructuras iguales de la OT y la plantilla (PL) de la que salen. */
export interface ScopeType {
  id: number
  codigo: string
  nombre: string | null
  pl_id: number | null
  version: number
  estructuras_activas: number
  plantilla: {
    pl_id: number
    nombre: string
    /** Estructuras que cubren las cantidades del PL: el divisor por estructura. */
    n: number
    cubre: string[]
    /** Ya hay avance por estructura: la cobertura no cambia sin revisión del PL. */
    congelada: boolean
  } | null
  /** Las estructuras activas del tipo no coinciden con la cobertura. */
  desfase: boolean
}

export interface TemplatePreview {
  pl_id: number
  pl_nombre: string
  n: number
  estructuras: { id: number; codigo: string }[]
  marcas: number
  no_divisibles: { componente_id: number; marca: string; cantidad: number }[]
  total_no_divisibles: number
}

export interface OrderScope {
  /** `null` mientras la base no tenga la revisión 0074. */
  tipos: ScopeType[] | null
  packing_lists: { id: number; nombre: string; version?: number; estructura_ids?: number[] }[]
  orden: {
    id: number
    numero: string
    cliente: string
    estado_operacional: string | null
    archivada: boolean
  }
  documental: { cantidad: number | null; texto: string | null } | null
  sub_ots: ScopeSubOt[]
  alcances: ScopeItem[]
  estructuras: ScopeStructure[]
  /** Site de Packing List guardado como texto libre. Sólo referencia. */
  sites_heredados: { packing_list_id: number; packing_list: string; site: string }[]
  alertas: ScopeAlert[]
  permisos: {
    editar: boolean
    ampliar: boolean
    aclarar: boolean
    confirmar: boolean
  }
}

export interface StructurePreview {
  codigos: string[]
  total: number
  activas_antes: number
  activas_despues: number
  cantidad_confirmada: number | null
  tipo_diseno: string | null
  site: ScopeSite | null
  tipo?: { id: number; codigo: string; nombre: string | null } | null
}

export type StructureSeries =
  | { prefijo: string; inicio: number; cantidad: number; digitos: number }
  | { codigos: string[] }
