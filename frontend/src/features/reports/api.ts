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

/**
 * Procesos que la OT realmente recorre, en el orden de su ruta.
 *
 * Es el mismo alcance que usa el plan por proceso: sale del Packing List
 * confirmado de la OT, no de una lista fija. Una OT que no pasa por Arenado no
 * tiene por qué mostrar esa pestaña en el reporte fotográfico.
 */
export async function getOrderProcessScope(orderId: number, signal?: AbortSignal) {
  const response = await getJson<{ data: { items: OrderScopeProcess[] } }>(
    `/api/v1/production/orders/${orderId}/process-plan`, signal,
  )
  return response.data.items || []
}

// The photographic report is a real operational OT capability. These routes
// are its current backend contract; visibility is not coupled to the separate
// commercial reports screen or to its reports.generate presentation gate.
//   GET  /reporte/api/fotos/<ot_id>
//   POST /api/v1/production/orders/<id>/photo-report
// The listing endpoint is a legacy route with its own {success, error} envelope,
// so it is read here instead of through the /api/v1 helpers.

export interface OtPhoto {
  id: string
  nombre: string
  /** Miniatura para la galería. */
  thumbnail: string | null
  /**
   * La misma fotografía en grande. Es la fuente del editor: recortar sobre la
   * miniatura y ampliar el trozo es lo que salía pixelado.
   */
  imagen?: string | null
}

export interface PhotoReportSelection {
  process_name: string
  image_id: string
  image_label: string
  /**
   * Derivado temporal de la fotografía: recorte/rotación de una imagen de
   * Drive, o una fotografía elegida del equipo (`image_id` con prefijo
   * `local_`). Viaja sólo dentro de esta petición; el backend la decodifica en
   * memoria (`_decode_client_image`) y nunca la guarda.
   */
  data_uri?: string
}

export interface PhotoReportResult {
  html_report: string
  image_count: number
  generated_at: string
}

/** Backend limit: controllers/reporte_fotografico_controller.MAX_REPORT_IMAGES */
export const MAX_REPORT_IMAGES = 40

/** Límites del backend para la cabecera del documento:
 *  `MAX_REPORT_TEXT_LENGTH` y `_MAX_REPORT_DATE_LENGTH`. */
export const MAX_STRUCTURE_LENGTH = 500
export const MAX_DATE_LENGTH = 20

/**
 * Plantillas del documento. «Por proceso» es el formato de siempre; las dos de
 * avance las eligió el dueño en el muestrario (formato controlado y mosaico).
 */
export type PhotoReportTemplate = 'proceso' | 'avance_formato' | 'avance_mosaico'
export const PHOTO_REPORT_TEMPLATES: ReadonlyArray<{ id: PhotoReportTemplate; label: string; family: string; hint: string }> = [
  { id: 'proceso', label: 'Reporte fotográfico por proceso', family: 'Reporte general', hint: 'El formato de siempre: tres fotos por fila y una barra con el nombre de cada proceso.' },
  { id: 'avance_formato', label: 'Avance de producción · Formato controlado', family: 'Avance de producción', hint: 'Todo en cuadrícula, como un formato de calidad. Cada foto lleva su rótulo.' },
  { id: 'avance_mosaico', label: 'Avance de producción · Mosaico', family: 'Avance de producción', hint: 'Título en la cabecera. En cada proceso la primera foto va en grande y las demás al costado.' },
]

/**
 * Datos de control que imprime cada plantilla. Sólo para la vista previa: el
 * documento real lo arma el servidor (services/photo_report_builder.py), que
 * es donde se cambian.
 */
export const TEMPLATE_CONTROL: Record<PhotoReportTemplate, { title: string; code: string; version: string; date: string; processLabel: string }> = {
  proceso: { title: 'REPORTE FOTOGRÁFICO DE FABRICACIÓN', code: 'TSM-PR-FOR-01', version: '02', date: '26/05/2026', processLabel: 'REPORTE DE PROCESOS' },
  avance_formato: { title: 'AVANCE FOTOGRÁFICO DE PRODUCCIÓN', code: 'TSM-PR-FOR-02', version: '01', date: '27/09/2026', processLabel: 'AVANCE DE PRODUCCIÓN' },
  avance_mosaico: { title: 'AVANCE FOTOGRÁFICO DE PRODUCCIÓN', code: 'TSM-PR-FOR-03', version: '01', date: '27/09/2026', processLabel: 'AVANCE DE PRODUCCIÓN' },
}

/** Lo que se escribe sobre un proceso: un párrafo, no un informe. */
export const MAX_DESCRIPTION_LENGTH = 600
export const MAX_SITE_LENGTH = 150

/**
 * Fotografías que el reporte puede usar.
 *
 * Por defecto responde con lo publicado en el seguimiento de la OT, que es
 * inmediato. `sync` es «Recargar Drive»: pide recorrer la carpeta de la OT
 * para traer también lo que se subió a Drive sin pasar por TSM Core.
 */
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
