import { createContext, useContext, type ReactNode } from 'react'
import type { CurrentUser } from '../types'
import { hasCapability } from './policy'

export { hasCapability } from './policy'

// Single source of the authenticated session for pages that must hide actions
// the backend would reject. Authorization itself stays server-side: this only
// avoids offering controls the user cannot use.
const SessionContext = createContext<CurrentUser | null>(null)
const IdentityUpdateContext = createContext<((name: string) => void) | null>(null)

export function SessionProvider({ user, children, onIdentityChange }: { user: CurrentUser; children: ReactNode; onIdentityChange?: (name: string) => void }) {
  return <SessionContext.Provider value={user}><IdentityUpdateContext.Provider value={onIdentityChange ?? null}>{children}</IdentityUpdateContext.Provider></SessionContext.Provider>
}

export function useIdentityUpdate() { return useContext(IdentityUpdateContext) }

export function useSession(): CurrentUser | null {
  return useContext(SessionContext)
}

export function useCan(permission: string): boolean {
  const user = useContext(SessionContext)
  return hasCapability(user, permission)
}
