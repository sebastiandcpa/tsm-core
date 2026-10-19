import { getJson, patchJson, postFormData, postJson } from '../../shared/api/client'
import type { LaborStructure } from './api'

const base = '/api/v1/production/photo-inbox'
export const PHOTO_PAGE_SIZE = 8
export function readOriginalCapture(id: number) {
  return getJson<{ data: { foto_id: number; version: number; captura: string | null; origen_captura: string } }>(`${base}/${id}/capture-details`).then(r => r.data)
}
export interface InboxPhoto {
  supports_manual_destination?: boolean
  destino_manual?: boolean
  ot_manual_id?: number | null
  proceso_manual_id?: number | null
  supports_material?: boolean
  supports_movement?: boolean
  es_material?: boolean
  ot_material_id?: number | null
  tipo_envio?: 'copia' | 'movimiento'
  original_url?: string | null
  carpeta_url?: string | null
  tramos_detalle?: { personal_id: number; inicio: string; fin: string; horas: string }[]
  estructuras?: LaborStructure[]
  id: number
  nombre: string
  captura: string | null
  origen_captura: string
  dia_carpeta: string | null
  envio_autorizado: boolean
  almacenada: boolean
  revisar_pendiente: boolean
  estado: string
  motivo: string | null
  version: number
  personal: { id: number; nombre: string }[]
  ot_id: number | null
  proceso_id?: number | null
  ot: string | null
  proceso: string | null
  packing_list_id?: number | null
  packing_list_nombre?: string | null
  foto_publicada_id: number | null
  miniatura_url: string | null
  tramos: { tramo_id: number; version: number; personal_id: number; packing_list_id?: number | null; estructuras?: LaborStructure[] }[]
}
export function listPhotos(date: string, signal?: AbortSignal, offset = 0) {
  return getJson<{ data: { fotos: InboxPhoto[]; hay_mas: boolean; total: number; next_offset: number | null } }>(`${base}?fecha=${date}&offset=${offset}`, signal).then(r => r.data)
}
export function uploadPhoto(file: File, people: number[], capture: string, key: string, day?: string) {
  const form = new FormData()
  form.append('file', file)
  form.append('personal_ids', JSON.stringify(people))
  form.append('captura', capture)
  form.append('idempotency_key', key)
  if (day) form.append('dia_carpeta', day)
  return postFormData<{ data: InboxPhoto }>(base, form).then(r => r.data)
}
export interface PhotoDay { fecha: string; total: number; listas: number; publicadas: number }
export function photoCalendar(month: string, signal?: AbortSignal) {
  return getJson<{ data: { dias: PhotoDay[] } }>(`${base}/calendar?mes=${month}`, signal).then(r => r.data.dias)
}
export interface PhotoAssignment {
  destino_manual: boolean
  ot_manual_id?: number
  proceso_manual_id?: number
}
export function identifyPhotos(photos: InboxPhoto[], people: number[], key: string, assignment?: PhotoAssignment) {
  return postJson<{ data: { fotos: InboxPhoto[] } }>(`${base}/identify`, {
    fotos: photos.map(p => ({ id: p.id, version: p.version })), personal_ids: people, idempotency_key: key, ...assignment,
  }).then(r => r.data.fotos)
}
export function sendPhotos(photos: InboxPhoto[], key: string) {
  return postJson<{ data: { fotos: InboxPhoto[] } }>(`${base}/send`, {
    fotos: photos.map(p => ({ id: p.id, version: p.version, tramos: p.tramos })), idempotency_key: key,
    tipo_envio: 'movimiento',
  }).then(r => r.data.fotos)
}
export function editPhoto(photo: InboxPhoto, people: number[], capture: string | undefined, key: string, assignment?: { es_material: boolean; ot_material_id?: number } & Partial<PhotoAssignment>) {
  return patchJson<{ data: InboxPhoto }>(`${base}/${photo.id}`, {
    personal_ids: people, ...(capture ? { captura: capture } : {}), ...assignment, version: photo.version, idempotency_key: key,
  }).then(r => r.data)
}
export function retryPhoto(id: number) {
  return postJson<{ data: InboxPhoto }>(`${base}/${id}/retry`, {}).then(r => r.data)
}

export interface PhotoDriveFolder { id: string; name: string; fecha: string; url: string }
export interface PhotoDriveStatus { enabled: boolean; supports_sync: boolean; reason: string | null; root_url: string | null; folders: PhotoDriveFolder[] }
export interface PhotoSyncResult { imported: number; existing: number; corrected?: number; backups?: number; has_more: boolean; errors: { name: string; reason: string }[]; folder_count: number }
export function photoDrive(month: string, signal?: AbortSignal) {
  return getJson<{ data: PhotoDriveStatus }>(`${base}/drive?mes=${month}`, signal).then(r => r.data)
}
export function syncPhotoDay(date: string) {
  return postJson<{ data: PhotoSyncResult }>(`${base}/drive/sync`, { fecha: date }).then(r => r.data)
}
export function createPhotoDay(date: string) {
  return postJson<{ data: PhotoDriveFolder }>(`${base}/drive/day`, { fecha: date }).then(r => r.data)
}
