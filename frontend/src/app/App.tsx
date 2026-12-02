import { Suspense, lazy, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { getCurrentSession } from '../features/auth/api'
import { ApiClientError } from '../shared/api/client'
import { ErrorState, LoadingState } from '../shared/ui/PageState'
import type { AuthContext } from '../shared/types'
import { LoginPage } from '../features/auth/LoginPage'
import { appUrlFor, isAppHost, isLandingHost } from '../shared/hosts'

const AuthenticatedApp = lazy(() => import('./AuthenticatedApp'))

const LandingPage = lazy(() => import('../features/landing/LandingPage'))

const HOME_PATH = '/'

const LOGIN_PATH = '/login'

function PublicEntry({ initialMode }: { initialMode?: 'change-password' | 'mfa-setup' }) {
  const location = useLocation()
  const navigate = useNavigate()
  const forced = initialMode !== undefined
  const showLanding = !forced && !isAppHost() && location.pathname === HOME_PATH
  useEffect(() => {
    if (showLanding) return
    if (location.pathname === LOGIN_PATH) return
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
      onLoginSuccess={() => window.location.replace(HOME_PATH)}
    />
  )
}

export default function App() {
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
  if (auth.mfa_enrollment_required) return (
    <PublicEntry initialMode="mfa-setup" />
  )
  return (
    <Suspense fallback={<div className="standalone-state"><LoadingState label="Abriendo el espacio de trabajo" /></div>}>
      <AuthenticatedApp user={auth.user} />
    </Suspense>
  )
}
