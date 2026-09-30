import type { NotificationLink } from './types'

/**
 * La ruta interna de un aviso. `section` viaja como `?section=` para que la
 * OT abra la pestaña correspondiente; un documento de «Otros» añade su
 * categoría. Sólo se aceptan rutas propias: nada que empiece por `//` ni
 * por un esquema.
 */
export function notificationHref(link: NotificationLink | null, data: Record<string, unknown> = {}): string | null {
  if (!link || typeof link.path !== 'string' || !link.path.startsWith('/') || link.path.startsWith('//')) return null
  const params: string[] = []
  if (link.section) params.push(`section=${encodeURIComponent(link.section)}`)
  if (link.section === 'documents' && data.document_category === 'otros') params.push('category=otros')
  if (!params.length) return link.path
  return `${link.path}${link.path.includes('?') ? '&' : '?'}${params.join('&')}`
}

/** Nombre legible de cada fuente, para decir cuál no respondió. */
export const SOURCE_LABELS: Record<string, string> = {
  'order.fin_doc': 'Fin doc. de OT',
  'order.due_reminder': 'Vencimientos de OT',
  'order.important_message': 'Mensajes importantes',
  'order.photos': 'Fotografías',
  'order.documents.planos': 'Planos',
  'order.documents.otros': 'Otros documentos',
  'production.incident': 'Incidencias de producción',
  'production.labor_difference': 'Diferencias producción–tareo',
  'attendance.incident': 'Incidencias de asistencia',
  'attendance.inactive_mark': 'Marcaciones durante baja',
  'attendance.period_review': 'Periodos de tareo en revisión',
  'attendance.device': 'Terminales de asistencia',
  'support.report': 'Reportes de soporte',
  'support.reply': 'Respuestas a tus reportes',
}

/** Etiquetas de un mensaje importante (contrato §2.8). */
export const MESSAGE_LABELS: Record<string, string> = {
  FALTA_MATERIAL: 'Falta material',
  CALIDAD: 'Calidad',
  SEGURIDAD: 'Seguridad',
  GENERAL: 'Aviso general',
}
