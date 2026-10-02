import { useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import type { CurrentUser } from '../../shared/types'
import { hasCapability } from '../../shared/session/policy'
import { Icon, type IconName } from '../../shared/ui/Icon'

export interface NavItem {
  to: string
  label: string
  /**
   * La descripción única del módulo: el desplegable del menú, el subtítulo de
   * su página y el recorrido de bienvenida leen este mismo texto. Frase
   * nominal, sin punto final, de 60 caracteres como máximo y sin jerga
   * (docs/TIPOGRAFIA_MODULOS_AUDITORIA.md §5).
   */
  description: string
  icon: IconName
  /** Permission the backend enforces on this section's data. */
  permission: string
  /** Additional permissions required by the same backend route. */
  requiredPermissions?: string[]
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

export interface NavGroup {
  id: string
  label: string
  icon: IconName
  items: NavItem[]
}

/**
 * Módulos de primer nivel: enlaces directos en la barra, sin desplegable.
 * Son las cuatro pantallas de uso diario, así que quedan siempre visibles en
 * vez de esconderse detrás de una categoría ("Operaciones") que no aportaba
 * información.
 *
 * Cada módulo declara el permiso que lo hace visible, y esos permisos son los
 * mismos que `utils/rbac_catalog.MODULE_CATALOG` define en el backend: la
 * matriz de acceso del proyecto es la única fuente. Ocultar el enlace NO
 * sustituye la autorización del backend, que sigue rechazando la petición
 * igual.
 */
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
    description: 'Plazos, avance y estado de cada OT',
    icon: 'orders',
    permission: 'ot.view',
    matchPrefix: true,
  },
  {
    // Único módulo de producción del menú. "Producción por OT" no es un
    // módulo aparte: es el nivel interno que se abre al elegir una OT en
    // el seguimiento, así que sus rutas pertenecen a esta entrada y no
    // encienden un segundo item.
    to: '/production',
    label: 'Producción',
    description: 'Avance por proceso y bloqueos de cada OT',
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
]

/**
 * Módulos secundarios, agrupados por el área que los usa.
 *
 * "Recursos" reunía personal, asistencia, tareo, almacén y requerimientos en
 * la misma gaveta, y esas cinco pantallas no se parecen: tres hablan de gente
 * y dos de material. Quien busca las horas de un trabajador y quien busca un
 * insumo no están haciendo el mismo trabajo, así que ahora cada uno abre su
 * propio menú.
 *
 * Un grupo sin ningún módulo permitido no se dibuja.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'personal',
    label: 'Personal',
    icon: 'people',
    items: [
      {
        to: '/production-personnel',
        label: 'Personal de producción',
        description: 'Altas, puestos, jornales y disponibilidad del equipo',
        icon: 'people',
        permission: 'users.manage',
      },
      {
        // Módulo independiente del MES: permiso propio, concedido a RR. HH.,
        // Gerencia, Administración y el administrador del sistema
        // (utils/rbac_catalog.MODULE_CATALOG). Para RR. HH. es su única
        // pantalla, así que también es su destino al entrar: HomeRedirect
        // resuelve al primer módulo que el usuario realmente tiene.
        to: '/attendance',
        label: 'Control de asistencia',
        description: 'Quién está en planta, marcaciones y alertas del día',
        icon: 'clock',
        permission: 'attendance.view',
      },
      {
        // Lo llena el coordinador de planta al cierre del turno: horas por OT
        // y proceso. El costo de esas horas vive detrás de otro permiso.
        to: '/labor',
        label: 'Tareo de producción',
        description: 'Horas del turno por trabajador, OT y proceso',
        icon: 'timer',
        permission: 'production.labor.view',
      },
      {
        to: '/labor/photos',
        label: 'Fotografías de planta',
        description: 'Fotos del día y su distribución a las OT según el tareo',
        icon: 'image',
        permission: 'production.labor.view',
        requiredPermissions: ['photos.view'],
      },
      {
        // Lee lado a lado el marcador y el tareo por OT del obrero de
        // producción. No une los módulos: cada uno sigue con sus datos.
        to: '/hours-comparison',
        label: 'Comparación de horas',
        description: 'Horas del marcador frente a horas cargadas a OT',
        icon: 'activity',
        permission: 'attendance.labor.compare',
      },
    ],
  },
  {
    // Lo que entra y sale del taller: lo que hay guardado y lo que se pide.
    id: 'materiales',
    label: 'Materiales',
    icon: 'warehouse',
    items: [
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
    ],
  },
  {
    id: 'gestion',
    label: 'Gestión',
    icon: 'settings',
    items: [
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
      },
    ],
  },
]

/** Lista plana, en el mismo orden en que aparecen en la barra. */
export const NAV_ITEMS: NavItem[] = [...TOP_LEVEL_ITEMS, ...NAV_GROUPS.flatMap((group) => group.items)]

export function canAccessModule(user: CurrentUser | null, item: NavItem): boolean {
  return hasCapability(user, item.permission) && (item.requiredPermissions || []).every((permission) => hasCapability(user, permission))
}

/** Subtítulo de la página de un módulo: el mismo texto del menú. */
export function moduleDescription(to: string): string {
  return NAV_ITEMS.find((item) => item.to === to)?.description ?? ''
}

/**
 * La pantalla principal de un módulo (o Mi perfil). Ahí el título de la
 * página ya dice dónde se está; en las internas —detalle de OT, formularios—
 * el título es otra cosa y el nombre del módulo orienta.
 */
export function isModuleRoot(pathname: string): boolean {
  return pathname === '/profile' || NAV_ITEMS.some((item) => item.to === pathname)
}

/** Módulos de primer nivel que el usuario puede ver. */
export function visibleTopLevel(user: CurrentUser | null): NavItem[] {
  return TOP_LEVEL_ITEMS.filter((item) => canAccessModule(user, item))
}

/** Grupos con al menos un módulo permitido, ya filtrados. */
export function visibleGroups(user: CurrentUser | null): NavGroup[] {
  return NAV_GROUPS
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccessModule(user, item)),
    }))
    .filter((group) => group.items.length > 0)
}

/**
 * Área y módulo de la ruta actual («Personal › Tareo de producción»). Lo usa
 * la barra superior cuando el menú va al costado: ahí los nombres de los
 * módulos no están a la vista y la ruta orienta.
 */
export function navTrail(pathname: string): { area: string; module: string } | null {
  const top = TOP_LEVEL_ITEMS.find((item) => owns(item, pathname))
  if (top) return { area: 'Operación', module: top.label }
  for (const group of NAV_GROUPS) {
    const item = group.items.find((candidate) => owns(candidate, pathname))
    if (item) return { area: group.label, module: item.label }
  }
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
  /**
   * Menú al costado (Preferencias): el riel muestra el ícono de cada módulo.
   * Arriba el primer nivel sigue siendo sólo texto.
   */
  railIcons?: boolean
}

/**
 * Menú de módulos de la barra de aplicación: los cuatro módulos de uso diario
 * como enlaces directos, seguidos de Personal, Materiales y Gestión como
 * desplegables.
 * Por debajo de 1120px el mismo marcado se convierte en el cajón lateral,
 * donde los desplegables se comportan como acordeón.
 */
export function AppMenu({ user, onNavigate, railIcons = false }: AppMenuProps) {
  const topLevel = visibleTopLevel(user)
  const groups = visibleGroups(user)
  const { pathname } = useLocation()
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // Navegar cierra el desplegable: dejarlo abierto tapa la página recién
  // abierta.
  useEffect(() => { setOpenGroup(null) }, [pathname])

  // Un desplegable sin salida de teclado es una trampa.
  useEffect(() => {
    if (openGroup === null) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenGroup(null)
    }
    function onPointer(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setOpenGroup(null)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [openGroup])

  const toggle = useCallback((id: string) => {
    setOpenGroup((current) => (current === id ? null : id))
  }, [])

  return (
    <div className="nav-groups" ref={menuRef}>
      {topLevel.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={!item.matchPrefix}
          onClick={onNavigate}
          className={({ isActive }) => `appbar__item nav-toplevel ${isActive || owns(item, pathname) ? 'is-active' : ''}`}
        >
          {railIcons && <Icon className="nav-toplevel__icon" name={item.icon} />}
          <span>{item.label}</span>
        </NavLink>
      ))}
      {groups.map((group) => {
        const active = group.items.some((item) => owns(item, pathname))
        const open = openGroup === group.id
        return (
          <div className={`nav-group${open ? ' is-open' : ''}`} key={group.id}>
            <button
              type="button"
              id={`nav-group-${group.id}`}
              className={`appbar__item nav-group__trigger ${active ? 'is-active' : ''}`}
              aria-label={group.label}
              aria-expanded={open}
              aria-controls={`nav-panel-${group.id}`}
              onClick={() => toggle(group.id)}
            >
              {railIcons && <Icon className="nav-group__icon" name={group.icon} />}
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
              <p className="nav-group__title">{group.label}</p>
              {group.items.map((item) => (
                <NavLink
                  key={`${item.to}:${item.label}`}
                  to={item.to}
                  end={!item.matchPrefix}
                  onClick={onNavigate}
                  className={({ isActive }) => `nav-module ${isActive || owns(item, pathname) ? 'is-active' : ''}`}
                >
                  <span className="nav-module__icon" aria-hidden="true"><Icon name={item.icon} /></span>
                  <span className="nav-module__text">
                    <strong>{item.label}</strong>
                    <small>{item.description}</small>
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
