import type { ProductionProcessSummary } from '../../types/api'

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
        <div className="process-step" key={process.code} title={`${process.name}: ${process.progress.toFixed(1)}%`}>
          <span className={process.progress >= 99.95 ? 'is-complete' : process.progress > 0 ? 'is-active' : ''}>
            {process.progress >= 99.95 ? '✓' : process.progress > 0 ? '•' : ''}
          </span>
          <div><strong>{process.name}</strong><small>{process.progress.toFixed(0)}%</small></div>
        </div>
      ))}
    </div>
  )
}
