import { deleteJson, getJson, postJson, putJson } from '../../shared/api/client'

export interface UserData {
  id: number
  nombre: string
  username: string
  roles: string[]
  activo: boolean
  /**
   * Último inicio de sesión de la cuenta, en UTC, o `null` si nunca entró.
   * Lo sirve sólo `GET /api/v1/users`, que exige `users.manage`. No indica que
   * el usuario esté conectado ahora: eso sería otro dato.
   */
  ultimo_acceso: string | null
  /**
   * Presencia calculada por el servidor a partir del pulso del SPA:
   * `activo` = usó el sistema en los últimos 5 min; `inactivo` = la pestaña
   * sigue abierta pero nadie la toca (desde = última interacción);
   * `desconectado` = sin pulso (desde = última señal o cierre de sesión).
   * Opcional para tolerar un backend anterior al despliegue.
   */
  presencia?: UserPresence
}

export type PresenceState = 'activo' | 'inactivo' | 'desconectado'

export interface UserPresence {
  estado: PresenceState
  desde: string | null
}

// Keys mirror controllers/api_v1_controller.users_collection() exactly.
export interface SettingsStats {
  total: number
  active: number
  admins: number
  office: number
  plant: number
}

export interface RoleOption {
  clave: string
  nombre: string
}

export interface UsersResponse {
  data: {
    users: UserData[]
    roles: RoleOption[]
    stats: SettingsStats
  }
}

export interface PasswordResetRequest {
  id: number
  user_id: number
  username: string
  requested_at: string
}

export async function getUsers(signal?: AbortSignal) {
  return getJson<UsersResponse>('/api/v1/users', signal)
}

export async function createUser(payload: { nombre: string; username: string; password?: string; roles: string[] }, signal?: AbortSignal) {
  return postJson<{ data: UserData }>('/api/v1/users', payload, signal)
}

export async function updateUser(id: number, payload: { nombre: string; username: string; activo: boolean; roles: string[]; password?: string }, signal?: AbortSignal) {
  return putJson<{ data: UserData }>(`/api/v1/users/${id}`, payload, signal)
}

export interface UserDeletionPreview {
  id: number
  username: string
  nombre: string
  deletable: boolean
  is_self: boolean
  reference_count: number
  references: Record<string, number>
}

export async function getUserDeletionPreview(id: number, signal?: AbortSignal) {
  return getJson<{ data: UserDeletionPreview }>(`/api/v1/users/${id}/deletion-preview`, signal)
}

/** Erases the account outright. Deactivation is the other, reversible path. */
export async function deleteUser(id: number) {
  return deleteJson<{ data: { id: number; username: string; deleted: boolean } }>(`/api/v1/users/${id}`)
}

export async function getPasswordResetRequests(signal?: AbortSignal) {
  return getJson<{ data: { requests: PasswordResetRequest[] } }>('/api/v1/auth/password-reset-requests', signal)
}

export async function completePasswordReset(id: number, password: string, passwordConfirmation: string) {
  return postJson<{ data: { success: boolean } }>(`/api/v1/auth/password-reset-requests/${id}/complete`, {
    password,
    password_confirmation: passwordConfirmation,
  })
}
