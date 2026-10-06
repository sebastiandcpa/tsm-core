import type { CurrentUser } from '../types'

export function hasCapability(user: CurrentUser | null, capability: string): boolean {
  return Boolean(user?.permissions.includes(capability))
}
