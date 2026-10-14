import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from 'react'

interface PendingGuard {
  requestAction: (action: () => void) => void
  allowNavigation: () => void
}

interface PendingChanges {
  register: (guard: PendingGuard) => () => void
  requestAction: (action: () => void) => void
  allowNavigation: () => void
}

const PendingChangesContext = createContext<PendingChanges | null>(null)

export function PendingChangesProvider({ children }: { children: ReactNode }) {
  const guards = useRef(new Set<PendingGuard>())
  const register = useCallback((guard: PendingGuard) => {
    guards.current.add(guard)
    return () => { guards.current.delete(guard) }
  }, [])
  const requestAction = useCallback((action: () => void) => {
    const proceed = [...guards.current].reduceRight<() => void>(
      (next, guard) => () => guard.requestAction(next), action,
    )
    proceed()
  }, [])
  const allowNavigation = useCallback(() => {
    guards.current.forEach((guard) => guard.allowNavigation())
  }, [])
  const value = useMemo(() => ({ register, requestAction, allowNavigation }), [register, requestAction, allowNavigation])
  return <PendingChangesContext.Provider value={value}>{children}</PendingChangesContext.Provider>
}

export function usePendingChanges() { return useContext(PendingChangesContext) }
