import { deleteJson, getJson, postJson, putJson } from '../../shared/api/client'

export interface UserData {
  id: number
  nombre: string
  username: string
  roles: string[]
  activo: boolean
  ultimo_acceso: string | null
  presencia?: UserPresence
  /** Correo para recuperar la contraseña; null si no tiene. */
  email?: string | null
}

export type PresenceState = 'activo' | 'inactivo' | 'desconectado'

export interface UserPresence {
  estado: PresenceState
  desde: string | null
}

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

export async function createUser(payload: { nombre: string; username: string; email?: string; password?: string; roles: string[] }, signal?: AbortSignal) {
  return postJson<{ data: UserData }>('/api/v1/users', payload, signal)
}

export async function updateUser(id: number, payload: { nombre: string; username: string; email?: string; activo: boolean; roles: string[]; password?: string }, signal?: AbortSignal) {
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
