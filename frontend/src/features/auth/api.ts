import { getJson, postJson, ApiClientError } from '../../shared/api/client'
import type { AuthContext, ApiErrorBody } from '../../shared/types'

export async function getCurrentSession(signal?: AbortSignal): Promise<AuthContext> {
  const response = await getJson<{ data: AuthContext }>('/api/v1/auth/me', signal)
  return response.data
}

export async function loginUser(username: string, password: string): Promise<AuthContext> {
  const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/api/v1/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ username, password })
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiClientError('NETWORK_ERROR', 'No fue posible conectar con TSM Core.', 0)
  }

  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json') ? (await response.json()) as unknown : null

  if (!response.ok) {
    const apiError = body as ApiErrorBody | null
    const { remaining_attempts: remainingAttempts, retry_after_seconds: retryAfterSeconds } = apiError?.error ?? {}
    throw new ApiClientError(
      apiError?.error?.code || 'UNEXPECTED_RESPONSE',
      apiError?.error?.message || 'La solicitud no pudo completarse.',
      response.status,
      { remainingAttempts, retryAfterSeconds },
    )
  }

  return (body as { data: AuthContext }).data
}

export async function logoutUser(): Promise<void> {
  const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
  await fetch(`${API_BASE_URL}/api/v1/auth/logout`, { method: 'POST', credentials: 'include' })
}

export async function requestPasswordReset(username: string): Promise<string> {
  const response = await postJson<{ data: { message: string } }>(
    '/api/v1/auth/password-reset-requests',
    { username },
  )
  return response.data.message
}

export async function changeRequiredPassword(password: string, passwordConfirmation: string): Promise<void> {
  await postJson<{ data: { success: boolean } }>(
    '/api/v1/auth/password',
    { password, password_confirmation: passwordConfirmation },
  )
}
