import { NavLink } from 'react-router-dom'
import { Icon } from '../shared/ui/Icon'
import type { CurrentUser } from '../shared/types'

type IconName = Parameters<typeof Icon>[0]['name']

interface NavigationSidebarProps {
  user: CurrentUser
  collapsed: boolean
  mobileOpen: boolean
  onNavigate: () => void
}

const groups: Array<{
  label: string
  items: Array<{ label: string; path: string; icon: IconName; children?: Array<{ label: string; path: string }> }>
}> = [
  { label: 'Principal', items: [
    { label: 'Dashboard', path: '/dashboard', icon: 'grid' },
    { label: 'Órdenes', path: '/orders', icon: 'orders' },
    { label: 'Producción', path: '/production', icon: 'factory', children: [
      { label: 'Ejecución', path: '/production' },
      { label: 'Seguimiento', path: '/production/tracking' },
    ] },
  ] },
  { label: 'Operaciones', items: [
    { label: 'Almacén', path: '/warehouse', icon: 'warehouse' },
    { label: 'Compras', path: '/purchasing', icon: 'purchase' },
    { label: 'Calidad', path: '/quality', icon: 'quality' },
    { label: 'Despacho', path: '/dispatch', icon: 'dispatch' },
  ] },
  { label: 'Gestión', items: [
    { label: 'RRHH', path: '/hr', icon: 'people' },
    { label: 'Tareo', path: '/timekeeping', icon: 'clock' },
    { label: 'Reportes', path: '/reports', icon: 'report' },
  ] },
  { label: 'Sistema', items: [
    { label: 'Configuración', path: '/settings', icon: 'settings' },
  ] },
]

export function NavigationSidebar({
  user, collapsed, mobileOpen, onNavigate,
}: NavigationSidebarProps) {
  const can = (permission: string) => user.permissions.includes(permission)
  const visible = (path: string) => {
    if (path === '/production') return can('production.view')
    if (path === '/warehouse') return can('warehouse.view')
    if (path === '/reports') return can('reports.view')
    return true
  }
  return (
    <aside className={`app-sidebar ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'is-mobile-open' : ''}`} aria-label="Navegación global">
      <div className="sidebar-brand">
        <NavLink to="/dashboard" onClick={onNavigate} aria-label="TSM Core"><span className="sidebar-brand__mark">TSM</span><span className="sidebar-brand__name">Core</span></NavLink>
      </div>

      <nav className="sidebar-navigation">
        {groups.map((group) => <section className="sidebar-group" key={group.label}>
          <p>{group.label}</p>
          {group.items.filter((item) => visible(item.path)).map((item) => <div className="sidebar-item-wrap" key={item.path}>
            <NavLink className="sidebar-item" to={item.path} end={item.path === '/production'} onClick={onNavigate} data-tooltip={item.label} aria-label={collapsed ? item.label : undefined}>
              <Icon name={item.icon} /><span>{item.label}</span>{item.children && <Icon className="sidebar-item__chevron" name="chevron" />}
            </NavLink>
            {item.children && <div className="sidebar-submenu">
              {item.children.map((child) => <NavLink to={child.path} end={child.path === '/production'} onClick={onNavigate} key={child.path}>{child.label}</NavLink>)}
            </div>}
          </div>)}
        </section>)}
      </nav>

      <div className="sidebar-account" title={user.roles.join(', ')}>
        <span><Icon name="user" /></span>
        <div><strong>{user.display_name}</strong><small>{user.roles[0] || 'Usuario'}</small></div>
        <Icon className="sidebar-account__chevron" name="chevron" />
      </div>
    </aside>
  )
}
