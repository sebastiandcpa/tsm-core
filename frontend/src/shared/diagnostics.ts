/**
 * Memoria corta de lo que salió mal, para adjuntarla a un reporte de soporte.
 *
 * Sólo vive en el navegador y no se envía a ningún lado por sí sola: el
 * formulario de Ayuda la adjunta cuando la persona decide reportar. Guarda
 * método, ruta sin parámetros de búsqueda, estado, código, identificador de
 * la petición (`X-Request-ID`) y duración. Nunca cuerpos, formularios ni
 * cookies.
 */

export interface RequestDiagnostic {
  method: string
  path: string
  status: number
  code: string | null
  request_id: string | null
  duration_ms: number
  at: string
}

export interface UiErrorDiagnostic {
  message: string
  at: string
}

/** Una petición que tarda más que esto cuenta como lenta. */
export const SLOW_REQUEST_MS = 3000
const MAX_ENTRIES = 10

const requests: RequestDiagnostic[] = []
let lastUiError: UiErrorDiagnostic | null = null

/** `/api/v1/orders?search=x#y` → `/api/v1/orders`: la búsqueda puede ser texto de la persona. */
export function stripQuery(path: string): string {
  return path.split('?', 1)[0]!.split('#', 1)[0]!
}

/** Se guarda sólo si falló o fue lenta; lo normal no interesa. */
export function recordRequest(entry: Omit<RequestDiagnostic, 'at' | 'path'> & { path: string }) {
  const failed = entry.status === 0 || entry.status >= 400
  if (!failed && entry.duration_ms < SLOW_REQUEST_MS) return
  requests.push({ ...entry, path: stripQuery(entry.path), at: new Date().toISOString() })
  if (requests.length > MAX_ENTRIES) requests.splice(0, requests.length - MAX_ENTRIES)
}

export function recordUiError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  lastUiError = { message: message.slice(0, 300), at: new Date().toISOString() }
}

export function recentRequests(): RequestDiagnostic[] {
  return requests.map((entry) => ({ ...entry }))
}

export function lastUiErrorDiagnostic(): UiErrorDiagnostic | null {
  return lastUiError ? { ...lastUiError } : null
}

/** Sólo para pruebas. */
export function clearDiagnostics() {
  requests.splice(0, requests.length)
  lastUiError = null
}

/**
 * El build que está corriendo, leído del nombre con hash del script de
 * entrada (`/assets/index-AbC123.js` → `index-AbC123`). Sin configuración
 * extra: cada despliegue cambia el hash.
 */
export function appBuild(): string | null {
  if (typeof document === 'undefined') return null
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')
  const match = script?.src.match(/\/assets\/([^/?#]+)\.js/)
  return match ? match[1]! : null
}
