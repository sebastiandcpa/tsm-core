import type { CSSProperties } from 'react'
import type { ProductionProcessSummary } from '../../types/api'

// Same manufacturing process = same accent everywhere (route stepper, matrix
// header, KPI cards). Codes are free text from the process catalog, so this
// matches by keyword rather than assuming a fixed enum/ordering.
const PROCESS_ACCENTS: Array<[RegExp, string]> = [
  [/habilit/i, 'var(--tsm-process-habilitado)'],
  [/armad/i, 'var(--tsm-process-armado)'],
  [/soldad/i, 'var(--tsm-process-soldadura)'],
  [/limpi/i, 'var(--tsm-process-limpieza)'],
  [/liber/i, 'var(--tsm-process-liberacion)'],
  [/galvaniz/i, 'var(--tsm-process-galvanizado)'],
  [/pintur/i, 'var(--tsm-process-pintura)'],
]

function resolveProcessAccent(code: string): string {
  const match = PROCESS_ACCENTS.find(([pattern]) => pattern.test(code))
  return match ? match[1] : 'var(--tsm-process-fallback)'
}

export function ProcessStrip({ processes, routeNames }: {
  processes: ProductionProcessSummary[]
  routeNames: string[]
}) {
  if (processes.length === 0) {
    return (
      <div className="process-strip process-strip--empty">
        <span>{routeNames[0] || 'Ruta sin procesos medibles'}</span>
      </div>
    )
  }
  return (
    <div className="process-strip" aria-label="Avance de procesos de la ruta">
      {processes.map((process) => (
        <div
          className="process-step"
          key={process.code}
          title={`${process.name}: ${process.progress.toFixed(1)}%`}
          style={{ '--process-accent': resolveProcessAccent(process.code) } as CSSProperties}
        >
          <span className={process.progress >= 99.95 ? 'is-complete' : process.progress > 0 ? 'is-active' : ''}>
            {process.progress >= 99.95 ? '✓' : process.progress > 0 ? '•' : ''}
          </span>
          <div><strong>{process.name}</strong><small>{process.progress.toFixed(0)}%</small></div>
        </div>
      ))}
    </div>
  )
}
