import type { ApiErrorBody } from '../types'
import { recordRequest } from '../diagnostics'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

const CSRF_COOKIE_NAME = 'XSRF-TOKEN'
const CSRF_HEADER_NAME = 'X-CSRFToken'

/**
 * Read the CSRF token Flask publishes on every safe response.
 *
 * The legacy /api/seguimiento and /api/produccion mutations stay CSRF
 * protected on purpose, so every unsafe request echoes the token back. The
 * cookie is the client half of a double-submit pair; the session cookie that
 * actually authenticates the user remains HttpOnly and is never read here.
 */
function csrfToken(): string {
  if (typeof document === 'undefined') return ''
  const prefix = `${CSRF_COOKIE_NAME}=`
  const entry = document.cookie.split('; ').find((item) => item.startsWith(prefix))
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : ''
}

/** Headers for a state-changing request: the caller's own plus the token. */
export function mutationHeaders(headers: Record<string, string> = {}): Record<string, string> {
  const token = csrfToken()
  return token ? { ...headers, [CSRF_HEADER_NAME]: token } : { ...headers }
}

export class ApiClientError extends Error {
  readonly code: string
  readonly status: number
  /** Datos numéricos opcionales del error (p. ej. intentos restantes). */
  readonly details: Record<string, unknown>
  /**
   * `X-Request-ID` de la respuesta: el mismo identificador con el que el
   * servidor registró la petición. Es el «código de referencia» que la
   * persona puede dar y el que se adjunta a un reporte de soporte.
   */
  readonly requestId: string | null

  constructor(code: string, message: string, status: number, details: Record<string, unknown> = {}, requestId: string | null = null) {
    super(message)
    this.name = 'ApiClientError'
    this.code = code
    this.status = status
    this.details = details
    this.requestId = requestId
  }
}

const NETWORK_MESSAGE = 'No fue posible conectar con TSM Core.'

function now() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

/**
 * La única forma de hablar con la API. Antes había seis copias de esto —una
 * por verbo— y ninguna leía el `X-Request-ID` que el backend ya devuelve.
 * Mide la duración y deja en la memoria de diagnóstico lo que falló o tardó.
 */
async function request<T>(method: string, path: string, init: RequestInit): Promise<T> {
  const started = now()
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, method, credentials: 'include' })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    recordRequest({ method, path, status: 0, code: 'NETWORK_ERROR', request_id: null, duration_ms: Math.round(now() - started) })
    throw new ApiClientError('NETWORK_ERROR', NETWORK_MESSAGE, 0)
  }

  const requestId = response.headers?.get?.('x-request-id') || null
  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json')
    ? (await response.json()) as unknown
    : null
  const apiError = response.ok ? null : apiFailure(body)
  recordRequest({
    method,
    path,
    status: response.status,
    code: apiError?.code ?? null,
    request_id: requestId,
    duration_ms: Math.round(now() - started),
  })

  if (apiError) {
    throw new ApiClientError(apiError.code, apiError.message, response.status, {}, requestId)
  }
  return body as T
}

export function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>('GET', path, { headers: { Accept: 'application/json' }, signal })
}

export function postJson<T>(path: string, payload: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>('POST', path, {
    headers: mutationHeaders({ Accept: 'application/json', 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
    signal,
  })
}

export function putJson<T>(path: string, payload: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>('PUT', path, {
    headers: mutationHeaders({ Accept: 'application/json', 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
    signal,
  })
}

export function postFormData<T>(path: string, payload: FormData, signal?: AbortSignal): Promise<T> {
  return request<T>('POST', path, {
    // No Content-Type: the browser must set the multipart boundary itself.
    headers: mutationHeaders({ Accept: 'application/json' }),
    body: payload,
    signal,
  })
}

function apiFailure(body: unknown) {
  const nested = body as ApiErrorBody | null
  const flat = body as { code?: string; error?: string; message?: string } | null
  return {
    code: nested?.error?.code || flat?.code || 'UNEXPECTED_RESPONSE',
    message: nested?.error?.message || flat?.error || flat?.message || 'La solicitud no pudo completarse.',
  }
}

export function patchJson<T>(path: string, payload: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>('PATCH', path, {
    headers: mutationHeaders({ Accept: 'application/json', 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
    signal,
  })
}

export function deleteJson<T>(path: string): Promise<T> {
  return request<T>('DELETE', path, { headers: mutationHeaders({ Accept: 'application/json' }) })
}
