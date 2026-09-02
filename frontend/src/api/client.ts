import type { ApiErrorBody } from '../types/api'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

export class ApiClientError extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, message: string, status: number) {
    super(message)
    this.name = 'ApiClientError'
    this.code = code
    this.status = status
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
    const apiError = body as ApiErrorBody | null
    throw new ApiClientError(
      apiError?.error?.code || 'UNEXPECTED_RESPONSE',
      apiError?.error?.message || 'La solicitud no pudo completarse.',
      response.status,
    )
  }

  return body as T
}

export function legacyUrl(path: string): string {
  const configured = (import.meta.env.VITE_LEGACY_BASE_URL || '').replace(/\/$/, '')
  if (configured) return `${configured}${path}`
  if (import.meta.env.DEV) {
    const host = window.location.hostname === 'localhost' ? 'localhost' : '127.0.0.1'
    return `http://${host}:5000${path}`
  }
  return path
}

export async function postJson<T>(path: string, payload: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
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
    const apiError = body as ApiErrorBody | null
    throw new ApiClientError(
      apiError?.error?.code || 'UNEXPECTED_RESPONSE',
      apiError?.error?.message || 'La solicitud no pudo completarse.',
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
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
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
    const apiError = body as ApiErrorBody | null
    throw new ApiClientError(
      apiError?.error?.code || 'UNEXPECTED_RESPONSE',
      apiError?.error?.message || 'La solicitud no pudo completarse.',
      response.status,
    )
  }

  return body as T
}
