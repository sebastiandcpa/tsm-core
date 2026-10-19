import { ApiClientError, getJson, postJson } from '../../shared/api/client'

export interface ReportOrder {
  id: number
  number: string
  client: string
  description: string
  status: string
}

export interface ReportsOrdersResponse {
  data: ReportOrder[]
}

export async function getReportsOrders(signal?: AbortSignal) {
  return getJson<ReportsOrdersResponse>('/api/v1/reports/orders', signal)
}

export interface OrderScopeProcess {
  process_id: number
  code: string
  name: string
  order: number
}

export async function getOrderProcessScope(orderId: number, signal?: AbortSignal) {
  const response = await getJson<{ data: { items: OrderScopeProcess[] } }>(
    `/api/v1/production/orders/${orderId}/process-plan`, signal,
  )
  return response.data.items || []
}


export interface OtPhoto {
  id: string
  nombre: string
  thumbnail: string | null
  imagen?: string | null
}

export interface PhotoReportSelection {
  process_name: string
  image_id: string
  image_label: string
  data_uri?: string
}

export interface PhotoReportResult {
  html_report: string
  image_count: number
  generated_at: string
}

export const MAX_REPORT_IMAGES = 40

export const MAX_STRUCTURE_LENGTH = 500
export const MAX_DATE_LENGTH = 20
export const MAX_CLIENT_LENGTH = 200
export const MAX_ORDER_NUMBER_LENGTH = 50
export const MAX_PROCESS_LABEL_LENGTH = 100

export type PhotoReportTemplate = 'proceso' | 'avance_formato' | 'avance_mosaico'
export const PHOTO_REPORT_TEMPLATES: ReadonlyArray<{ id: PhotoReportTemplate; label: string; family: string; hint: string }> = [
  { id: 'proceso', label: 'Reporte fotográfico por proceso', family: 'Reporte general', hint: 'Tres fotos por fila, agrupadas bajo el nombre de cada proceso.' },
  { id: 'avance_formato', label: 'Avance de producción · Formato controlado', family: 'Avance de producción', hint: 'Cuadrícula con datos del proyecto y rótulos individuales para cada fotografía.' },
  { id: 'avance_mosaico', label: 'Avance de producción · Mosaico', family: 'Avance de producción', hint: 'Destaca la primera foto de cada proceso y acompáñala con dos vistas de apoyo.' },
]

export const TEMPLATE_CONTROL: Record<PhotoReportTemplate, { title: string; code: string; version: string; date: string; processLabel: string }> = {
  proceso: { title: 'REPORTE FOTOGRÁFICO DE FABRICACIÓN', code: 'TSM-PR-FOR-01', version: '02', date: '26/05/2026', processLabel: 'REPORTE DE PROCESOS' },
  avance_formato: { title: 'AVANCE FOTOGRÁFICO DE PRODUCCIÓN', code: 'TSM-PR-FOR-02', version: '01', date: '27/09/2026', processLabel: 'AVANCE DE PRODUCCIÓN' },
  avance_mosaico: { title: 'AVANCE FOTOGRÁFICO DE PRODUCCIÓN', code: 'TSM-PR-FOR-03', version: '01', date: '27/09/2026', processLabel: 'AVANCE DE PRODUCCIÓN' },
}

export const MAX_DESCRIPTION_LENGTH = 600
export const MAX_SITE_LENGTH = 150

export async function getOrderPhotos(
  orderId: number,
  signal?: AbortSignal,
  options: { sync?: boolean } = {},
): Promise<OtPhoto[]> {
  const query = options.sync ? '?sync=1' : ''
  let response: Response
  try {
    response = await fetch(`/reporte/api/fotos/${orderId}${query}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiClientError('NETWORK_ERROR', 'No fue posible conectar con TSM Core.', 0)
  }

  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json')
    ? (await response.json()) as { success?: boolean; error?: string; fotos?: OtPhoto[] }
    : null

  if (!response.ok || body?.success === false) {
    throw new ApiClientError(
      'PHOTO_LIST_FAILED',
      body?.error || 'No se pudieron consultar las fotografías de la OT.',
      response.status,
    )
  }
  return body?.fotos || []
}

export async function generatePhotoReport(
  orderId: number,
  payload: {
    selected_images: PhotoReportSelection[]
    structure_custom?: string
    date_custom?: string
    site_custom?: string
    client_custom?: string
    order_number_custom?: string
    process_custom?: string
    process_descriptions?: Record<string, string>
    template?: PhotoReportTemplate
  },
  signal?: AbortSignal,
): Promise<PhotoReportResult> {
  const response = await postJson<{ data: PhotoReportResult }>(
    `/api/v1/production/orders/${orderId}/photo-report`,
    payload,
    signal,
  )
  return response.data
}
