import { useEffect, useState } from 'react'
import { getCurrentSession } from './api/auth'
import { ApiClientError } from './api/client'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ErrorState, LoadingState } from './components/PageState'
import { AppShell } from './layouts/AppShell'
import { AppRoutes } from './routes/AppRoutes'
import type { AuthContext } from './types/api'
import { LoginPage } from './pages/LoginPage'
import { SessionProvider } from './session'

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
  return (
    <SessionProvider user={auth.user}>
      <AppShell user={auth.user}><ErrorBoundary><AppRoutes /></ErrorBoundary></AppShell>
    </SessionProvider>
  )
}
