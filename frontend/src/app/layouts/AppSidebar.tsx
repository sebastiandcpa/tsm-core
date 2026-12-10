import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import type { CurrentUser } from '../../shared/types'
import { hasCapability } from '../../shared/session/policy'
import { Icon, type IconName } from '../../shared/ui/Icon'
import { preloadRoute } from '../router/routeModules'

export interface NavItem {
  to: string
  label: string
  shortLabel?: string
  description: string
  icon: IconName
  permission: string
  requiredPermissions?: string[]
  matchPrefix?: boolean
  ownedPrefixes?: string[]
  /** Va en el engranaje de la derecha de la barra superior, no entre los módulos. */
  utility?: boolean
}

export interface NavGroup {
  id: string
  label: string
  icon: IconName
  items: NavItem[]
}

export const TOP_LEVEL_ITEMS: NavItem[] = [
  {
    to: '/dashboard',
    label: 'Dashboard',
    description: 'Estado actual de la fabricación y sus alertas',
    icon: 'dashboard',
    permission: 'dashboard.view',
  },
  {
    to: '/orders',
    label: 'Órdenes de trabajo',
    shortLabel: 'Órdenes',
    description: 'Plazos, avance y estado de cada OT',
    icon: 'orders',
    permission: 'ot.view',
    matchPrefix: true,
  },
  {
    to: '/production',
    label: 'Producción',
    description: 'Avance y bloqueos de cada OT',
    icon: 'production',
    permission: 'production.tracking.view',
    ownedPrefixes: ['/production'],
  },
  {
    to: '/planning',
    label: 'Planeamiento',
    description: 'Fechas, prioridades y carga por proceso',
    icon: 'calendar',
    permission: 'planning.view',
  },
  {
    to: '/labor',
    label: 'Tareo de producción',
    shortLabel: 'Tareo',
    description: 'Horas del turno por trabajador, OT y proceso',
    icon: 'timer',
    permission: 'production.labor.view',
  },
  {
    to: '/labor/photos',
    label: 'Fotografías de planta',
    shortLabel: 'Fotografías',
    description: 'Fotos del día y su distribución a las OT según el tareo',
    icon: 'image',
    permission: 'production.labor.view',
    requiredPermissions: ['photos.view'],
  },
  {
    to: '/reports',
    label: 'Reportes',
    description: 'Entregables con el avance documentado de cada OT',
    icon: 'reports',
    permission: 'reports.view',
  },
  {
    to: '/settings',
    label: 'Administración',
    description: 'Usuarios, roles, módulos y reportes de soporte',
    icon: 'settings',
    permission: 'users.manage',
    utility: true,
  },
]

/** Sin grupos: la barra del sistema TSM Core muestra los ocho módulos de planta uno al lado del otro. */
export const NAV_GROUPS: NavGroup[] = []

/**
 * Módulos de oficina que pasan al ERP (división del 2026-12-09). Ya no están en la barra del MES, pero sus
 * pantallas y su backend siguen vivos hasta que el ERP pase la paridad: se entra por su dirección, el marcador
 * sigue enviando aquí y el soporte los reconoce. No se usan para el menú ni para la búsqueda rápida.
 */
export const ERP_PENDING_ITEMS: NavItem[] = [
  {
    to: '/production-personnel',
    label: 'Personal de producción',
    description: 'Altas, puestos, jornales y disponibilidad del equipo',
    icon: 'people',
    permission: 'users.manage',
  },
  {
    to: '/attendance',
    label: 'Control de asistencia',
    shortLabel: 'Asistencia',
    description: 'Quién está en planta, marcaciones y alertas del día',
    icon: 'clock',
    permission: 'attendance.view',
  },
  {
    to: '/hours-comparison',
    label: 'Comparación de horas',
    description: 'Horas del marcador frente a horas cargadas a OT',
    icon: 'activity',
    permission: 'attendance.labor.compare',
  },
  {
    to: '/warehouse',
    label: 'Almacén',
    description: 'Lo solicitado, lo entregado y lo pendiente por OT',
    icon: 'warehouse',
    permission: 'warehouse.view',
    matchPrefix: true,
  },
  {
    to: '/requirements',
    label: 'Requerimientos',
    description: 'Compras y servicios pendientes por OT, con su estado',
    icon: 'purchase',
    permission: 'requirements.view',
    matchPrefix: true,
  },
]

export const NAV_ITEMS: NavItem[] = [...TOP_LEVEL_ITEMS, ...NAV_GROUPS.flatMap((group) => group.items)]

/** Todo lo que el MES todavía sirve: primero lo de la barra, después lo que pasa al ERP. */
export const ALL_MODULES: NavItem[] = [...NAV_ITEMS, ...ERP_PENDING_ITEMS]

export function canAccessModule(user: CurrentUser | null, item: NavItem): boolean {
  return hasCapability(user, item.permission) && (item.requiredPermissions || []).every((permission) => hasCapability(user, permission))
}

export function moduleDescription(to: string): string {
  return ALL_MODULES.find((item) => item.to === to)?.description ?? ''
}

export function isModuleRoot(pathname: string): boolean {
  return pathname === '/profile' || ALL_MODULES.some((item) => item.to === pathname)
}

export function visibleTopLevel(user: CurrentUser | null): NavItem[] {
  return TOP_LEVEL_ITEMS.filter((item) => canAccessModule(user, item))
}

export function visibleGroups(user: CurrentUser | null): NavGroup[] {
  return NAV_GROUPS
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccessModule(user, item)),
    }))
    .filter((group) => group.items.length > 0)
}

export function navTrail(pathname: string): { area: string; module: string; to: string } | null {
  const top = TOP_LEVEL_ITEMS.find((item) => owns(item, pathname))
  if (top) return { area: 'Operación', module: top.label, to: top.to }
  for (const group of NAV_GROUPS) {
    const item = group.items.find((candidate) => owns(candidate, pathname))
    if (item) return { area: group.label, module: item.label, to: item.to }
  }
  const pending = ERP_PENDING_ITEMS.find((item) => owns(item, pathname))
  if (pending) return { area: 'Pasa al ERP', module: pending.label, to: pending.to }
  return null
}

function owns(item: NavItem, pathname: string): boolean {
  if (item.matchPrefix && (pathname === item.to || pathname.startsWith(`${item.to}/`))) return true
  if (pathname === item.to) return true
  return (item.ownedPrefixes || []).some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  )
}

interface AppMenuProps {
  user: CurrentUser
  onNavigate: () => void
  railIcons?: boolean
  topBar?: boolean
}

export function AppMenu({ user, onNavigate, railIcons = false, topBar = false }: AppMenuProps) {
  const topLevel = visibleTopLevel(user)
  const groups = visibleGroups(user)
  const { pathname } = useLocation()
  const [pinnedGroup, setPinnedGroup] = useState<string | null>(null)
  const [hoverGroup, setHoverGroup] = useState<string | null>(null)
  const openGroup = pinnedGroup ?? (topBar ? hoverGroup : null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setPinnedGroup(null); setHoverGroup(null) }, [pathname, topBar])

  useEffect(() => {
    if (openGroup === null) return
    const close = () => { setPinnedGroup(null); setHoverGroup(null) }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (menuRef.current?.contains(document.activeElement)) document.getElementById(`nav-group-${openGroup}`)?.focus()
        close()
      }
    }
    function onPointer(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [openGroup])

  function activateLink() {
    setPinnedGroup(null)
    setHoverGroup(null)
    onNavigate()
  }

  return (
    <div className={`nav-groups${topBar ? ' nav-groups--preview' : ''}`} ref={menuRef}>
      {topLevel.filter((item) => !(topBar && item.utility)).map((item) => (
        <NavLink
          onPointerEnter={() => preloadRoute(item.to)}
          onFocus={() => preloadRoute(item.to)}
          key={item.to}
          to={item.to}
          aria-label={item.label}
          title={topBar ? item.label : undefined}
          end={!item.matchPrefix}
          onClick={activateLink}
          style={{ viewTransitionName: `nav-${item.to.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home'}` }}
          className={({ isActive }) => `appbar__item nav-toplevel ${isActive || owns(item, pathname) ? 'is-active' : ''}`}
        >
          {(railIcons || topBar) && <Icon className="nav-toplevel__icon" name={item.icon} />}
          <span>{topBar ? item.shortLabel ?? item.label : item.label}</span>
        </NavLink>
      ))}
      {groups.map((group) => {
        const active = group.items.some((item) => owns(item, pathname))
        const open = openGroup === group.id
        return (
          <div className={`nav-group${open ? ' is-open' : ''}`} key={group.id}
            onPointerEnter={event => { if (topBar && event.pointerType === 'mouse') setHoverGroup(group.id) }}
            onPointerLeave={() => setHoverGroup(current => current === group.id ? null : current)}>
            <button
              type="button"
              id={`nav-group-${group.id}`}
              className={`appbar__item nav-group__trigger ${active ? 'is-active' : ''}`}
              style={{ viewTransitionName: `nav-group-${group.id}` }}
              aria-label={group.label}
              aria-expanded={open}
              aria-controls={`nav-panel-${group.id}`}
              onClick={() => { setHoverGroup(null); setPinnedGroup(current => current === group.id ? null : group.id) }}
            >
              {(railIcons || topBar) && <Icon className="nav-group__icon" name={group.icon} />}
              <span>{group.label}</span>
              <Icon className={`nav-group__chevron${open ? ' is-open' : ''}`} name="chevronDown" />
            </button>

            <div
              id={`nav-panel-${group.id}`}
              className="nav-group__panel"
              role="group"
              aria-labelledby={`nav-group-${group.id}`}
              hidden={!open}
            >
              {!topBar && <p className="nav-group__title">{group.label}</p>}
              {group.items.map((item) => (
                <NavLink
          onPointerEnter={() => preloadRoute(item.to)}
          onFocus={() => preloadRoute(item.to)}
                  key={`${item.to}:${item.label}`}
                  to={item.to}
                  aria-label={topBar ? item.label : undefined}
                  end={!item.matchPrefix}
                  onClick={activateLink}
                  className={({ isActive }) => `nav-module ${isActive || owns(item, pathname) ? 'is-active' : ''}`}
                >
                  <span className="nav-module__icon" aria-hidden="true"><Icon name={item.icon} /></span>
                  <span className="nav-module__text">
                    <strong>{topBar ? item.shortLabel ?? item.label : item.label}</strong>
                    {!topBar && <small>{item.description}</small>}
                  </span>
                </NavLink>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}
