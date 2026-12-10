import type { ApiErrorBody } from '../types'
import { recordRequest } from '../diagnostics'
import { forgetAll } from './memory'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

const CSRF_COOKIE_NAME = 'XSRF-TOKEN'
const CSRF_HEADER_NAME = 'X-CSRFToken'

function csrfToken(): string {
  if (typeof document === 'undefined') return ''
  const prefix = `${CSRF_COOKIE_NAME}=`
  const entry = document.cookie.split('; ').find((item) => item.startsWith(prefix))
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : ''
}

export function mutationHeaders(headers: Record<string, string> = {}): Record<string, string> {
  const token = csrfToken()
  return token ? { ...headers, [CSRF_HEADER_NAME]: token } : { ...headers }
}

export class ApiClientError extends Error {
  readonly code: string
  readonly status: number
  readonly details: Record<string, unknown>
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

export const REQUEST_TIMEOUT_MS = 130_000
export const UPLOAD_TIMEOUT_MS = 300_000

const TIMEOUT_MESSAGES: Record<string, string> = {
  GET: 'TSM Core tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.',
  MUTATION: 'TSM Core no respondió a tiempo. El cambio pudo haberse guardado: recarga y revisa antes de repetirlo.',
}

function boundedSignal(caller: AbortSignal | null | undefined, timeoutMs: number) {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const forward = () => controller.abort()
  if (caller?.aborted) controller.abort()
  else caller?.addEventListener('abort', forward, { once: true })
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(timer)
      caller?.removeEventListener('abort', forward)
    },
  }
}

function now() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

async function request<T>(method: string, path: string, init: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  const started = now()
  const bounded = boundedSignal(init.signal, timeoutMs)
  let response: Response
  let body: unknown = null
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { credentials: 'include', ...init, method, signal: bounded.signal })
    const contentType = response.headers.get('content-type') || ''
    body = contentType.includes('application/json') ? await response.json() : null
  } catch (error) {
    if (bounded.timedOut()) {
      recordRequest({ method, path, status: 0, code: 'TIMEOUT', request_id: null, duration_ms: Math.round(now() - started) })
      throw new ApiClientError('TIMEOUT', TIMEOUT_MESSAGES[method === 'GET' ? 'GET' : 'MUTATION']!, 0)
    }
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    recordRequest({ method, path, status: 0, code: 'NETWORK_ERROR', request_id: null, duration_ms: Math.round(now() - started) })
    throw new ApiClientError('NETWORK_ERROR', NETWORK_MESSAGE, 0)
  } finally {
    bounded.dispose()
  }

  const requestId = response.headers?.get?.('x-request-id') || null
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
    throw new ApiClientError(apiError.code, apiError.message, response.status, apiError.details, requestId)
  }
  // Algo se guardó (o se entró/salió): lo recordado por las pantallas puede estar viejo.
  if (method !== 'GET') forgetAll()
  return body as T
}

export function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>('GET', path, { headers: { Accept: 'application/json' }, signal })
}

export function shareJson<T>(path: string, token: string, payload?: unknown, signal?: AbortSignal): Promise<T> {
  const headers = { Accept: 'application/json', Authorization: `Bearer ${token}` }
  return payload === undefined
    ? request<T>('GET', path, { headers, credentials: 'omit', signal })
    : request<T>('POST', path, { headers: { ...headers, 'Content-Type': 'application/json' },
        credentials: 'omit', body: JSON.stringify(payload), signal })
}

export function guestOrderJson<T>(path: string, invitation: string, payload?: unknown, signal?: AbortSignal): Promise<T> {
  const headers = { Accept: 'application/json', 'X-OT-Invitation': invitation }
  return payload === undefined
    ? request<T>('GET', path, { headers, credentials: 'same-origin', cache: 'no-store', signal })
    : request<T>('POST', path, {
      headers: { ...headers, 'Content-Type': 'application/json' },
      credentials: 'same-origin', cache: 'no-store', body: JSON.stringify(payload), signal,
    })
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
    headers: mutationHeaders({ Accept: 'application/json' }),
    body: payload,
    signal,
  }, UPLOAD_TIMEOUT_MS)
}

function apiFailure(body: unknown) {
  const nested = body as ApiErrorBody | null
  const flat = body as { code?: string; error?: string; message?: string } | null
  const error = typeof nested?.error === 'object' && nested?.error !== null ? nested.error as Record<string, unknown> : {}
  const { code: _code, message: _message, ...details } = error
  return {
    code: nested?.error?.code || flat?.code || 'UNEXPECTED_RESPONSE',
    message: nested?.error?.message || flat?.error || flat?.message || 'La solicitud no pudo completarse.',
    details,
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
