import type { CurrentUser } from '../types'

/**
 * Frontend presentation policy. The backend remains authoritative, while every
 * visible control consumes the complete permission union returned by auth/me.
 */
export function hasCapability(user: CurrentUser | null, capability: string): boolean {
  return Boolean(user?.permissions.includes(capability))
}
