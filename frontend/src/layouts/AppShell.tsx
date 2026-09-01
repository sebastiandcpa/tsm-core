import { useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { legacyUrl } from '../api/client'
import { Icon } from '../components/Icon'
import type { CurrentUser } from '../types/api'
import { NavigationRail } from './NavigationRail'

interface AppShellProps { user: CurrentUser; children: ReactNode }

export function AppShell({ user, children }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const can = (permission: string) => user.permissions.includes(permission)
  const location = useLocation()
  const isProduction = location.pathname.startsWith('/production')
  const isProductionTracking = location.pathname === '/production/tracking'
  const isProductionOrder = /^\/production\/orders\/\d+/.test(location.pathname)
  const isOrderDetail = /^\/orders\/\d+/.test(location.pathname)
  const context = isProduction
    ? { section: 'Producción', title: isProductionTracking ? 'Seguimiento' : isProductionOrder ? 'Orden de producción' : 'Ejecución' }
    : isOrderDetail
      ? { section: 'Órdenes', title: 'Resumen de OT' }
      : { section: 'Órdenes', title: 'Gestión de órdenes' }
  return (
    <div className="app-viewport">
      <div className="app-frame">
        <NavigationRail user={user} />
        <div className="app-stage">
          <header className="topbar">
            <NavLink className="mobile-brand" to="/orders" aria-label="TSM Core"><span>TSM</span></NavLink>
            <div className="topbar-context"><span>{context.section}</span><strong>{context.title}</strong></div>
            {isProduction && !isProductionOrder && (
              <nav className="topbar-segmented" aria-label="Vistas de Producción">
                <NavLink to="/production" end>Ejecución</NavLink>
                {can('production.summary.view') && <NavLink to="/production/tracking">Seguimiento</NavLink>}
              </nav>
            )}
            <div className="user-chip" title={user.roles.join(', ')}>
              <span className="user-chip__avatar"><Icon name="user" /></span>
              <span><strong>{user.display_name}</strong><small>Sesión activa</small></span>
            </div>
            <button className="mobile-menu" aria-expanded={menuOpen} aria-controls="mobile-navigation"
              aria-label={menuOpen ? 'Cerrar menú principal' : 'Abrir menú principal'}
              onClick={() => setMenuOpen((value) => !value)}>
              <Icon name={menuOpen ? 'close' : 'menu'} />
            </button>
            <nav id="mobile-navigation" className={`mobile-nav ${menuOpen ? 'is-open' : ''}`} aria-label="Navegación móvil">
              <a href={legacyUrl('/mes/dashboard')}><Icon name="grid" />Dashboard</a>
              <NavLink to="/orders" onClick={() => setMenuOpen(false)}><Icon name="orders" />Órdenes</NavLink>
              {can('production.view') && <NavLink to="/production" onClick={() => setMenuOpen(false)}><Icon name="factory" />Producción</NavLink>}
              {can('warehouse.view') && <a href={legacyUrl('/mes/almacen')}><Icon name="warehouse" />Almacén</a>}
              {can('reports.view') && <a href={legacyUrl('/mes/reportes')}><Icon name="report" />Reportes</a>}
            </nav>
          </header>
          <main className="workspace">{children}</main>
        </div>
      </div>
    </div>
  )
}
