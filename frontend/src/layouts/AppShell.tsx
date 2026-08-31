import { useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { legacyUrl } from '../api/client'
import { Icon } from '../components/Icon'
import type { CurrentUser } from '../types/api'

interface AppShellProps { user: CurrentUser; children: ReactNode }

export function AppShell({ user, children }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const can = (permission: string) => user.permissions.includes(permission)
  return (
    <div className="app-viewport">
      <div className="app-frame">
        <header className="topbar">
          <NavLink className="brand" to="/orders" aria-label="TSM Core, Órdenes">
            <span className="brand__mark">TSM</span><span className="brand__name">TSM Core</span>
          </NavLink>
          <button className="mobile-menu" aria-expanded={menuOpen} aria-controls="primary-navigation"
            onClick={() => setMenuOpen((value) => !value)}>
            <Icon name={menuOpen ? 'close' : 'menu'} /><span className="sr-only">Menú principal</span>
          </button>
          <nav id="primary-navigation" className={`primary-nav ${menuOpen ? 'is-open' : ''}`} aria-label="Navegación principal">
            <a href={legacyUrl('/mes/dashboard')}><Icon name="grid" />Dashboard</a>
            <NavLink to="/orders" onClick={() => setMenuOpen(false)}><Icon name="orders" />Órdenes</NavLink>
            {can('production.view') && <a href={legacyUrl('/produccion')}><Icon name="factory" />Producción<span className="legacy-tag">Actual</span></a>}
            {can('warehouse.view') && <a href={legacyUrl('/mes/almacen')}><Icon name="warehouse" />Almacén<span className="legacy-tag">Actual</span></a>}
            {can('reports.view') && <a href={legacyUrl('/mes/reportes')}><Icon name="report" />Reportes<span className="legacy-tag">Actual</span></a>}
          </nav>
          <div className="user-chip" title={user.roles.join(', ')}>
            <span className="user-chip__avatar"><Icon name="user" /></span>
            <span><strong>{user.display_name}</strong><small>Sesión activa</small></span>
          </div>
        </header>
        <main className="workspace">{children}</main>
      </div>
    </div>
  )
}
