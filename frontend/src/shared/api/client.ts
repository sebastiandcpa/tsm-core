import type { ApiErrorBody } from '../types'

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

  constructor(code: string, message: string, status: number, details: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApiClientError'
    this.code = code
    this.status = status
    this.details = details
  }
}

export async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiClientError(
      'NETWORK_ERROR',
      'No fue posible conectar con TSM Core.',
      0,
    )
  }

  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json')
    ? (await response.json()) as unknown
    : null

  if (!response.ok) {
    const apiError = apiFailure(body)
    throw new ApiClientError(
      apiError.code,
      apiError.message,
      response.status,
    )
  }

  return body as T
}

export async function postJson<T>(path: string, payload: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: mutationHeaders({ Accept: 'application/json', 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiClientError(
      'NETWORK_ERROR',
      'No fue posible conectar con TSM Core.',
      0,
    )
  }

  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json')
    ? (await response.json()) as unknown
    : null

  if (!response.ok) {
    const apiError = apiFailure(body)
    throw new ApiClientError(
      apiError.code,
      apiError.message,
      response.status,
    )
  }

  return body as T
}

export async function putJson<T>(path: string, payload: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'PUT',
      credentials: 'include',
      headers: mutationHeaders({ Accept: 'application/json', 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiClientError(
      'NETWORK_ERROR',
      'No fue posible conectar con TSM Core.',
      0,
    )
  }

  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json')
    ? (await response.json()) as unknown
    : null

  if (!response.ok) {
    const apiError = apiFailure(body)
    throw new ApiClientError(
      apiError.code,
      apiError.message,
      response.status,
    )
  }

  return body as T
}

export async function postFormData<T>(path: string, payload: FormData, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      credentials: 'include',
      // No Content-Type: the browser must set the multipart boundary itself.
      headers: mutationHeaders({ Accept: 'application/json' }),
      body: payload,
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiClientError(
      'NETWORK_ERROR',
      'No fue posible conectar con TSM Core.',
      0,
    )
  }

  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json')
    ? (await response.json()) as unknown
    : null

  if (!response.ok) {
    const apiError = apiFailure(body)
    throw new ApiClientError(apiError.code, apiError.message, response.status)
  }

  return body as T
}

function apiFailure(body: unknown) {
  const nested = body as ApiErrorBody | null
  const flat = body as { code?: string; error?: string; message?: string } | null
  return {
    code: nested?.error?.code || flat?.code || 'UNEXPECTED_RESPONSE',
    message: nested?.error?.message || flat?.error || flat?.message || 'La solicitud no pudo completarse.',
  }
}

export async function patchJson<T>(path: string, payload: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'PATCH', credentials: 'include',
      headers: mutationHeaders({ Accept: 'application/json', 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload), signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiClientError('NETWORK_ERROR', 'No fue posible conectar con TSM Core.', 0)
  }
  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json') ? (await response.json()) as unknown : null
  if (!response.ok) {
    const apiError = apiFailure(body)
    throw new ApiClientError(apiError.code, apiError.message, response.status)
  }
  return body as T
}

export async function deleteJson<T>(path: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'DELETE', credentials: 'include', headers: mutationHeaders({ Accept: 'application/json' }),
    })
  } catch {
    throw new ApiClientError('NETWORK_ERROR', 'No fue posible conectar con TSM Core.', 0)
  }
  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json') ? await response.json() as unknown : null
  if (!response.ok) {
    const apiError = apiFailure(body)
    throw new ApiClientError(apiError.code, apiError.message, response.status)
  }
  return body as T
}
