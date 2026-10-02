import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ErrorBoundary } from '../shared/ui/ErrorBoundary'
import { SessionProvider } from '../shared/session'
import type { CurrentUser } from '../shared/types'
import { AppShell } from './layouts/AppShell'
import { AppRoutes } from './router/AppRoutes'
/* Estilos que sólo existen con sesión abierta. Conservan entre sí el mismo
   orden que tenían en main.tsx y la capa de identidad sigue siendo la última,
   así que ninguna cascada se invierte: lo único que cambia es cuándo viajan.
   Van todos en este chunk —no uno por ruta— para que moverse entre páginas no
   dispare una descarga y sea inmediato. */
import '../styles/shell.css'
import '../styles/notifications.css'
import '../styles/data.css'
import '../features/orders/orders.css'
import '../features/production/production.css'
import '../features/production/production-order.css'
import '../features/planning/planning.css'
import '../features/labor/labor.css'
// Warehouse styles are now used by the OT workspace's Abastecimiento tab and
// by the catalog's supply view, so they load with the whole authenticated app.
import '../features/warehouse/warehouse.css'
// Final TSM Core identity layer. It loads last so real-data components keep
// their contracts while sharing one deliberate presentation system.
import '../styles/approved-design.css'
// Menú en celular: carga al final porque reacomoda la barra y el cajón de shell.css.
import '../styles/mobile-nav.css'

/** Una falla queda en su pantalla: navegar a otra ruta la reinicia. */
function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>
}

/**
 * Todo lo que sólo existe con sesión abierta, en un módulo propio.
 *
 * `App` importaba el shell y las rutas de forma estática, así que el bundle
 * de entrada cargaba el MES completo —Producción, Almacén, Reportes, la
 * matriz del Packing List— antes de poder dibujar dos campos de acceso.
 * Separado aquí, el login pinta con su propio chunk y el resto viaja cuando
 * la sesión ya está resuelta.
 */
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
