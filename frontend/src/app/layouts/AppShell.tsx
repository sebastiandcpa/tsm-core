import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Icon } from '../../shared/ui/Icon'
import type { CurrentUser } from '../../shared/types'

// utils/rbac_catalog.ROLE_SEED — the API returns role keys, not display names.
const ROLE_LABELS: Record<string, string> = {
  administrador_sistema: 'Administrador del sistema',
  produccion_oficina: 'Producción Oficina',
  produccion_planta: 'Producción Planta',
  planeamiento: 'Planeamiento',
  almacen: 'Almacén',
  logistica: 'Logística',
  calidad: 'Calidad',
  comercial: 'Comercial',
  gerencia: 'Gerencia',
  administracion: 'Administración',
}

const roleLabel = (key: string) => ROLE_LABELS[key] || key

// Historical header (tsm-mes-piloto templates/base.html) paired a fixed
// logo with a per-page eyebrow + title block. Routes here are the closest
// current equivalent to that block's Jinja `page_title`; order matters so a
// more specific prefix (tracking) is checked before its parent (production).
const PAGE_TITLES: Array<[string, string]> = [
  ['/dashboard', 'Dashboard operacional'],
  ['/orders', 'Órdenes de trabajo'],
  ['/production/tracking', 'Seguimiento de producción'],
  ['/production', 'Ejecución de producción'],
  ['/warehouse', 'Almacén'],
  ['/reports', 'Reportes'],
  ['/profile', 'Mi perfil'],
  ['/settings', 'Gestión de accesos'],
]

function resolvePageTitle(pathname: string): string {
  const match = PAGE_TITLES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  return match ? match[1] : 'TSM Core'
}

interface AppShellProps {
  user: CurrentUser
  children: ReactNode
}

export function AppShell({ user, children }: AppShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [prodDropdownOpen, setProdDropdownOpen] = useState(false)
  const location = useLocation()
  const userMenuRef = useRef<HTMLDivElement>(null)
  const prodDropdownRef = useRef<HTMLDivElement>(null)

  // Close menus on route change
  useEffect(() => {
    setMobileNavOpen(false)
    setUserMenuOpen(false)
    setProdDropdownOpen(false)
  }, [location.pathname])

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false)
      }
      if (prodDropdownRef.current && !prodDropdownRef.current.contains(e.target as Node)) {
        setProdDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const isProductionActive = location.pathname.startsWith('/production')
  const primaryRole = user.roles.length > 0 ? roleLabel(user.roles[0]) : 'Usuario'
  const extraRoles = Math.max(user.roles.length - 1, 0)
  // Administration lives in the user menu, not in primary navigation.
  const canManageUsers = user.permissions.includes('users.manage')
  const pageTitle = resolvePageTitle(location.pathname)

  return (
    <div className={`app-shell ${mobileNavOpen ? 'app-mobile-nav-open' : ''}`}>
      <header className="app-topbar" aria-label="Identidad y cuenta">
        <div className="app-topbar-inner">
          <div className="app-topbar-left">
            <button
              className="app-topbar-mobile-toggle"
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? 'Cerrar navegación' : 'Abrir navegación'}
              aria-expanded={mobileNavOpen}
            >
              <Icon name={mobileNavOpen ? 'close' : 'menu'} />
            </button>

            <Link to="/dashboard" className="app-topbar-brand" aria-label="TSM Core — Ir al inicio">
              <span className="app-topbar-brand__mark" aria-hidden="true" />
              <span className="app-topbar-brand__name">
                <strong>TSM</strong><span>Core</span>
              </span>
            </Link>

            <div className="app-topbar-divider" aria-hidden="true" />

            <div className="app-topbar-context">
              <span className="app-topbar-context__eyebrow">Sistema de Producción</span>
              <span className="app-topbar-context__title">{pageTitle}</span>
            </div>
          </div>

          <div className="app-topbar-tools">
            <div className="app-user" ref={userMenuRef}>
              <button
                type="button"
                className="app-user-button"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                aria-label="Abrir menú de usuario"
                aria-expanded={userMenuOpen}
              >
                <span className="app-user-avatar">
                  <Icon name="user" />
                </span>
                <span className="app-user-copy">
                  <strong>{user.display_name}</strong>
                  <small title={primaryRole}>{primaryRole}</small>
                </span>
                <Icon
                  name="chevron"
                  className={`app-user-chevron ${userMenuOpen ? 'is-open' : ''}`}
                  style={{ transform: userMenuOpen ? 'rotate(-90deg)' : 'rotate(90deg)' }}
                />
              </button>

              {userMenuOpen && (
                <div className="app-user-menu" role="menu">
                  <div className="app-user-menu-identity">
                    <span className="app-user-menu-avatar"><Icon name="user" /></span>
                    <div>
                      <strong>{user.display_name}</strong>
                      <small>{primaryRole}{extraRoles > 0 ? ` · +${extraRoles}` : ''}</small>
                    </div>
                  </div>
                  <div className="app-user-menu-divider" />
                  <NavLink
                    to="/profile"
                    className="app-user-menu-item"
                    role="menuitem"
                    onClick={() => setUserMenuOpen(false)}
                  >
                    <Icon name="user" />
                    <span>Mi perfil</span>
                  </NavLink>
                  {canManageUsers && (
                    <NavLink
                      to="/settings"
                      className="app-user-menu-item"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                    >
                      <Icon name="people" />
                      <span>Gestión de accesos</span>
                    </NavLink>
                  )}
                  <div className="app-user-menu-divider" />
                  <button
                    type="button"
                    className="app-user-menu-logout"
                    onClick={async () => {
                      try {
                        await fetch('/api/v1/auth/logout', {
                          method: 'POST',
                          credentials: 'include',
                        })
                      } catch {
                        // proceed to reload regardless
                      }
                      window.location.reload()
                    }}
                  >
                    <Icon name="arrow" style={{ transform: 'rotate(180deg)' }} />
                    <span>Cerrar sesión</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <nav className="app-nav-bar" aria-label="Módulos del sistema">
        <div className="app-nav-bar-inner">
          <div className="app-primary-nav">
            <NavLink
              to="/dashboard"
              className={({ isActive }) => `app-nav-link ${isActive ? 'is-active' : ''}`}
            >
              <span>Dashboard</span>
            </NavLink>

            <NavLink
              to="/orders"
              className={({ isActive }) => `app-nav-link ${isActive ? 'is-active' : ''}`}
            >
              <span>Órdenes</span>
            </NavLink>

            <div className="app-nav-dropdown-wrap" ref={prodDropdownRef}>
              <button
                type="button"
                className={`app-nav-link app-nav-dropdown-btn ${isProductionActive ? 'is-active' : ''} ${prodDropdownOpen ? 'is-open' : ''}`}
                aria-haspopup="menu"
                onClick={() => setProdDropdownOpen((prev) => !prev)}
                aria-expanded={prodDropdownOpen}
              >
                <span>Producción</span>
                <Icon
                  name="chevron"
                  className={`app-nav-chevron ${prodDropdownOpen ? 'is-open' : ''}`}
                  style={{ transform: prodDropdownOpen ? 'rotate(-90deg)' : 'rotate(90deg)' }}
                />
              </button>

              {prodDropdownOpen && (
                <div className="app-nav-popover" role="menu">
                  <NavLink
                    to="/production"
                    end
                    className={({ isActive }) => `app-nav-popover-item ${isActive ? 'is-active' : ''}`}
                    role="menuitem"
                    onClick={() => setProdDropdownOpen(false)}
                  >
                    <Icon name="factory" />
                    <div>
                      <strong>Ejecución</strong>
                      <small>Entrar a fabricar una OT</small>
                    </div>
                  </NavLink>

                  <NavLink
                    to="/production/tracking"
                    className={({ isActive }) => `app-nav-popover-item ${isActive ? 'is-active' : ''}`}
                    role="menuitem"
                    onClick={() => setProdDropdownOpen(false)}
                  >
                    <Icon name="activity" />
                    <div>
                      <strong>Seguimiento</strong>
                      <small>Supervisión transversal</small>
                    </div>
                  </NavLink>
                </div>
              )}
            </div>

            <NavLink
              to="/warehouse"
              className={({ isActive }) => `app-nav-link ${isActive ? 'is-active' : ''}`}
            >
              <span>Almacén</span>
            </NavLink>

            <NavLink
              to="/reports"
              className={({ isActive }) => `app-nav-link ${isActive ? 'is-active' : ''}`}
            >
              <span>Reportes</span>
            </NavLink>
          </div>
        </div>
      </nav>

      {mobileNavOpen && (
        <div
          className="app-mobile-nav-backdrop"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      <main className="app-main">{children}</main>
    </div>
  )
}
