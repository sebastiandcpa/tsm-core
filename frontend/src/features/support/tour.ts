import { visibleGroups, visibleTopLevel, type NavItem } from '../../app/layouts/AppSidebar'
import { hasCapability } from '../../shared/session/policy'
import type { CurrentUser } from '../../shared/types'

export const WELCOME_TOUR = 'bienvenida'

export interface TourModule {
  label: string
  description: string
  can: string | null
}

export interface TourStep {
  id: string
  title: string
  body: string
  /** Elementos a señalar, en orden de preferencia. Vacío: tarjeta centrada. */
  targets: string[]
  /** Si el elemento no está a la vista (menú plegado en móvil), se señala éste. */
  fallbackTargets?: string[]
  fallbackNote?: string
  /** Qué puede hacer la persona en el módulo señalado. */
  can?: string | null
  /** Los módulos de un grupo del menú. */
  modules?: TourModule[]
}

/**
 * Qué puede hacer la persona en cada módulo, dicho según sus permisos. Sin
 * línea para quien sólo consulta lo que la descripción del menú ya dice.
 */
function capabilityLine(item: NavItem, user: CurrentUser): string | null {
  const can = (permission: string) => hasCapability(user, permission)
  switch (item.to) {
    case '/orders':
      return can('ot.create') ? 'Puedes crear OT y editar su información.' : 'Puedes consultar las OT y su información.'
    case '/production':
      return can('production.edit') ? 'Puedes registrar el avance por proceso.' : 'Puedes seguir el avance por proceso.'
    case '/planning':
      return can('planning.edit') ? 'Puedes programar fechas y prioridades.' : 'Puedes consultar la programación.'
    case '/labor':
      return can('production.labor.manage') ? 'Puedes registrar las horas del turno.' : 'Puedes consultar las horas registradas.'
    case '/attendance':
      return can('attendance.justify') ? 'Puedes justificar jornadas y administrar el padrón.' : 'Puedes consultar presencia y marcaciones.'
    case '/requirements':
      if (can('requirements.create')) return 'Puedes crear requerimientos y seguir su estado.'
      return can('requirements.status') ? 'Puedes actualizar el estado de los requerimientos.' : 'Puedes consultar los requerimientos.'
    case '/warehouse':
      return can('warehouse.movements.create') ? 'Puedes registrar entregas y movimientos.' : 'Puedes consultar saldos y movimientos.'
    case '/reports':
      return can('reports.generate') ? 'Puedes generar y exportar reportes.' : 'Puedes consultar los reportes.'
    case '/settings':
      return can('support.manage')
        ? 'Aquí creas usuarios, asignas roles y atiendes los reportes de soporte.'
        : 'Aquí creas usuarios y asignas roles.'
    default:
      return null
  }
}

function moduleOf(item: NavItem, user: CurrentUser): TourModule {
  return { label: item.label, description: item.description, can: capabilityLine(item, user) }
}

// En celular el menú ☰ está abajo, en el botón «Menú» de la barra inferior.
const MENU_FALLBACK = ['.appbar__apps', '.mobile-dock__menu']
const MENU_NOTE = 'Lo encuentras en el menú ☰.'

/**
 * El recorrido se arma con los módulos que la persona realmente ve —los
 * mismos filtros que dibujan el menú—, no con un guion por rol. Si un rol
 * gana o pierde un módulo, el recorrido cambia solo.
 */
export function buildTourSteps(user: CurrentUser, roleLabel: string): TourStep[] {
  const topLevel = visibleTopLevel(user)
  const groups = visibleGroups(user)
  const total = topLevel.length + groups.reduce((sum, group) => sum + group.items.length, 0)
  const firstName = user.display_name.trim().split(/\s+/)[0] || user.display_name

  const steps: TourStep[] = [{
    id: 'welcome',
    title: `Te damos la bienvenida, ${firstName}`,
    body: total > 0
      ? `${roleLabel ? `Tu rol es ${roleLabel}. ` : ''}Tienes ${total} ${total === 1 ? 'módulo disponible' : 'módulos disponibles'}. Te mostramos dónde está cada uno; son menos de dos minutos.`
      : `${roleLabel ? `Tu rol es ${roleLabel}. ` : ''}Todavía no tienes módulos asignados. Te mostramos lo básico de la barra.`,
    targets: [],
  }]

  for (const item of topLevel) {
    const module = moduleOf(item, user)
    steps.push({
      id: `module:${item.to}`,
      title: item.label,
      body: module.description,
      can: module.can,
      targets: [`.appbar__menu a.nav-toplevel[href="${item.to}"]`],
      fallbackTargets: MENU_FALLBACK,
      fallbackNote: MENU_NOTE,
    })
  }

  for (const group of groups) {
    steps.push({
      id: `group:${group.id}`,
      title: group.label,
      body: group.items.length === 1
        ? 'Este menú guarda un módulo para ti:'
        : `Este menú guarda ${group.items.length} módulos para ti:`,
      modules: group.items.map((item) => moduleOf(item, user)),
      targets: [`#nav-group-${group.id}`],
      fallbackTargets: MENU_FALLBACK,
      fallbackNote: MENU_NOTE,
    })
  }

  steps.push(
    {
      id: 'bell',
      title: 'Avisos',
      body: 'La campana te avisa de lo que te toca: cambios en tus OT, alertas de tu área y las respuestas a tus reportes.',
      targets: ['.notifications__trigger'],
    },
    {
      id: 'help',
      title: 'Ayuda',
      body: 'Si algo no funciona, está lento o se te ocurre una mejora, cuéntanos desde aquí. También puedes repetir este recorrido cuando quieras.',
      // En celular la ayuda vive dentro de «Tu perfil», detrás del avatar.
      targets: ['[data-tour="help"]', '.appbar__me'],
    },
    {
      id: 'profile',
      title: 'Mi perfil',
      body: 'Tus datos, tu contraseña y el estado de tus reportes. Listo, ya puedes empezar.',
      targets: ['.appbar__user', '.appbar__me'],
    },
  )
  return steps
}
