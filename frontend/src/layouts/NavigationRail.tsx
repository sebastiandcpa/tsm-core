import { NavLink } from 'react-router-dom'
import { legacyUrl } from '../api/client'
import { Icon } from '../components/Icon'
import type { CurrentUser } from '../types/api'

export function NavigationRail({ user }: { user: CurrentUser }) {
  const can = (permission: string) => user.permissions.includes(permission)
  const item = (label: string) => ({ 'aria-label': label, 'data-tooltip': label })

  return (
    <aside className="navigation-rail" aria-label="Navegación global">
      <NavLink className="rail-brand" to="/orders" aria-label="TSM Core"><span>TSM</span></NavLink>
      <nav className="rail-links">
        <a href={legacyUrl('/mes/dashboard')} {...item('Dashboard')}><Icon name="grid" /></a>
        <NavLink to="/orders" {...item('Órdenes')}><Icon name="orders" /></NavLink>
        {can('production.view') && <NavLink to="/production" {...item('Producción')}><Icon name="factory" /></NavLink>}
        {can('warehouse.view') && <a href={legacyUrl('/mes/almacen')} {...item('Almacén')}><Icon name="warehouse" /></a>}
        {can('reports.view') && <a href={legacyUrl('/mes/reportes')} {...item('Reportes')}><Icon name="report" /></a>}
      </nav>
      <div className="rail-user" aria-label={user.display_name} data-tooltip={user.display_name}>
        <Icon name="user" />
      </div>
    </aside>
  )
}
