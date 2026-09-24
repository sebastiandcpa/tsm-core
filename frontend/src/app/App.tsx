import { Suspense, lazy, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { getCurrentSession } from '../features/auth/api'
import { ApiClientError } from '../shared/api/client'
import { ErrorState, LoadingState } from '../shared/ui/PageState'
import type { AuthContext } from '../shared/types'
import { LoginPage } from '../features/auth/LoginPage'
import { appUrlFor, isAppHost, isLandingHost } from '../shared/hosts'

/* El shell y las rutas viajan en su propio chunk: la entrada pública ya no
   arrastra el MES completo para dibujar el formulario de acceso. El login se
   queda estático porque es lo primero que hay que pintar. */
const AuthenticatedApp = lazy(() => import('./AuthenticatedApp'))

/* La landing pública también viaja aparte: arrastra tres familias tipográficas
   que el espacio de trabajo no usa. Su carga solapa con la comprobación de
   sesión, que ya bloquea el primer pintado. */
const LandingPage = lazy(() => import('../features/landing/LandingPage'))

/** Destino por defecto tras iniciar sesión. */
const HOME_PATH = '/'

/** Ruta propia del formulario de acceso. La raíz la ocupa la landing pública. */
const LOGIN_PATH = '/login'

/**
 * Pantalla pública. Antes se dibujaba encima de la ruta protegida en la que el
 * usuario estaba, así que la barra del navegador seguía diciendo `/production`
 * después de cerrar sesión y, al volver a entrar, el `reload` devolvía a esa
 * misma ruta. La ruta protegida se descarta aquí: se reemplaza por la ruta de
 * acceso sin dejar entrada en el historial, de modo que Atrás tampoco la
 * recupera. La raíz queda libre para la landing pública.
 */
function PublicEntry({ initialMode }: { initialMode?: 'change-password' }) {
  const location = useLocation()
  const navigate = useNavigate()
  /* Un cambio de credencial obligatorio no puede caer en la landing: la sesión
     ya existe y el formulario es el único paso válido. */
  const forced = initialMode === 'change-password'
  /* `app.tsmcore.com` es el dominio del espacio de trabajo: ahí la entrada
     pública es siempre el formulario, nunca la landing. */
  const showLanding = !forced && !isAppHost() && location.pathname === HOME_PATH
  useEffect(() => {
    if (showLanding) return
    if (location.pathname === LOGIN_PATH) return
    /* Un enlace antiguo a una ruta de la aplicación contra el dominio de la
       landing se reenvía al dominio correcto en vez de morir en la raíz. */
    if (isLandingHost()) {
      window.location.replace(appUrlFor(location.pathname, location.search, location.hash))
      return
    }
    navigate(LOGIN_PATH, { replace: true })
  }, [showLanding, location.pathname, location.search, location.hash, navigate])
  if (showLanding) return (
    <Suspense fallback={<div className="standalone-state" />}>
      <LandingPage />
    </Suspense>
  )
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
  /* En el dominio de la landing la sesión vive en otro host, así que su cookie
     nunca llega hasta aquí: comprobarla sería una llamada garantizada a 401
     que sólo retrasa el primer pintado de una página pública. */
  const landingOnly = isLandingHost() && window.location.pathname === '/'
  const [auth, setAuth] = useState<AuthContext | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  useEffect(() => {
    if (landingOnly) return
    const controller = new AbortController(); setError(null)
    getCurrentSession(controller.signal).then(setAuth).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      setError(reason instanceof ApiClientError ? reason.message : 'No se pudo validar la sesión.')
    })
    return () => controller.abort()
  }, [reloadKey, landingOnly])

  if (landingOnly) return (
    <Suspense fallback={<div className="standalone-state" />}>
      <LandingPage />
    </Suspense>
  )
  if (error) return <div className="standalone-state"><ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} /></div>
  if (!auth) return <div className="standalone-state"><LoadingState label="Validando sesión" /></div>
  if (!auth.authenticated || !auth.user) return <PublicEntry />
  if (auth.credential_change_required) return (
    <PublicEntry initialMode="change-password" />
  )
  return (
    <Suspense fallback={<div className="standalone-state"><LoadingState label="Abriendo el espacio de trabajo" /></div>}>
      <AuthenticatedApp user={auth.user} />
    </Suspense>
  )
}
