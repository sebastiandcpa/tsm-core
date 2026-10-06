import type { ReactNode } from 'react'
import { Icon } from './Icon'

interface ContextFilterPanelProps {
  context: string
  active?: boolean
  children: ReactNode
}

export function ContextFilterPanel({ context, active = false, children }: ContextFilterPanelProps) {
  return (
    <div className="context-filter">
      <details className="context-filter__details" onKeyDown={(event) => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return
        event.stopPropagation()
        event.currentTarget.open = false
        event.currentTarget.querySelector('summary')?.focus()
      }}>
        <summary className="button button--secondary context-filter__trigger" aria-label={active ? 'Filtros; hay filtros activos' : undefined}>
          <Icon name="filter" /> Filtros{active && <span className="context-filter__dot" aria-hidden="true" />}
        </summary>
        <div className="context-filter__panel" role="group" aria-label={`Filtros de ${context}`}>
          {children}
        </div>
      </details>
    </div>
  )
}
