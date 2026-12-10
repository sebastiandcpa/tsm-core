import { getJson, postJson, ApiClientError } from '../../shared/api/client'
import type { AuthContext, ApiErrorBody } from '../../shared/types'

type PrefetchWindow = Window & { __tsmSession?: Promise<Response> }

/** La consulta que index.html dejó en marcha; sólo sirve una vez. */
function takePrefetchedSession(): Promise<Response> | undefined {
  if (typeof window === 'undefined') return undefined
  const holder = window as PrefetchWindow
  const pending = holder.__tsmSession
  holder.__tsmSession = undefined
  return pending
}

async function readPrefetchedSession(pending: Promise<Response>): Promise<AuthContext | null> {
  try {
    const response = await pending
    if (!response.ok || !(response.headers.get('content-type') || '').includes('application/json')) return null
    const body = await response.json() as { data?: AuthContext }
    return body?.data && typeof body.data.authenticated === 'boolean' ? body.data : null
  } catch {
    return null
  }
}

export async function getCurrentSession(signal?: AbortSignal): Promise<AuthContext> {
  const pending = takePrefetchedSession()
  if (pending) {
    const early = await readPrefetchedSession(pending)
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    if (early) return early
  }
  const response = await getJson<{ data: AuthContext }>('/api/v1/auth/me', signal)
  return response.data
}

/** POST sin sesión abierta: conserva los detalles de bloqueo del error. */
async function postAuthStep(path: string, payload: unknown): Promise<AuthContext> {
  const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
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

export function loginUser(username: string, password: string): Promise<AuthContext> {
  return postAuthStep('/api/v1/auth/login', { username, password })
}

/** Segundo paso del ingreso: el código de la aplicación autenticadora. */
export function verifyMfaCode(code: string): Promise<AuthContext> {
  return postAuthStep('/api/v1/auth/mfa/verify', { code })
}

export interface MfaStatus {
  /** Falso mientras la base no tenga la migración del segundo factor. */
  available?: boolean
  enabled: boolean
  required: boolean
  confirmed_at: string | null
}

export interface MfaSetup {
  secret: string
  otpauth_uri: string
}

export async function getMfaStatus(signal?: AbortSignal): Promise<MfaStatus> {
  return (await getJson<{ data: MfaStatus }>('/api/v1/auth/mfa', signal)).data
}

export async function startMfaSetup(): Promise<MfaSetup> {
  return (await postJson<{ data: MfaSetup }>('/api/v1/auth/mfa/setup', {})).data
}

export async function confirmMfaSetup(code: string): Promise<void> {
  await postJson<{ data: { enabled: boolean } }>('/api/v1/auth/mfa/confirm', { code })
}

export async function disableMfa(password: string, code: string): Promise<void> {
  await postJson<{ data: { enabled: boolean } }>('/api/v1/auth/mfa/disable', { password, code })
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

/** Si el servidor puede enviar un código al correo (si no, la solicitud va al administrador). */
export async function getResetCodeAvailability(): Promise<boolean> {
  try {
    const response = await getJson<{ data: { available: boolean } }>('/api/v1/auth/password-reset-code')
    return response.data.available === true
  } catch {
    return false
  }
}

export async function requestResetCode(username: string): Promise<string> {
  const response = await postJson<{ data: { message: string } }>('/api/v1/auth/password-reset-code', { username })
  return response.data.message
}

export async function resetPasswordWithCode(
  username: string,
  code: string,
  password: string,
  passwordConfirmation: string,
): Promise<void> {
  await postJson<{ data: { success: boolean } }>('/api/v1/auth/password-reset-code/confirm', {
    username, code, password, password_confirmation: passwordConfirmation,
  })
}
