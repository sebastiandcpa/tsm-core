import { getJson, postJson } from '../../shared/api/client'
import type { PhotoEdit } from './photoEditing'

export type GeneralReportKind = 'daily' | 'period'
export const GENERAL_TEMPLATES = { daily: 'Parte diario de producción', period: 'Informe de avance de producción' }
export interface GeneralOrder { id: number; number: string; project: string; hasActivity: boolean }
export interface GeneralActivity {
  id: string; orderId: number; date: string; project?: string; process: string
  work: string; status: string; observations: string; dateBasis: 'work' | 'registration' | 'manual'; origin?: string
}
export interface GeneralPhoto {
  id: string; imageId?: string; orderId: number; date: string; project?: string; process: string; processOrder?: number
  name: string; title: string; description: string; hidden: boolean; source: string; origin?: string
  dataUri?: string; editedDataUri?: string; edit?: PhotoEdit
}
export interface GeneralReport {
  kind: GeneralReportKind; start: string; end: string; scope: 'all' | 'selected'; orderIds: number[]
  title: string; summary: string; notes: string; preparedBy: string; example: boolean
  activities: GeneralActivity[]; photos: GeneralPhoto[]
}
export interface GeneralSource { orders: GeneralOrder[]; activities: GeneralActivity[]; photos: GeneralPhoto[]; notices: string[]; example?: boolean }
export interface GeneralDraft { id: string; userId: number; report: GeneralReport; orders: GeneralOrder[]; gallery: GeneralPhoto[]; updatedAt: string }
export function normalizeGeneralReportTitle(report: GeneralReport): GeneralReport {
  return report.kind === 'period' && report.title === 'Informe de producción por período'
    ? { ...report, title: GENERAL_TEMPLATES.period } : report
}
export function newGeneralReport(): GeneralReport {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date())
  return { kind: 'period', start: today, end: today, scope: 'all', orderIds: [], title: GENERAL_TEMPLATES.period,
    summary: '', notes: '', preparedBy: '', example: false, activities: [], photos: [] }
}
export function filterError(report: Pick<GeneralReport, 'kind' | 'start' | 'end' | 'scope' | 'orderIds'>) {
  if (![report.start, report.end].every(value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value)) return 'Selecciona ambas fechas válidas.'
  if (report.end < report.start) return 'La fecha final debe ser igual o posterior a la inicial.'
  if (Date.parse(report.end) - Date.parse(report.start) > 366 * 86400000) return 'El período admite hasta 367 días.'
  if (report.kind === 'daily' && report.start !== report.end) return 'El parte diario corresponde a un solo día.'
  if (report.scope === 'selected' && !report.orderIds.length) return 'Selecciona al menos una OT.'
  return null
}
export async function loadGeneralSource(report: GeneralReport, signal?: AbortSignal) {
  const params = new URLSearchParams({ start: report.start, end: report.end })
  if (report.scope === 'selected') report.orderIds.forEach(id => params.append('order_id', String(id)))
  return (await getJson<{ data: GeneralSource }>(`/api/v1/production/general-reports/source?${params}`, signal)).data
}
export function mergeGeneralSource(report: GeneralReport, source: GeneralSource): GeneralReport {
  const inScope = (row: { date: string; orderId: number }) => row.date >= report.start && row.date <= report.end && (report.scope === 'all' || report.orderIds.includes(row.orderId))
  const previous = new Map(report.activities.map(row => [row.id, row]))
  const imported = source.activities.filter(inScope).map(row => {
    const edited = previous.get(row.id)
    return edited && inScope(edited) ? edited : row
  })
  const manual = report.activities.filter(row => row.origin === 'manual' && inScope(row))
  return normalizeGeneralReportTitle({ ...report, example: source.example === true, activities: [...imported, ...manual], photos: report.photos.filter(inScope) })
}
export function generalReportContent(report: GeneralReport) {
  return { ...normalizeGeneralReportTitle(report), photos: report.photos.map(({ dataUri: _a, editedDataUri: _b, source: _c, edit: _d, ...photo }) => photo) }
}
export async function previewGeneralReport(report: GeneralReport, signal?: AbortSignal) {
  return (await postJson<{ data: { html_report: string } }>('/api/v1/production/general-reports/preview', { report: generalReportContent(report) }, signal)).data.html_report
}
export async function generateGeneralReport(report: GeneralReport, signal?: AbortSignal) {
  const images = Object.fromEntries(report.photos.filter(p => !p.hidden && (p.editedDataUri || p.dataUri)).map(p => [p.id, p.editedDataUri || p.dataUri]))
  return (await postJson<{ data: { html_report: string } }>('/api/v1/production/general-reports/generate', { report: generalReportContent(report), images }, signal)).data
}
export const generalPhotoSource = (photo: GeneralPhoto) => photo.editedDataUri || photo.dataUri || photo.source

// IndexedDB keeps image copies out of localStorage's small text quota. Each
// user reads only their own drafts; no image is written back to Production.
async function draftDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('tsm.general-production-reports.v1', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('No se pudo abrir el guardado local. Comprueba el almacenamiento del navegador.'))
  })
}
export async function saveGeneralDraft(draft: GeneralDraft) {
  const database = await draftDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction('drafts', 'readwrite')
      tx.objectStore('drafts').put(draft)
      tx.oncomplete = () => resolve()
      tx.onerror = tx.onabort = () => reject(new Error('No se pudo guardar el borrador. Libera espacio y vuelve a guardar antes de salir.'))
    })
  } finally { database.close() }
}
export async function listGeneralDrafts(userId: number): Promise<GeneralDraft[]> {
  const database = await draftDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction('drafts').objectStore('drafts').getAll()
      request.onsuccess = () => resolve((request.result as GeneralDraft[]).filter(d => d.userId === userId).map(d => ({ ...d, report: normalizeGeneralReportTitle(d.report) })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
      request.onerror = () => reject(new Error('No se pudieron recuperar los borradores de este equipo.'))
    })
  } finally { database.close() }
}
