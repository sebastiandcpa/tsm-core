import { Fragment, type CSSProperties } from 'react'
import type { ProductionProcessSummary } from '../types'
import { processIdentity, stepNumber } from '../../../shared/ui/processIdentity'

interface ProductionRouteStripProps {
  steps: Array<{ code: string; name: string }>
  processes: ProductionProcessSummary[]
  routeNames: string[]
}

// Historical "REGLAS DE FLUJO" band: the numbered manufacturing sequence on the
// left, and — instead of the legacy validation-alert panel, which has no
// equivalent in the current API — the real per-process progress of the lot.
export function ProductionRouteStrip({ steps, processes, routeNames }: ProductionRouteStripProps) {
  const routeLabel = routeNames.length > 0 ? routeNames.join(' · ') : 'Sin ruta asignada'

  return (
    <section className="production-operation-strip" aria-label="Ruta de fabricación y avance por proceso">
      <article className="production-panel production-flow-panel">
        <header>
          <p>Reglas de flujo</p>
          <small title={routeLabel}>{routeLabel}</small>
        </header>
        <div className="production-flow">
          {steps.length === 0 && <p className="production-panel__note">Esta orden no tiene procesos de ruta registrados.</p>}
          {steps.map((step, index) => (
            <Fragment key={step.code}>
              <span
                className="production-flow__step"
                style={{ '--process-accent': processIdentity(step.code, step.name).accent } as CSSProperties}
              >
                <i>{stepNumber(index)}</i>
                <small title={step.name}>{step.name}</small>
              </span>
              {index < steps.length - 1 && <b aria-hidden="true">→</b>}
            </Fragment>
          ))}
        </div>
      </article>

      <article className="production-panel production-process-panel">
        <header>
          <p>Avance por proceso</p>
          <small>Promedio de elementos</small>
        </header>
        <div className="production-process-list">
          {processes.length === 0 && <p className="production-panel__note">Sin avances de proceso registrados.</p>}
          {processes.map((process) => {
            const identity = processIdentity(process.code, process.name)
            return (
              <div key={process.code} style={{ '--process-accent': identity.accent } as CSSProperties}>
                <span title={process.name}>{identity.short}</span>
                <i><b style={{ width: `${Math.max(0, Math.min(process.progress, 100))}%` }} /></i>
                <strong>{process.progress.toFixed(0)}%</strong>
              </div>
            )
          })}
        </div>
      </article>
    </section>
  )
}
