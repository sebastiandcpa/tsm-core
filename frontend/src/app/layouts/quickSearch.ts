import type { CurrentUser } from '../../shared/types'
import type { IconName } from '../../shared/ui/Icon'
import { hasCapability } from '../../shared/session/policy'
import { NAV_ITEMS, canAccessModule } from './AppSidebar'

export interface QuickDestination {
  label: string
  detail: string
  to: string
  icon: IconName
  kind: 'Módulo' | 'Acceso directo'
  keywords: string[]
  permission?: string
}

const MODULE_KEYWORDS: Record<string, string[]> = {
  '/dashboard': ['inicio', 'indicadores', 'alertas'],
  '/orders': ['ordenes', 'trabajos', 'catalogo ot'],
  '/production': ['fabricacion', 'avance de produccion', 'seguimiento'],
  '/planning': ['planificacion', 'fechas', 'carga por proceso'],
  '/production-personnel': ['trabajadores', 'equipo de planta', 'jornales'],
  '/attendance': ['asistencia', 'marcaciones', 'quien esta en planta'],
  '/labor': ['horas hombre', 'horas por ot', 'tareo'],
  '/labor/photos': ['fotografías', 'fotos', 'fotos del día', 'bandeja fotográfica'],
  '/hours-comparison': ['comparar horas', 'marcador y tareo'],
  '/warehouse': ['almacen', 'materiales', 'abastecimiento'],
  '/requirements': ['compras', 'servicios', 'solicitudes'],
  '/reports': ['reportes', 'informes', 'entregables'],
  '/settings': ['administracion', 'usuarios', 'roles', 'permisos'],
}

const DIRECT_DESTINATIONS: QuickDestination[] = [
  {
    label: 'Cambiar contraseña',
    detail: 'Mi perfil · Seguridad de la cuenta',
    to: '/profile?section=security',
    icon: 'access',
    kind: 'Acceso directo',
    keywords: ['contraseña', 'cambiar clave', 'actualizar contraseña', 'seguridad de la cuenta'],
  },
  {
    label: 'Mi perfil',
    detail: 'Datos, roles y módulos de tu cuenta',
    to: '/profile',
    icon: 'profile',
    kind: 'Acceso directo',
    keywords: ['perfil', 'mi cuenta', 'datos personales'],
  },
  {
    label: 'Ayuda y reportes',
    detail: 'Mi perfil · Ayuda y reportes',
    to: '/profile?section=support',
    icon: 'help',
    kind: 'Acceso directo',
    keywords: ['ayuda', 'soporte', 'mis reportes'],
  },
  {
    label: 'Crear nueva OT',
    detail: 'Órdenes de trabajo · Nueva OT',
    to: '/orders/new',
    icon: 'orders',
    kind: 'Acceso directo',
    keywords: ['nueva orden', 'crear orden', 'alta de ot'],
    permission: 'ot.create',
  },
]

export function normalizeQuickQuery(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim().replace(/\s+/g, ' ')
}

function matchScore(destination: QuickDestination, query: string): number {
  const label = normalizeQuickQuery(destination.label)
  const keywords = destination.keywords.map(normalizeQuickQuery)
  if (label === query) return 100
  if (keywords.includes(query)) return 95
  if (label.startsWith(query)) return 80
  if (keywords.some((keyword) => keyword.startsWith(query))) return 70
  if (label.includes(query)) return 60
  if (keywords.some((keyword) => keyword.includes(query))) return 50
  const words = query.split(' ')
  const corpus = normalizeQuickQuery(`${destination.label} ${destination.detail} ${destination.keywords.join(' ')}`)
  return words.every((word) => corpus.includes(word)) ? 30 : 0
}

export function quickDestinations(user: CurrentUser, input: string): QuickDestination[] {
  const query = normalizeQuickQuery(input)
  if (query.length < 2) return []
  const modules: QuickDestination[] = NAV_ITEMS
    .filter((item) => canAccessModule(user, item))
    .map((item) => ({
      label: item.label,
      detail: item.description,
      to: item.to,
      icon: item.icon,
      kind: 'Módulo',
      keywords: MODULE_KEYWORDS[item.to] ?? [],
    }))
  return [...DIRECT_DESTINATIONS.filter((item) => !item.permission || hasCapability(user, item.permission)), ...modules]
    .map((destination) => ({ destination, score: matchScore(destination, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.destination.label.localeCompare(b.destination.label, 'es'))
    .slice(0, 5)
    .map((entry) => entry.destination)
}

export function exactQuickDestination(user: CurrentUser, input: string): QuickDestination | null {
  const query = normalizeQuickQuery(input)
  if (query.length < 3) return null
  return quickDestinations(user, input).find((destination) => (
    normalizeQuickQuery(destination.label) === query || destination.keywords.some((word) => normalizeQuickQuery(word) === query)
  )) ?? null
}
