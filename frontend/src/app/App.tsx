import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { getCurrentSession } from '../features/auth/api'
import { ApiClientError } from '../shared/api/client'
import { ErrorBoundary } from '../shared/ui/ErrorBoundary'
import { ErrorState, LoadingState } from '../shared/ui/PageState'
import { AppShell } from './layouts/AppShell'
import { AppRoutes } from './router/AppRoutes'
import type { AuthContext } from '../shared/types'
import { LoginPage } from '../features/auth/LoginPage'
import { SessionProvider } from '../shared/session'

/** Destino por defecto tras iniciar sesión. */
const HOME_PATH = '/'

/**
 * Pantalla pública. Antes se dibujaba encima de la ruta protegida en la que el
 * usuario estaba, así que la barra del navegador seguía diciendo `/production`
 * después de cerrar sesión y, al volver a entrar, el `reload` devolvía a esa
 * misma ruta. La ruta protegida se descarta aquí: se reemplaza por la raíz sin
 * dejar entrada en el historial, de modo que Atrás tampoco la recupera.
 */
function PublicEntry({ initialMode }: { initialMode?: 'change-password' }) {
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    if (location.pathname !== HOME_PATH) navigate(HOME_PATH, { replace: true })
  }, [location.pathname, navigate])
  return (
    <LoginPage
      initialMode={initialMode}
      // Recarga completa para releer la sesión desde el servidor, y `replace`
      // para que la entrada pública no quede detrás del Dashboard.
      onLoginSuccess={() => window.location.replace(HOME_PATH)}
    />
  )
}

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
  if (!auth.authenticated || !auth.user) return <PublicEntry />
  if (auth.credential_change_required) return (
    <PublicEntry initialMode="change-password" />
  )
  return (
    <SessionProvider user={auth.user}>
      <AppShell user={auth.user}><ErrorBoundary><AppRoutes /></ErrorBoundary></AppShell>
    </SessionProvider>
  )
}
