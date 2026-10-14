import { getJson, postJson, postFormData } from '../../shared/api/client'

const base = '/api/v1/production/labor/history'
export interface ExcelCell { valor: string | number | boolean | null; formula?: string | null; error?: string | null; sin_cache?: boolean }
export interface ExcelSheet { nombre: string; filas: number; columnas?: number; encabezado_sugerido?: number; muestra?: { fila: number; celdas: ExcelCell[] }[] }
export interface HistoryConfig { hoja: string; encabezado: number; columnas: Record<string, number>; modo_costo: 'SIN_CONFIRMAR' | 'IMPORTE' | 'TARIFA'; moneda: string | null }
export interface HistoryRow { fila: number; estado: string; origen: Record<string, string | number | null>; fecha: string | null; horas: string | null; importe: string | null; pendientes: string[]; advertencias: string[] }
export interface HistoryBatch {
  id: number; archivo_id: number; hoja: string; estado: string; version: number; configuracion: HistoryConfig;
  resumen: { filas: number; listas: number; pendientes: number; horas_origen: string; horas_listas: string; importe_origen?: string; importe_listo: string; sin_costo: number; desde: string | null; hasta: string | null };
  filas?: HistoryRow[]; total?: number; offset?: number; next_offset?: number | null;
}
export interface HistoryFile { id: number; nombre: string; tamano: number; hojas: ExcelSheet[]; lotes: HistoryBatch[] }
export const listHistoryFiles = (signal?: AbortSignal) => getJson<{ data: HistoryFile[] }>(`${base}/files`, signal).then(r => r.data)
export const getHistoryFile = (id: number) => getJson<{ data: HistoryFile }>(`${base}/files/${id}`).then(r => r.data)
export function uploadHistory(file: File) {
  const form = new FormData(); form.append('file', file)
  return postFormData<{ data: HistoryFile; duplicado: boolean }>(`${base}/files`, form)
}
export const previewHistory = (id: number, config: HistoryConfig, version?: number) => postJson<{ data: HistoryBatch }>(`${base}/files/${id}/preview`, { ...config, version }).then(r => r.data)
export const getHistoryBatch = (id: number, offset = 0, pending = false) => getJson<{ data: HistoryBatch }>(`${base}/batches/${id}?offset=${offset}&pending=${pending ? 1 : 0}`).then(r => r.data)
export const confirmHistory = (batch: HistoryBatch) => postJson<{ data: HistoryBatch }>(`${base}/batches/${batch.id}/confirm`, { version: batch.version, revisado: true }).then(r => r.data)
export const historyOriginalUrl = (id: number) => `${(import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')}${base}/files/${id}/original`
