import { getJson, postJson } from '../../shared/api/client'

/** Estado de una estructura en un proceso, calculado por el servidor. */
export type StructureCellState = 'COMPLETO' | 'PARCIAL' | 'PENDIENTE' | 'NO_APLICA'

export interface StructureProgress {
  procesos: { id: number; codigo: string; nombre: string }[]
  tipos: { id: number; codigo: string; nombre: string | null; pl_id: number | null }[]
  estructuras: {
    id: number
    codigo: string
    estado: 'ACTIVA' | 'RETIRADA'
    tipo: { id: number; codigo: string } | null
    /** Cubierta por una plantilla vigente: sin eso no recibe avance por lote. */
    con_plantilla: boolean
    procesos: Record<string, { estado: StructureCellState; hecho: number; requerido: number }>
  }[]
  resumen: {
    proceso_id: number
    completas: number
    total: number
    pendientes: string[]
    /** Piezas avanzadas en la matriz sin estructura atribuida. */
    sin_asignar: number
  }[]
  plantillas: {
    pl_id: number
    nombre: string
    n: number
    estructuras: string[]
    marcas: {
      componente_id: number
      marca: string
      descripcion: string | null
      cantidad: number
      /** `null` si la cantidad no se reparte exacto entre las N estructuras. */
      por_estructura: number | null
      procesos: number[]
    }[]
  }[]
  lotes: {
    id: number
    proceso_id: number
    estructuras: string[]
    alcance: 'ESTRUCTURA' | 'MARCAS'
    nuevo: number
    atribuido: number
    registrado_por: string | null
    fecha: string | null
    anulado: boolean
  }[]
}

export interface BatchPreview {
  proceso: { id: number; codigo: string; nombre: string }
  estructuras: string[]
  por_tipo: { tipo: string; estructuras: string[] }[]
  marcas: {
    componente_id: number
    marca: string
    por_estructura: number
    estructuras: number
    atribuir: number
    nuevo: number
    antes: number
    despues: number
    requerido: number
  }[]
  totales: { marcas: number; nuevo: number; atribuir: number }
  bloqueos: { componente_id: number; marca: string; motivo: string }[]
  excluidas: { componente_id: number; marca: string; motivo: string }[]
}

export interface BatchPayload {
  proceso_id: number
  estructura_ids: number[]
  componente_ids?: number[]
  observacion?: string | null
}

const base = (orderId: number) => `/api/v1/orders/${orderId}/structure-progress`

export async function getStructureProgress(orderId: number, signal?: AbortSignal) {
  return (await getJson<{ data: StructureProgress }>(base(orderId), signal)).data
}

export async function previewBatch(orderId: number, payload: BatchPayload, signal?: AbortSignal) {
  return (await postJson<{ data: BatchPreview }>(`${base(orderId)}/batches?dry_run=1`, payload, signal)).data
}

export async function registerBatch(orderId: number, payload: BatchPayload & { idempotency_key: string }) {
  return (await postJson<{ data: StructureProgress }>(`${base(orderId)}/batches`, payload)).data
}

export async function annulBatch(orderId: number, batchId: number, payload: { motivo: string; idempotency_key: string }) {
  return (await postJson<{ data: StructureProgress }>(`${base(orderId)}/batches/${batchId}/annul`, payload)).data
}

/**
 * «T01, T02, T03, T05» → «T01–T03, T05». Sólo une códigos con el mismo
 * prefijo y ancho numérico consecutivos; el resto se deja tal cual.
 */
export function formatCodes(codes: string[]): string {
  const parts: string[] = []
  let start: string | null = null
  let previous: { prefix: string; number: number; width: number } | null = null
  let last: string | null = null
  const parse = (code: string) => {
    const match = /^(.*?)(\d+)$/.exec(code)
    return match ? { prefix: match[1], number: Number(match[2]), width: match[2].length } : null
  }
  const flush = () => {
    if (start === null) return
    parts.push(start === last ? start : `${start}–${last}`)
  }
  for (const code of codes) {
    const current = parse(code)
    const follows = current && previous && current.prefix === previous.prefix
      && current.width === previous.width && current.number === previous.number + 1
    if (!follows) {
      flush()
      start = code
    }
    last = code
    previous = current
  }
  flush()
  return parts.join(', ')
}

export function newIdempotencyKey() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `lote-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}
