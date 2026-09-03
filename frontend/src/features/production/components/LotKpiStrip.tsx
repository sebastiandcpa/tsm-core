import type { CSSProperties } from 'react'
import type { ProductionOrderWorkspace, ProductionProcessSummary } from '../types'
import { processIdentity } from '../../../shared/ui/processIdentity'

const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 })

interface LotKpiStripProps {
  lot: NonNullable<ProductionOrderWorkspace['selected_packing_list']>
  elements: number
  processes: ProductionProcessSummary[]
}

// Historical KPI bar: dark authoritative lot metric, real weights, then one
// compact card per process. No OEE / scrap / downtime — those do not exist.
export function LotKpiStrip({ lot, elements, processes }: LotKpiStripProps) {
  return (
    <div className="production-kpi-bar" aria-label="Métricas del lote seleccionado">
      <div className="lot-kpi lot-kpi--dark">
        <span>Avance lote</span>
        <strong>{lot.progress.toFixed(1)}%</strong>
      </div>
      <div className="lot-kpi">
        <span>Peso planificado</span>
        <strong>{number.format(lot.total_weight_kg)} kg</strong>
        <small>Solo fabricación</small>
      </div>
      <div className="lot-kpi lot-kpi--advanced">
        <span>Peso avanzado</span>
        <strong>{number.format(lot.advanced_weight_kg)} kg</strong>
        <small>Equivalente físico</small>
      </div>
      <div className="lot-kpi">
        <span>Elementos</span>
        <strong>{elements}</strong>
        <small>Fabricación</small>
      </div>

      {processes.length > 0 && <span className="production-kpi-divider" aria-hidden="true" />}

      {processes.map((process) => {
        const identity = processIdentity(process.code, process.name)
        return (
          <div
            className="process-kpi"
            key={process.code}
            style={{ '--process-accent': identity.accent } as CSSProperties}
          >
            <span title={process.name}>{identity.short}</span>
            <strong>{process.progress.toFixed(1)}%</strong>
          </div>
        )
      })}
    </div>
  )
}
