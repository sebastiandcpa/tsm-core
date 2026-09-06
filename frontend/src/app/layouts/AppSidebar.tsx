import { NavLink, useLocation } from 'react-router-dom'
import { Icon, type IconName } from '../../shared/ui/Icon'
import type { CurrentUser } from '../../shared/types'
import { hasCapability } from '../../shared/session/policy'

export interface NavItem {
  to: string
  label: string
  icon: IconName
  /** Permission the backend enforces on this section's data. */
  permission: string
  /** Match nested routes (e.g. /orders/:id) as the same section. */
  matchPrefix?: boolean
  /**
   * Rutas que pertenecen a esta sección aunque cuelguen de otro prefijo.
   * Producción y Almacén dejaron de ser módulos de primer nivel: son
   * destinos del dominio de la OT, así que la pestaña de Órdenes debe
   * seguir marcada mientras el usuario está dentro de ellos.
   */
  ownedPrefixes?: string[]
}

/**
 * Navegación canónica por módulos, alineada con la maqueta de planta. Cada
 * dominio conserva su destino superior y sigue filtrándose por capacidades.
 *
 * La navegación es derivada, no fija: sólo aparece la entrada cuya capacidad
 * posee el usuario. Ocultar el menú NO sustituye la autorización del backend.
 */
export const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard', permission: 'ot.view' },
  {
    to: '/orders',
    label: 'Órdenes de trabajo',
    icon: 'orders',
    permission: 'ot.view',
    matchPrefix: true,
  },
  { to: '/production', label: 'Producción', icon: 'production', permission: 'production.view', matchPrefix: true },
  { to: '/production-personnel', label: 'Personal de Producción', icon: 'people', permission: 'users.manage' },
  { to: '/warehouse', label: 'Almacén', icon: 'warehouse', permission: 'warehouse.view', matchPrefix: true },
  { to: '/reports', label: 'Reportes', icon: 'reports', permission: 'reports.view' },
]

interface AppMenuProps {
  user: CurrentUser
  onNavigate: () => void
}

/**
 * Lista de módulos de la barra de aplicación. En escritorio se muestra en
 * horizontal dentro de la barra azul; por debajo de 900px la misma lista se
 * convierte en el cajón lateral.
 */
export function AppMenu({ user, onNavigate }: AppMenuProps) {
  const items = NAV_ITEMS.filter((item) => hasCapability(user, item.permission))
  const canManageUsers = hasCapability(user, 'users.manage')
  const { pathname } = useLocation()

  return (
    <>
      {items.map((item) => {
        const ownsCurrent = (item.ownedPrefixes || []).some(
          (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
        )
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={!item.matchPrefix}
            onClick={onNavigate}
            className={({ isActive }) => `appbar__item ${isActive || ownsCurrent ? 'is-active' : ''}`}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </NavLink>
        )
      })}

      {canManageUsers && (
        <NavLink
          to="/settings"
          onClick={onNavigate}
          className={({ isActive }) => `appbar__item ${isActive ? 'is-active' : ''}`}
        >
          <Icon name="access" />
          <span>Administración</span>
        </NavLink>
      )}
    </>
  )
}
