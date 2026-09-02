import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Icon } from '../components/Icon'
import type { CurrentUser } from '../types/api'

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
  const primaryRole = user.roles[0] || 'Usuario'

  return (
    <div className={`app-shell ${mobileNavOpen ? 'app-mobile-nav-open' : ''}`}>
      <header className="app-topbar" aria-label="Navegación principal">
        <div className="app-topbar-inner">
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
            TSM Core
          </Link>

          <nav className="app-primary-nav" aria-label="Módulos del sistema">
            <NavLink
              to="/dashboard"
              className={({ isActive }) => `app-nav-link ${isActive ? 'is-active' : ''}`}
            >
              Dashboard
            </NavLink>

            <NavLink
              to="/orders"
              className={({ isActive }) => `app-nav-link ${isActive ? 'is-active' : ''}`}
            >
              Órdenes
            </NavLink>

            <div className="app-nav-dropdown-wrap" ref={prodDropdownRef}>
              <button
                type="button"
                className={`app-nav-link app-nav-dropdown-btn ${isProductionActive ? 'is-active' : ''}`}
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
                    className={({ isActive }) => (isActive ? 'is-active' : '')}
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
                    className={({ isActive }) => (isActive ? 'is-active' : '')}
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
              Almacén
            </NavLink>

            <NavLink
              to="/reports"
              className={({ isActive }) => `app-nav-link ${isActive ? 'is-active' : ''}`}
            >
              Reportes
            </NavLink>

            {user.permissions.includes('users.manage') && (
              <NavLink
                to="/settings"
                className={({ isActive }) => `app-nav-link ${isActive ? 'is-active' : ''}`}
              >
                Configuración
              </NavLink>
            )}
          </nav>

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
                  <small>{primaryRole}</small>
                </span>
                <Icon
                  name="chevron"
                  className={`app-user-chevron ${userMenuOpen ? 'is-open' : ''}`}
                  style={{ transform: userMenuOpen ? 'rotate(-90deg)' : 'rotate(90deg)' }}
                />
              </button>

              {userMenuOpen && (
                <div className="app-user-menu" role="menu">
                  <div className="app-user-menu-header">
                    <strong>{user.display_name}</strong>
                    <small>{user.roles.join(', ') || 'Usuario'}</small>
                  </div>
                  <div className="app-user-menu-divider" />
                  <NavLink
                    to="/profile"
                    className="app-user-menu-item"
                    onClick={() => setUserMenuOpen(false)}
                  >
                    <Icon name="user" />
                    Mi perfil
                  </NavLink>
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
                    Cerrar sesión
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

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
