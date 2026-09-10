import { useEffect, useState } from 'react'
import { getCurrentSession } from '../features/auth/api'
import { ApiClientError } from '../shared/api/client'
import { ErrorBoundary } from '../shared/ui/ErrorBoundary'
import { ErrorState, LoadingState } from '../shared/ui/PageState'
import { AppShell } from './layouts/AppShell'
import { AppRoutes } from './router/AppRoutes'
import type { AuthContext } from '../shared/types'
import { LoginPage } from '../features/auth/LoginPage'
import { SessionProvider } from '../shared/session'

export default function App() {
  const [auth, setAuth] = useState<AuthContext | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  useEffect(() => {
    const controller = new AbortController(); setError(null)
    getCurrentSession(controller.signal).then(setAuth).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      setError(reason instanceof ApiClientError ? reason.message : 'No se pudo validar la sesión.')
    })
    return () => controller.abort()
  }, [reloadKey])

  if (error) return <div className="standalone-state"><ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} /></div>
  if (!auth) return <div className="standalone-state"><LoadingState label="Validando sesión" /></div>
  if (!auth.authenticated || !auth.user) return (
    <LoginPage onLoginSuccess={() => window.location.reload()} />
  )
  if (auth.credential_change_required) return (
    <LoginPage initialMode="change-password" onLoginSuccess={() => window.location.reload()} />
  )
  return (
    <SessionProvider user={auth.user}>
      <AppShell user={auth.user}><ErrorBoundary><AppRoutes /></ErrorBoundary></AppShell>
    </SessionProvider>
  )
}
