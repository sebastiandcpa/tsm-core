import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ErrorBoundary } from '../shared/ui/ErrorBoundary'
import { SessionProvider } from '../shared/session'
import type { CurrentUser } from '../shared/types'
import { AppShell } from './layouts/AppShell'
import { AppRoutes } from './router/AppRoutes'
import '../styles/shell.css'
import '../styles/notifications.css'
import '../styles/data.css'
import '../styles/approved-design.css'
import '../styles/mobile-nav.css'
import '../styles/appbar-looks.css'
import '../styles/rail-looks.css'

function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>
}

export default function AuthenticatedApp({ user }: { user: CurrentUser }) {
  const [currentUser, setCurrentUser] = useState(user)
  useEffect(() => { setCurrentUser(user) }, [user])
  const updateIdentity = useCallback((display_name: string) => {
    setCurrentUser((current) => ({ ...current, display_name }))
  }, [])
  return (
    <SessionProvider user={currentUser} onIdentityChange={updateIdentity}>
      <AppShell user={currentUser}><RouteErrorBoundary><AppRoutes /></RouteErrorBoundary></AppShell>
    </SessionProvider>
  )
}
