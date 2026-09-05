import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { Icon } from '../../shared/ui/Icon'
import { AppMenu, NAV_ITEMS } from './AppSidebar'
import { getTheme, toggleTheme, type Theme } from '../../shared/theme'
import type { CurrentUser } from '../../shared/types'

const PAGE_TITLES: Array<[string, string]> = [
  ['/dashboard', 'Dashboard'],
  ['/orders', 'Órdenes de trabajo'],
  ['/production', 'Producción'],
  ['/warehouse', 'Almacén'],
  ['/reports', 'Reportes'],
  ['/profile', 'Mi perfil'],
  ['/settings', 'Administración'],
]

function resolvePageTitle(pathname: string): string {
  const match = PAGE_TITLES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  return match ? match[1] : 'TSM Core'
}

/** Iniciales para el avatar: dos como máximo, siempre en mayúscula. */
function initialsOf(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '··'
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase('es')
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase('es')
}

const ROLE_LABELS: Record<string, string> = {
  administrador_sistema: 'Administrador del sistema',
  produccion_oficina: 'Producción Oficina',
  produccion_planta: 'Producción Planta',
  planeamiento: 'Planeamiento',
  almacen: 'Responsable de Almacén',
  logistica: 'Logística',
  calidad: 'Calidad',
  comercial: 'Comercial',
  gerencia: 'Gerencia',
  administracion: 'Administración',
}

interface AppShellProps {
  user: CurrentUser
  children: ReactNode
}

/**
 * Barra de aplicación superior + columna de contenido. Los dominios operativos
 * permanecen visibles como módulos independientes, igual que en la maqueta de
 * planta; por debajo de 900px la misma lista se abre como cajón.
 */
export function AppShell({ user, children }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [roleMenuOpen, setRoleMenuOpen] = useState(false)
  const [theme, setThemeState] = useState<Theme>(() => getTheme())
  const roleMenuRef = useRef<HTMLDivElement>(null)
  const location = useLocation()

  useEffect(() => {
    setDrawerOpen(false)
    setRoleMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    document.title = `${resolvePageTitle(location.pathname)} · TSM Core`
  }, [location.pathname])

  // Escape cierra el cajón — un cajón sin salida de teclado es una trampa.
  useEffect(() => {
    if (!drawerOpen && !roleMenuOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDrawerOpen(false)
        setRoleMenuOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawerOpen, roleMenuOpen])

  useEffect(() => {
    if (!roleMenuOpen) return
    function closeRoleMenu(event: PointerEvent) {
      if (!roleMenuRef.current?.contains(event.target as Node)) setRoleMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeRoleMenu)
    return () => document.removeEventListener('pointerdown', closeRoleMenu)
  }, [roleMenuOpen])

  const handleToggleTheme = useCallback(() => {
    setThemeState(toggleTheme())
  }, [])

  const handleLogout = useCallback(async () => {
    try {
      await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'include' })
    } catch {
      // proceed to reload regardless
    }
    window.location.reload()
  }, [])

  const hasNav = NAV_ITEMS.some((item) => user.permissions.includes(item.permission))

  return (
    <div className={`app-shell${drawerOpen ? ' is-drawer-open' : ''}`}>
      <header className="appbar">
        <span className="appbar__grid" aria-hidden="true"><Icon name="apps" /></span>
        {hasNav && (
          <button
            type="button"
            className="appbar__apps"
            onClick={() => setDrawerOpen((previous) => !previous)}
            aria-label={drawerOpen ? 'Cerrar navegación' : 'Abrir navegación'}
            aria-expanded={drawerOpen}
          >
            <Icon name={drawerOpen ? 'close' : 'menu'} />
          </button>
        )}

        <span className="appbar__brand">
          TSM Core <em>Planta</em>
        </span>

        <nav className="appbar__menu" aria-label="Módulos">
          <AppMenu user={user} onNavigate={() => setDrawerOpen(false)} />
        </nav>

        <div className="appbar__right">
          {user.roles[0] && (
            <div className="appbar__role-wrap" ref={roleMenuRef}>
              <button
                type="button"
                className="appbar__role"
                onClick={() => setRoleMenuOpen((open) => !open)}
                aria-expanded={roleMenuOpen}
                aria-haspopup="menu"
              >
                <Icon name="people" />
                <span>{ROLE_LABELS[user.roles[0]] || user.roles[0]}</span>
                {user.roles.length > 1 && <b>+{user.roles.length - 1}</b>}
                <Icon className={`appbar__role-chevron${roleMenuOpen ? ' is-open' : ''}`} name="chevronDown" />
              </button>

              {roleMenuOpen && (
                <div className="appbar__role-menu" role="menu" aria-label="Roles asignados">
                  <header><span>Roles asignados</span><strong>{user.roles.length}</strong></header>
                  {user.roles.map((role, index) => (
                    <div className={index === 0 ? 'is-primary' : ''} role="menuitem" key={role}>
                      <span><Icon name={index === 0 ? 'success' : 'profile'} /></span>
                      <div><strong>{ROLE_LABELS[role] || role}</strong>{index === 0 && <small>Rol principal de la sesión</small>}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <button
            type="button"
            className="appbar__icon"
            onClick={handleToggleTheme}
            aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            title={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
          >
            <Icon name={theme === 'dark' ? 'themeLight' : 'themeDark'} />
          </button>

          <NavLink
            to="/profile"
            className={({ isActive }) => `appbar__user ${isActive ? 'is-active' : ''}`}
            title={user.display_name}
          >
            <span className="appbar__avatar" aria-hidden="true">{initialsOf(user.display_name)}</span>
            <span className="appbar__username">{user.display_name}</span>
          </NavLink>

          <button
            type="button"
            className="appbar__icon"
            onClick={handleLogout}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
          >
            <Icon name="logout" />
          </button>
        </div>
      </header>

      {drawerOpen && (
        <button
          type="button"
          className="appbar__scrim"
          onClick={() => setDrawerOpen(false)}
          aria-label="Cerrar navegación"
        />
      )}

      <div className="app-column">
        <main className="app-main">{children}</main>
      </div>
    </div>
  )
}
