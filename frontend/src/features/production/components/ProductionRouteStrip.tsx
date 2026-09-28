import { Fragment, type CSSProperties } from 'react'
import type { ProductionProcessSummary } from '../types'
import { processIdentity, stepNumber } from '../../../shared/ui/processIdentity'
import { Icon } from '../../../shared/ui/Icon'

interface ProductionRouteRibbonProps {
  steps: Array<{ code: string; name: string; weight?: number | null }>
  routeLabel: string
  state?: 'ACTIVE' | 'DRAFT' | 'LEGACY' | 'UNCONFIGURED'
  totalWeight?: number
  showConfigure?: boolean
  canConfigure?: boolean
  configureReason?: string | null
  onConfigure?: (trigger: HTMLButtonElement) => void
}

/**
 * Ultra-compact 36px route & flow ribbon that sits cleanly above the matrix,
 * replacing the historical 220px-tall panel and saving over 200px of vertical height.
 */
export function ProductionRouteRibbon({
  steps,
  routeLabel,
  state = 'LEGACY',
  totalWeight,
  showConfigure = false,
  canConfigure = false,
  configureReason,
  onConfigure,
}: ProductionRouteRibbonProps) {
  const status = {
    ACTIVE: 'Activa',
    DRAFT: 'Borrador',
    LEGACY: 'Heredada',
    UNCONFIGURED: 'Sin configurar',
  }[state]
  const configureLabel = state === 'LEGACY' || state === 'UNCONFIGURED'
    ? 'Crear ruta propia'
    : 'Editar ruta'
  // A migrated OT has a route but no weights, and its total is 0 only because
  // nobody ever declared one. Printing that would read as a configured zero.
  const declaresWeights = steps.some((step) => step.weight != null)
  return (
    <div className="production-route-ribbon" aria-label="Ruta de fabricación">
      <div className="production-route-ribbon__tag" title={routeLabel}>
        <span>Ruta:</span>
        <strong>{routeLabel}</strong>
        <i className={`production-route-ribbon__state is-${state.toLowerCase()}`}>{status}</i>
      </div>

      <div className="production-route-ribbon__flow">
        {steps.length === 0 && (
          <span className="production-route-ribbon__empty">Sin secuencia registrada</span>
        )}
        {steps.map((step, index) => {
          const identity = processIdentity(step.code, step.name)
          return (
            <Fragment key={step.code}>
              <span
                className="production-route-ribbon__step"
                style={{ '--process-accent': identity.accent } as CSSProperties}
                title={`${stepNumber(index)} · ${step.name}${step.weight == null ? '' : ` · ${step.weight.toFixed(2)}%`}`}
              >
                <i className="production-route-ribbon__step-num">{stepNumber(index)}</i>
                <span className="production-route-ribbon__step-name">{step.name}</span>
                {step.weight != null && <b className="production-route-ribbon__step-weight">{step.weight.toFixed(2)}%</b>}
              </span>
              {index < steps.length - 1 && (
                <span className="production-route-ribbon__sep" aria-hidden="true">→</span>
              )}
            </Fragment>
          )
        })}
      </div>
      {totalWeight !== undefined && declaresWeights && (
        <span className={`production-route-ribbon__total ${totalWeight === 100 ? 'is-valid' : ''}`}>
          {totalWeight.toFixed(2)}%
        </span>
      )}
      {showConfigure && onConfigure && (
        <button
          type="button"
          className="production-route-ribbon__configure"
          disabled={!canConfigure}
          title={!canConfigure ? configureReason || 'La ruta no se puede modificar.' : undefined}
          onClick={(event) => onConfigure(event.currentTarget)}
        >
          {configureLabel}
        </button>
      )}
    </div>
  )
}

interface ProductionProcessSidebarProps {
  processes: ProductionProcessSummary[]
}

/**
 * Compact per-process progress widget positioned in the left rail below
 * Packing Lists y sites, utilizing previously empty sidebar space.
 */
export function ProductionProcessSidebar({ processes }: ProductionProcessSidebarProps) {
  return (
    <article className="production-rail production-process-sidebar" aria-label="Avance global por proceso">
      <header>
        <p><Icon name="activity" />Avance por proceso</p>
        <span>{processes.length}</span>
      </header>
      <div className="production-process-sidebar__list">
        {processes.length === 0 && (
          <p className="production-rail__empty">Sin avances de proceso registrados.</p>
        )}
        {processes.map((process) => {
          const identity = processIdentity(process.code, process.name)
          const pct = Math.max(0, Math.min(process.progress, 100))
          return (
            <div
              key={process.code}
              className="production-process-sidebar__row"
              style={{ '--process-accent': identity.accent } as CSSProperties}
            >
              <div className="production-process-sidebar__header">
                <span className="production-process-sidebar__label">{process.name}</span>
                <strong className="production-process-sidebar__pct">
                  {process.progress.toFixed(0)}%
                </strong>
              </div>
              <div className="production-process-sidebar__track">
                <div
                  className="production-process-sidebar__bar"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </article>
  )
}

interface ProductionRouteStripProps {
  steps: Array<{ code: string; name: string; weight?: number | null }>
  processes: ProductionProcessSummary[]
  routeNames: string[]
}

/**
 * Kept for backward compatibility if referenced elsewhere.
 */
export function ProductionRouteStrip({ steps, processes, routeNames }: ProductionRouteStripProps) {
  const routeLabel = routeNames.length > 0 ? routeNames.join(' · ') : 'Sin ruta asignada'
  return (
    <div className="production-route-strip-wrapper">
      <ProductionRouteRibbon steps={steps} routeLabel={routeLabel} />
    </div>
  )
}

