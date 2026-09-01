import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Icon } from '../components/Icon'
import type { CurrentUser } from '../types/api'
import { NavigationSidebar } from './NavigationSidebar'

interface AppShellProps { user: CurrentUser; children: ReactNode }

const routeContext = (pathname: string) => {
  if (/^\/production\/orders\/\d+/.test(pathname)) return { title: 'Orden de producción', crumbs: ['Producción', 'Consulta OT'] }
  if (pathname === '/production/tracking') return { title: 'Seguimiento', crumbs: ['Producción', 'Seguimiento'] }
  if (pathname === '/production') return { title: 'Ejecución', crumbs: ['Producción', 'Ejecución'] }
  if (/^\/orders\/\d+/.test(pathname)) return { title: 'Resumen de OT', crumbs: ['Órdenes', 'Resumen'] }
  const pages: Record<string, string> = {
    '/dashboard': 'Dashboard', '/orders': 'Órdenes de trabajo', '/warehouse': 'Almacén',
    '/purchasing': 'Compras', '/quality': 'Calidad', '/dispatch': 'Despacho',
    '/hr': 'RRHH', '/timekeeping': 'Tareo', '/reports': 'Reportes',
    '/settings': 'Configuración',
  }
  const title = pages[pathname] || 'TSM Core'
  return { title, crumbs: [title] }
}

function initialCollapsed() {
  const saved = window.localStorage.getItem('tsm-sidebar-collapsed')
  if (saved !== null) return saved === 'true'
  return window.matchMedia('(max-width: 1120px)').matches
}

export function AppShell({ user, children }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(initialCollapsed)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const context = useMemo(() => routeContext(location.pathname), [location.pathname])

  useEffect(() => { setMobileOpen(false) }, [location.pathname])
  function toggleSidebar() {
    if (window.matchMedia('(max-width: 700px)').matches) {
      setMobileOpen((value) => !value)
      return
    }
    setCollapsed((value) => {
      window.localStorage.setItem('tsm-sidebar-collapsed', String(!value))
      return !value
    })
  }

  return (
    <div className={`app-viewport ${collapsed ? 'sidebar-is-collapsed' : ''}`}>
      <div className="app-frame">
        <NavigationSidebar user={user} collapsed={collapsed} mobileOpen={mobileOpen} onNavigate={() => setMobileOpen(false)} />
        {mobileOpen && <button className="sidebar-scrim" aria-label="Cerrar navegación" onClick={() => setMobileOpen(false)} />}
        <div className="app-stage">
          <header className="topbar">
            <button className="topbar-menu" onClick={toggleSidebar} aria-label={mobileOpen ? 'Cerrar navegación' : collapsed ? 'Expandir navegación' : 'Colapsar navegación'} title={collapsed ? 'Expandir navegación' : 'Colapsar navegación'}><Icon name={mobileOpen ? 'close' : 'menu'} /></button>
            <div className="topbar-context">
              <strong>{context.title}</strong>
              <nav aria-label="Breadcrumb">{context.crumbs.map((crumb, index) => <span key={crumb}>{index > 0 && <Icon name="chevron" />}{crumb}</span>)}</nav>
            </div>
            <div className="topbar-actions">
              <Link className="topbar-quick" to="/orders" aria-label="Buscar una OT" title="Buscar una OT"><Icon name="search" /></Link>
            </div>
          </header>
          <main className="workspace">{children}</main>
        </div>
      </div>
    </div>
  )
}
