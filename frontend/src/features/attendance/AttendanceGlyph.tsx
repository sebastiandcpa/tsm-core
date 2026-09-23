/**
 * Iconos propios del control de asistencia.
 *
 * El resto del sistema usa el juego general de `shared/ui/Icon`, que es
 * deliberadamente neutro. Aquí no alcanzaba: «Terminales» con un pulso de
 * actividad, «Incidencias» con un triángulo de advertencia o «Histórico» con
 * una hoja no dicen nada de este módulo, y son los mismos glifos que se ven en
 * cualquier producto. Estos están dibujados para lo que hay detrás de cada
 * vista: la jornada, los tramos apilados del histórico, el día marcado del
 * calendario, el lector de la puerta, la bandera de lo que falta revisar.
 *
 * Mismo sistema para los siete: lienzo de 20, trazo de 1.6 —2.6 cuando el
 * trazo *es* una barra—, remates redondos y sin relleno, para que a 17 px
 * pesen igual entre ellos y al lado de los del sistema.
 */

export type AttendanceGlyphName =
  | 'jornada' | 'historico' | 'calendario' | 'reportes'
  | 'personal' | 'terminal' | 'incidencia'

const PATHS: Record<AttendanceGlyphName, React.ReactNode> = {
  /** La jornada en curso: un reloj con la aguja en la hora de planta. */
  jornada: <>
    <circle cx="10" cy="10" r="7.1" />
    <path d="M10 5.9V10l2.9 1.8" />
  </>,

  /** Jornadas apiladas: los mismos tramos que dibuja la tabla del día. */
  historico: <>
    <path d="M4.6 6.2h6.8" strokeWidth="2.6" />
    <path d="M7.4 10h8" strokeWidth="2.6" />
    <path d="M4.6 13.8h5.4" strokeWidth="2.6" />
  </>,

  /** El mes con un día marcado: el feriado es lo que se viene a poner. */
  calendario: <>
    <rect x="3.2" y="4.8" width="13.6" height="12" rx="2.3" />
    <path d="M3.2 8.6h13.6" />
    <path d="M7 3.3v2.8M13 3.3v2.8" />
    <circle cx="7.4" cy="12.5" r="1.15" fill="currentColor" stroke="none" />
  </>,

  /** El reporte que se descarga: la hoja con las horas resumidas. */
  reportes: <>
    <path d="M5.4 3.4h5.9l3.3 3.3v9.9a1.6 1.6 0 0 1-1.6 1.6H5.4a1.6 1.6 0 0 1-1.6-1.6V5a1.6 1.6 0 0 1 1.6-1.6Z" />
    <path d="M11.1 3.4v3.4h3.5" />
    <path d="M6.9 14.6v-2.2M9.8 14.6v-4M12.7 14.6v-1.3" strokeWidth="1.8" />
  </>,

  /** Quiénes marcan. */
  personal: <>
    <circle cx="8.2" cy="7.7" r="2.9" />
    <path d="M3.4 16.6c0-2.65 2.15-4.8 4.8-4.8s4.8 2.15 4.8 4.8" />
    <path d="M14 6.6a2.7 2.7 0 0 1 0 5.1" />
    <path d="M14.7 12.9c1.2.8 1.9 2.1 1.9 3.7" />
  </>,

  /** El lector de la puerta, con la señal que entrega al agente. */
  terminal: <>
    <rect x="3.3" y="3.1" width="8.6" height="13.8" rx="2.1" />
    <path d="M6 6.6h3.2" />
    <circle cx="7.6" cy="11.6" r="1.9" />
    <path d="M14.4 7.9a4.3 4.3 0 0 1 0 4.9" />
    <path d="M16.6 5.9a7.2 7.2 0 0 1 0 8.9" />
  </>,

  /** Lo que queda marcado para revisar. */
  incidencia: <>
    <path d="M5.5 17.4V3.2" />
    <path d="M5.5 4.3h8.9l-1.9 2.9 1.9 2.9H5.5" />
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

/**
 * Acento de cada vista. No es decoración: es la señal de en qué parte del
 * módulo está uno —operación, sistema, calendario, revisión— y aparece sólo
 * en dos sitios, la pestaña activa y la cabecera del panel, para que siga
 * significando algo.
 */
export type AttendanceTone = 'brand' | 'info' | 'alt' | 'warning'

/** Cabecera de panel: el glifo de la vista en su placa, y el título. */
export function AttendanceHeading({ glyph, tone, children }: {
  glyph: AttendanceGlyphName
  tone: AttendanceTone
  children: React.ReactNode
}) {
  return (
    <div className={`attendance-register__heading is-${tone}`}>
      <span className="attendance-glyph-chip"><AttendanceGlyph name={glyph} size={18} /></span>
      <h2>{children}</h2>
    </div>
  )
}
