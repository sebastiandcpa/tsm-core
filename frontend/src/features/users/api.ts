import { getJson, postJson, putJson } from '../../shared/api/client'

export interface UserData {
  id: number
  nombre: string
  username: string
  roles: string[]
  activo: boolean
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

export async function getUsers(signal?: AbortSignal) {
  return getJson<UsersResponse>('/api/v1/users', signal)
}

export async function createUser(payload: { nombre: string; username: string; password?: string; roles: string[] }, signal?: AbortSignal) {
  return postJson<{ data: UserData }>('/api/v1/users', payload, signal)
}

export async function updateUser(id: number, payload: { nombre: string; username: string; activo: boolean; roles: string[]; password?: string }, signal?: AbortSignal) {
  return putJson<{ data: UserData }>(`/api/v1/users/${id}`, payload, signal)
}
