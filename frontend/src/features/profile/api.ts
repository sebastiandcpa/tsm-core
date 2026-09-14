import { getJson, putJson } from '../../shared/api/client'

export interface ProfileData {
  id: number
  nombre: string
  username: string
  roles: string[]
  activo: boolean
}

export interface ProfileResponse {
  data: ProfileData
}

export interface ProfileUpdateResponse {
  data: Pick<ProfileData, 'id' | 'nombre' | 'username'>
}

export async function getProfile(signal?: AbortSignal) {
  return getJson<ProfileResponse>('/api/v1/profile', signal)
}

export async function updateProfile(payload: { nombre: string; username: string }, signal?: AbortSignal) {
  return putJson<ProfileUpdateResponse>('/api/v1/profile', payload, signal)
}

export async function updatePassword(payload: { current_password?: string; new_password?: string; confirmation?: string }, signal?: AbortSignal) {
  return putJson<{ success: boolean }>('/api/v1/profile/password', payload, signal)
}
