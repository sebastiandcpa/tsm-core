import { getJson } from './client'
import type { AuthContext } from '../types/api'

export async function getCurrentSession(signal?: AbortSignal): Promise<AuthContext> {
  const response = await getJson<{ data: AuthContext }>('/api/v1/auth/me', signal)
  return response.data
}
