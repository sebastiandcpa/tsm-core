import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import logoLight from '../../assets/tsm-core-logo-light.png'
import logoDark from '../../assets/tsm-core-logo-dark.png'
import { Icon } from '../../shared/ui/Icon'
import { initialsOf } from '../../shared/ui/identity'
import { AppMenu, NAV_ITEMS } from './AppSidebar'
import { getTheme, toggleTheme, type Theme } from '../../shared/theme'
import type { CurrentUser } from '../../shared/types'
import { hasCapability } from '../../shared/session/policy'
import { usePresenceHeartbeat } from '../../shared/session/usePresenceHeartbeat'

const PAGE_TITLES: Array<[string, string]> = [
  ['/dashboard', 'Dashboard'],
  ['/orders', 'Órdenes de trabajo'],
  ['/production', 'Producción'],
  ['/planning', 'Planeamiento'],
  ['/production-personnel', 'Personal de Producción'],
  ['/attendance', 'Control de asistencia'],
  ['/labor', 'Tareo de producción'],
  ['/requirements', 'Requerimientos'],
  ['/warehouse', 'Almacén'],
  ['/reports', 'Reportes'],
  ['/profile', 'Mi perfil'],
  ['/settings', 'Administración'],
]

function resolvePageTitle(pathname: string): string {
  const match = PAGE_TITLES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  return match ? match[1] : 'TSM Core'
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
  recursos_humanos: 'Recursos Humanos',
}

interface AppShellProps {
  user: CurrentUser
  children: ReactNode
}

/**
 * Barra de aplicación superior + columna de contenido. Los dominios operativos
 * permanecen visibles como módulos independientes, igual que en la maqueta de
 * planta; por debajo de 1120px la misma lista se abre como cajón.
 */
export function AppShell({ user, children }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [roleMenuOpen, setRoleMenuOpen] = useState(false)
  const [theme, setThemeState] = useState<Theme>(() => getTheme())
  const roleMenuRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const location = useLocation()
  // Pulso de presencia para Administración. Fuera en pruebas: los tests
  // cuentan las llamadas a fetch y no deben ver este tráfico de fondo.
  usePresenceHeartbeat(import.meta.env.MODE !== 'test')

  useEffect(() => {
    setDrawerOpen(false)
    setRoleMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    document.title = `${resolvePageTitle(location.pathname)} · TSM Core`
  }, [location.pathname])

  // En una SPA el cambio de ruta no mueve el foco, así que quien navega con
  // teclado o lector de pantalla se queda en el enlace del módulo y no recibe
  // ningún aviso de que la página cambió. Se lleva el foco al contenido, sin
  // desplazar la vista y sin hacerlo en el primer render.
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    mainRef.current?.focus({ preventScroll: true })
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
      // se sale igual: la sesión del servidor ya puede estar cerrada
    }
    // Se sale a la raíz pública, no se recarga la ruta protegida actual: la
    // URL deja de mostrar `/production` y `replace` evita que Atrás la
    // devuelva como entrada viva del historial.
    window.location.replace('/')
  }, [])

  const hasNav = NAV_ITEMS.some((item) => hasCapability(user, item.permission))
  // Primer módulo que el usuario realmente tiene; NAV_ITEMS empieza por Dashboard.
  const home = NAV_ITEMS.find((item) => hasCapability(user, item.permission))

  return (
    <div className={`app-shell${drawerOpen ? ' is-drawer-open' : ''}`}>
      <a className="skip-link" href="#main-content">Saltar al contenido</a>
      <header className="appbar">
        <div className="appbar__shell">
        {hasNav && (
          <button
            type="button"
            className="appbar__apps"
            onClick={() => setDrawerOpen((previous) => !previous)}
            aria-label={drawerOpen ? 'Cerrar navegación' : 'Abrir navegación'}
            aria-expanded={drawerOpen}
            aria-controls="app-navigation"
          >
            <Icon name={drawerOpen ? 'close' : 'menu'} />
          </button>
        )}

        {/* La marca vuelve al inicio, que es lo que un usuario espera al pulsar
            el logo. El destino se toma de NAV_ITEMS: para casi todos es el
            Dashboard, y para quien no tenga esa capacidad es el primer módulo
            que sí posee, de modo que el logo nunca lleva a una ruta prohibida. */}
        <Link className="appbar__brand" to={home ? home.to : '/profile'} aria-label={`TSM Core · Ir a ${home ? home.label : 'Mi perfil'}`}>
          {/* Una sola marca en el DOM. Antes convivían las dos variantes con
              una oculta por CSS, así que el navegador descargaba ambas en cada
              carga para mostrar una. El tema ya es estado de este componente,
              de modo que basta elegir el origen. */}
          <img
            src={theme === 'dark' ? logoDark : logoLight}
            alt=""
            aria-hidden="true"
            className={`appbar__logo appbar__logo--${theme === 'dark' ? 'dark' : 'light'}`}
            width={360}
            height={theme === 'dark' ? 319 : 320}
          />
        </Link>

        <span className="appbar__current-module">{resolvePageTitle(location.pathname)}</span>

        <nav className="appbar__menu" id="app-navigation" aria-label="Módulos">
          {user.roles[0] && (
            <div className="appbar__drawer-role">
              <span>Rol asignado</span>
              <strong>{ROLE_LABELS[user.roles[0]] || user.roles[0]}</strong>
              {user.roles.length > 1 && (
                <small>{user.roles.slice(1).map((role) => ROLE_LABELS[role] || role).join(' · ')}</small>
              )}
            </div>
          )}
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
                aria-controls="assigned-roles"
              >
                <span>{ROLE_LABELS[user.roles[0]] || user.roles[0]}</span>
                {user.roles.length > 1 && <b>+{user.roles.length - 1}</b>}
                <Icon className={`appbar__role-chevron${roleMenuOpen ? ' is-open' : ''}`} name="chevronDown" />
              </button>

              {roleMenuOpen && (
                <div className="appbar__role-menu" id="assigned-roles" role="region" aria-label="Roles asignados">
                  <header><span>Roles asignados</span><strong>{user.roles.length}</strong></header>
                  {user.roles.map((role) => (
                    <div key={role}>
                      <div><strong>{ROLE_LABELS[role] || role}</strong></div>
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
            aria-label={`Abrir perfil de ${user.display_name}`}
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

      <div className="app-column" inert={drawerOpen || undefined}>
        <main id="main-content" ref={mainRef} tabIndex={-1} className="app-main">{children}</main>
      </div>
    </div>
  )
}
