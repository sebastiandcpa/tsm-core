import { AnimatedNumber } from './AnimatedNumber'
import './moduleKpis.css'

export type ModuleKpiTone = 'is-idle' | 'is-progress' | 'is-positive' | 'is-warning' | 'is-danger'

export interface ModuleKpi {
  id: string
  label: string
  value: number
  tone?: ModuleKpiTone
  /** Texto bajo el medidor; por defecto «N% del total». */
  note?: string
}

/** Fila de indicadores con el mismo diseño que el catálogo de Órdenes: cifra, punto de color y medidor del total. */
export function ModuleKpis({ label, items, total, selected, onSelect, busy, disabled }: {
  label: string
  items: ModuleKpi[]
  /** Base de los porcentajes; la primera tarjeta es el total. */
  total: number
  selected?: string
  onSelect?: (id: string) => void
  busy?: boolean
  disabled?: boolean
}) {
  const share = (value: number) => (total > 0 ? Math.round((value / total) * 100) : 0)
  return <section className="module-kpis" aria-label={label} aria-busy={busy || undefined}
    style={{ ['--module-kpi-count' as string]: items.length }}>
    {items.map((kpi, index) => {
      const content = <>
        <span className="module-kpis__label">{index > 0 && <i aria-hidden="true" />}{kpi.label}</span>
        <strong aria-hidden="true"><AnimatedNumber value={kpi.value} duration={450} /></strong>
        <span className="module-kpis__share" aria-hidden="true">
          <span className="module-kpis__meter"><b style={{ width: `${index === 0 ? (total > 0 ? 100 : 0) : share(kpi.value)}%` }} /></span>
          <small>{kpi.note ?? `${share(kpi.value)}% del total`}</small>
        </span>
      </>
      const className = `${kpi.tone ?? ''} ${selected === kpi.id ? 'is-selected' : ''}`
      return onSelect
        ? <button key={kpi.id} type="button" className={className} aria-label={`${kpi.label}, ${kpi.value}`}
          aria-pressed={selected === kpi.id} disabled={disabled} onClick={() => onSelect(kpi.id)}>{content}</button>
        : <div key={kpi.id} className={className} role="group" aria-label={`${kpi.label}, ${kpi.value}`}>{content}</div>
    })}
  </section>
}
