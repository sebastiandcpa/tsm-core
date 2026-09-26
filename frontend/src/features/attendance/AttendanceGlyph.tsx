import { Icon, type IconName } from '../../shared/ui/Icon'

/**
 * Nueve símbolos de asistencia, del mismo juego que el resto del MES (IBM
 * Carbon) y con una pequeña placa de color que pone la vista.
 */
export type AttendanceGlyphName =
  | 'jornada' | 'tareo' | 'historico' | 'calendario' | 'reportes'
  | 'personal' | 'horario' | 'terminal' | 'incidencia'

const ICONS: Record<AttendanceGlyphName, IconName> = {
  jornada: 'clock',
  tareo: 'table',
  historico: 'history',
  calendario: 'calendar',
  reportes: 'reports',
  personal: 'people',
  horario: 'schedule',
  // El terminal de la puerta lee huellas: el ícono lo dice.
  terminal: 'terminal',
  incidencia: 'warning',
}

export function AttendanceGlyph({ name, size = 17 }: { name: AttendanceGlyphName; size?: number }) {
  return <Icon name={ICONS[name]} size={size} className="attendance-glyph" />
}

/** Acento de navegación de cada vista. */
export type AttendanceTone = 'brand' | 'info' | 'alt' | 'warning'
