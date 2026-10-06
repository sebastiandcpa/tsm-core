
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
  tipo_id: number | null
}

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
    n: number
    cubre: string[]
    congelada: boolean
  } | null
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
