import { postJson } from '../../shared/api/client'
import type { PhotoReportResult } from './api'
import type { PhotoReportTarget } from './usePhotoReportDraft'
import { clampCrop, type PhotoEdit } from './photoEditing'

export const CONTROL_REPORTS = [
  { id: 'weekly', label: 'Reporte semanal de avance', hint: 'Resumen del período, avance general, actividades y fotos de apoyo.' },
  { id: 'evidence', label: 'Evidencia fotográfica', hint: 'Dos fotos en la primera página y cuatro en las siguientes, con su explicación.' },
  { id: 'manufacturing', label: 'Estado de fabricación', hint: 'Avance del lote y situación de los grupos de componentes.' },
  { id: 'logistics', label: 'Estado logístico', hint: 'Disponibilidad de materiales y detalle del packing list de Producción.' },
] as const
export type ControlReportKind = typeof CONTROL_REPORTS[number]['id']
export type WrittenReportKind = 'progress' | 'production' | ControlReportKind
export const isControlReport = (kind: WrittenReportKind): kind is ControlReportKind => CONTROL_REPORTS.some(item => item.id === kind)
export const hasReportPhotos = (kind: WrittenReportKind) => kind === 'progress' || kind === 'weekly' || kind === 'evidence'
export const SUPPLY_STATES = ['Por confirmar', 'Disponible', 'Parcial', 'Pendiente', 'No aplica'] as const
export interface ReportComponent { mark: string; quantity: string; detail: string; profile: string; status: typeof SUPPLY_STATES[number] }
export const PROGRESS_TEMPLATES = [
  { id: 'avance_fichas', label: 'Fichas enmarcadas', hint: 'Una ficha por foto, con número, imagen y explicación.' },
  { id: 'avance_control', label: 'Formato de control', hint: 'Registro continuo con fotografía y descripción en columnas.' },
  { id: 'avance_dossier', label: 'Dossier de campo', hint: 'Paneles de dos fotos con sus explicaciones al lado.' },
] as const
export type ProgressTemplate = typeof PROGRESS_TEMPLATES[number]['id']
export interface WrittenPhoto { id: string; name: string; title: string; description: string; dataUri?: string; editedDataUri?: string; edit?: PhotoEdit }
export interface ReportActivity { item: string; detail: string; status: string }
export interface WrittenReport {
  client: string; order: string; structure: string; period: string; date: string; subject: string
  summary: string; pending: string; next: string; notes: string
  preparedBy: string; validatedBy: string; showPreparedBy: boolean; showValidatedBy: boolean
  template: ProgressTemplate; photos: WrittenPhoto[]; activities: ReportActivity[]
  lot: string; progressPercent: string; cropBottom: number; photoContext: string
  scope: string; criteria: string; packingName: string; components: ReportComponent[]
}
export const WRITTEN_LIMITS = {
  client: 200, order: 50, structure: 500, period: 100, date: 20, subject: 500,
  summary: 2000, pending: 2000, next: 2000, notes: 3000, preparedBy: 150, validatedBy: 150,
  lot: 150, progressPercent: 10, photoContext: 1000, scope: 2000, criteria: 2000, packingName: 200,
} as const
export type WrittenTextField = keyof typeof WRITTEN_LIMITS
export const writtenDraftKey = (id: number, kind: WrittenReportKind) => `tsm.informe.${kind}.v1.${id}`
export function newWrittenReport(order: PhotoReportTarget): WrittenReport {
  return {
    client: (order.client || '').slice(0, 200), order: order.number.slice(0, 50),
    structure: (order.description || '').slice(0, 500), period: '',
    date: new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima' }).format(new Date()), subject: '',
    summary: '', pending: '', next: '', notes: '', preparedBy: '', validatedBy: '',
    showPreparedBy: true, showValidatedBy: true, template: 'avance_fichas', photos: [], activities: [],
    lot: '', progressPercent: '', cropBottom: 12, photoContext: '', scope: '', criteria: '', packingName: '', components: [],
  }
}
const safeText = (value: unknown, limit: number) => typeof value === 'string' ? value.slice(0, limit) : ''
export function restoreWrittenReport(raw: string | null, order: PhotoReportTarget): WrittenReport {
  const initial = newWrittenReport(order)
  if (!raw) return initial
  try {
    const stored = JSON.parse(raw)
    if (stored?.version !== 1 || !stored.report || typeof stored.report !== 'object') return initial
    const report = stored.report
    for (const key of Object.keys(WRITTEN_LIMITS) as WrittenTextField[]) {
      if (typeof report[key] === 'string') initial[key] = safeText(report[key], WRITTEN_LIMITS[key])
    }
    for (const key of ['showPreparedBy', 'showValidatedBy'] as const) {
      if (typeof report[key] === 'boolean') initial[key] = report[key]
    }
    if (PROGRESS_TEMPLATES.some((t) => t.id === report.template)) initial.template = report.template
    const seen = new Set<string>()
    let locals = 0
    initial.photos = (Array.isArray(report.photos) ? report.photos : []).slice(0, 40).flatMap((p: unknown) => {
      if (!p || typeof p !== 'object') return []
      const photo = p as Record<string, unknown>
      if (typeof photo.id !== 'string' || !photo.id || photo.id.length > 200 || seen.has(photo.id)) return []
      const dataUri = typeof photo.dataUri === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo.dataUri) && photo.dataUri.length <= 17_000_000 ? photo.dataUri : undefined
      const editedDataUri = typeof photo.editedDataUri === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo.editedDataUri) && photo.editedDataUri.length <= 17_000_000 ? photo.editedDataUri : undefined
      let edit: PhotoEdit | undefined
      if (editedDataUri && photo.edit && typeof photo.edit === 'object') {
        const saved = photo.edit as Record<string, unknown>
        if ([0, 90, 180, 270].includes(saved.rotation as number)) {
          const crop = saved.crop as Record<string, unknown> | null
          if (crop === null) edit = { rotation: saved.rotation as PhotoEdit['rotation'], crop: null }
          else if (crop && ['x', 'y', 'width', 'height'].every(key => typeof crop[key] === 'number' && Number.isFinite(crop[key]))) {
            edit = { rotation: saved.rotation as PhotoEdit['rotation'], crop: clampCrop(crop as unknown as NonNullable<PhotoEdit['crop']>) }
          }
        }
      }
      if (photo.id.startsWith('local_') && (!dataUri || ++locals > 4)) return []
      seen.add(photo.id)
      return [{ id: photo.id, name: safeText(photo.name, 100), title: safeText(photo.title, 150), description: safeText(photo.description, 600), ...(dataUri ? { dataUri } : {}), ...(editedDataUri ? { editedDataUri, edit } : {}) }]
    })
    initial.activities = (Array.isArray(report.activities) ? report.activities : []).slice(0, 40).filter((row: unknown) => row && typeof row === 'object').map((row: Record<string, unknown>) => ({ item: safeText(row.item, 150), detail: safeText(row.detail, 1000), status: safeText(row.status, 100) }))
    if (typeof report.cropBottom === 'number' && Number.isFinite(report.cropBottom) && report.cropBottom >= 0 && report.cropBottom <= 40) initial.cropBottom = report.cropBottom
    initial.components = (Array.isArray(report.components) ? report.components : []).slice(0, 1000).filter((row: unknown) => row && typeof row === 'object').map((row: Record<string, unknown>) => ({ mark: safeText(row.mark, 150), quantity: safeText(row.quantity, 30), detail: safeText(row.detail, 600), profile: safeText(row.profile, 150), status: SUPPLY_STATES.includes(row.status as ReportComponent['status']) ? row.status as ReportComponent['status'] : 'Por confirmar' }))
  } catch { /* An unreadable draft must never prevent opening an OT. */ }
  return initial
}

export function reportContent(report: WrittenReport) {
  // Local image bytes are sent only when generating, never on a preview request.
  return { ...report, photos: report.photos.map(({ id, title, description, editedDataUri }) => ({ id, title, description, ...(editedDataUri ? { prepared: true } : {}) })) }
}
export async function previewWrittenReport(id: number, kind: WrittenReportKind, report: WrittenReport, signal: AbortSignal) {
  const response = await postJson<{ data: { html_report: string } }>(`/api/v1/production/orders/${id}/report-preview`, { kind, report: reportContent(report) }, signal)
  return response.data.html_report
}
export async function generateWrittenReport(id: number, kind: WrittenReportKind, report: WrittenReport, signal?: AbortSignal) {
  const selected_images = report.photos.map((photo) => ({
    process_name: 'AVANCE', image_id: photo.id, image_label: (photo.name || photo.title || 'Fotografía').slice(0, 100),
    ...(photo.editedDataUri || photo.dataUri ? { data_uri: photo.editedDataUri || photo.dataUri } : {}),
  }))
  const endpoint = isControlReport(kind) ? `control-report/${kind}` : kind === 'progress' ? 'progress-report' : 'production-report'
  const response = await postJson<{ data: PhotoReportResult }>(`/api/v1/production/orders/${id}/${endpoint}`, {
    report: reportContent(report), ...(hasReportPhotos(kind) ? { selected_images } : {}),
  }, signal)
  return response.data
}
