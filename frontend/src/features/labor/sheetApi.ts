import { getJson, patchJson, postFormData } from '../../shared/api/client'

const base = '/api/v1/production/labor/sheets'
export interface SheetRow {
  ot_id: number | null
  proceso_id: number | null
  centro_costo: string | null
  hora_inicio: string | null
  hora_fin: string | null
  fin_dia_siguiente: boolean
  horas_trabajadas: string | null
  tipo_hora: string | null
  nota: string | null
}
export interface SheetDraft {
  personal_id: number | null
  codigo_trabajador: string | null
  nombre_escrito: string | null
  fecha_escrita: string | null
  observaciones: string | null
  filas: SheetRow[]
}
export interface LaborSheet {
  id: number
  fecha_trabajo: string
  nombre: string
  estado: 'RECIBIDA' | 'BORRADOR' | 'CON_OBSERVACIONES'
  version: number
  origen: string
  remitente_id: number | null
  borrador: Partial<SheetDraft>
  observaciones: string[]
  original_url: string
}
export interface SheetRevision {
  version: number
  actor_id: number | null
  motivo: string
  fecha_creacion: string
}
export function listSheets(date: string, offset = 0, signal?: AbortSignal) {
  return getJson<{ data: { hojas: LaborSheet[]; total: number; next_offset: number | null } }>(
    `${base}?fecha=${encodeURIComponent(date)}&offset=${offset}`, signal).then(r => r.data)
}
export function uploadSheet(file: File, date: string) {
  const form = new FormData()
  form.append('file', file)
  form.append('fecha_trabajo', date)
  return postFormData<{ data: LaborSheet; duplicada: boolean }>(base, form)
}
export function saveSheet(sheet: LaborSheet, draft: SheetDraft, reason: string) {
  return patchJson<{ data: LaborSheet }>(`${base}/${sheet.id}`, {
    version: sheet.version, motivo: reason, borrador: draft,
  }).then(r => r.data)
}
export function sheetRevisions(id: number) {
  return getJson<{ data: SheetRevision[] }>(`${base}/${id}/revisions`).then(r => r.data)
}
export function originalSheetUrl(sheet: LaborSheet) {
  return `${(import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')}${sheet.original_url}`
}
