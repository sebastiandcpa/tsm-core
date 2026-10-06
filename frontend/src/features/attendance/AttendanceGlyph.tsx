import { Icon, type IconName } from '../../shared/ui/Icon'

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
  terminal: 'terminal',
  incidencia: 'warning',
}

export function AttendanceGlyph({ name, size = 17 }: { name: AttendanceGlyphName; size?: number }) {
  return <Icon name={ICONS[name]} size={size} className="attendance-glyph" />
}

export type AttendanceTone = 'brand' | 'info' | 'alt' | 'warning'
