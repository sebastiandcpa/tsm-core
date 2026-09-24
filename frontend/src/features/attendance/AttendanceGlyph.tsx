/** Nueve símbolos de asistencia con el mismo peso y una pequeña placa de color. */

export type AttendanceGlyphName =
  | 'jornada' | 'tareo' | 'historico' | 'calendario' | 'reportes'
  | 'personal' | 'horario' | 'terminal' | 'incidencia'

const PATHS: Record<AttendanceGlyphName, React.ReactNode> = {
  jornada: <>
    <circle cx="10" cy="10" r="7.2" />
    <path d="M10 5.7v4.5l3.1 1.9" strokeWidth="2" />
    <circle cx="10" cy="10" r=".8" fill="currentColor" stroke="none" />
  </>,

  tareo: <>
    <rect x="2.9" y="3.2" width="14.2" height="13.6" rx="1.8" />
    <path d="M2.9 7.6h14.2M7.6 7.6v9.2M12.3 7.6v9.2M2.9 12.2h14.2" />
  </>,

  historico: <>
    <path d="M5 4.5v11.2M8 5.5h8M8 10h6M8 14.5h8" />
    <circle cx="5" cy="5.5" r="1" fill="currentColor" stroke="none" />
    <circle cx="5" cy="10" r="1" fill="currentColor" stroke="none" />
    <circle cx="5" cy="14.5" r="1" fill="currentColor" stroke="none" />
  </>,

  calendario: <>
    <rect x="2.9" y="4.5" width="14.2" height="12.5" rx="2" />
    <path d="M2.9 8.4h14.2M6.6 2.9v3.3M13.4 2.9v3.3" />
    <path d="m7 12.5 1.7 1.6 3.8-3.8" strokeWidth="2" />
  </>,

  reportes: <>
    <rect x="3" y="3" width="14" height="14" rx="2" />
    <path d="M6.2 7.2h7.6M6.2 10h4.7M6.2 13h2.2M11.3 13.3l1.6 1.4 2.3-3" strokeWidth="1.8" />
  </>,

  personal: <>
    <circle cx="8" cy="7" r="2.8" />
    <path d="M2.9 16.5c.3-2.8 2.3-4.7 5.1-4.7s4.8 1.9 5.1 4.7H2.9ZM14.2 4.6a2.8 2.8 0 0 1 0 5.4M14.3 12c1.7.4 2.8 2.1 2.8 4.5" />
  </>,

  horario: <>
    <path d="M3 5.2h14M3 10h6M3 14.8h5" />
    <circle cx="13.6" cy="12.9" r="3.9" />
    <path d="M13.6 10.9v2.1l1.4.9" strokeWidth="1.8" />
  </>,

  terminal: <>
    <rect x="3.1" y="2.9" width="10.4" height="14.2" rx="2" />
    <path d="M6 6.3h4.6M6.5 14h3.5M16 6.5a5.5 5.5 0 0 1 0 7" />
    <circle cx="8.3" cy="10.2" r="1.3" fill="currentColor" stroke="none" />
  </>,

  incidencia: <>
    <path d="M10 2.8 18 16.6H2L10 2.8Z" />
    <path d="M10 7.3v4.5" strokeWidth="2" />
    <circle cx="10" cy="14" r=".9" fill="currentColor" stroke="none" />
  </>,
}

export function AttendanceGlyph({ name, size = 17 }: { name: AttendanceGlyphName; size?: number }) {
  return (
    <svg
      className="attendance-glyph"
      viewBox="0 0 20 20"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >{PATHS[name]}</svg>
  )
}

/** Acento de navegación de cada vista. */
export type AttendanceTone = 'brand' | 'info' | 'alt' | 'warning'
