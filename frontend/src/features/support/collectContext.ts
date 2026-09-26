import { NAV_ITEMS, visibleGroups, visibleTopLevel } from '../../app/layouts/AppSidebar'
import { appBuild, lastUiErrorDiagnostic, recentRequests, stripQuery } from '../../shared/diagnostics'
import type { ReportedError } from '../../shared/support/context'
import { getTheme } from '../../shared/theme'
import type { CurrentUser } from '../../shared/types'
import type { SupportContextPayload } from './types'

const PROFILE_MODULE = 'Mi perfil'

/**
 * Las partes del sistema sobre las que la persona puede reportar: sus módulos,
 * en el orden del menú, y su perfil. Nada que no pueda abrir.
 */
export function reportableModules(user: CurrentUser): string[] {
  const items = [...visibleTopLevel(user), ...visibleGroups(user).flatMap((group) => group.items)]
  return [...items.map((item) => item.label), PROFILE_MODULE]
}

/** Nombre del módulo donde está la persona, con la misma lista del menú. */
export function moduleForPath(pathname: string): string | null {
  if (pathname === '/profile' || pathname.startsWith('/profile/')) return PROFILE_MODULE
  const owner = NAV_ITEMS.find((item) => (
    pathname === item.to
    || pathname.startsWith(`${item.to}/`)
    || (item.ownedPrefixes || []).some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  ))
  return owner ? owner.label : null
}

/**
 * Lo que se adjunta a un reporte sin preguntarle nada a la persona. Nada de
 * lo que escribió en formularios ni de lo que muestra la pantalla: sólo dónde
 * estaba, con qué navegador y qué peticiones fallaron o tardaron.
 */
export function collectContext(pathname: string, error?: ReportedError): SupportContextPayload {
  const uiError = lastUiErrorDiagnostic()
  const reported = error ?? (uiError ? { message: uiError.message } : undefined)
  return {
    module: moduleForPath(pathname),
    path: stripQuery(pathname),
    user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
    language: typeof navigator !== 'undefined' ? navigator.language : undefined,
    theme: getTheme(),
    online: typeof navigator !== 'undefined' ? navigator.onLine : undefined,
    viewport: typeof window !== 'undefined' ? { width: window.innerWidth, height: window.innerHeight } : undefined,
    app_build: appBuild(),
    recent_requests: recentRequests(),
    error: reported,
  }
}
