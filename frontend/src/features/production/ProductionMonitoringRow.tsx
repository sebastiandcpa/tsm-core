import { legacyUrl } from '../../api/client'
import { Icon } from '../../components/Icon'
import { ProgressBar } from '../../components/ProgressBar'
import { StatusBadge } from '../../components/StatusBadge'
import type { ProductionOrderListItem } from '../../types/api'

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
})
const numberFormatter = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 })
const displayDate = (value: string | null) => value
  ? dateFormatter.format(new Date(`${value}T00:00:00Z`))
  : 'Sin fecha de término'

const attentionLabel: Record<string, string> = {
  DUE_DATE_PASSED: 'Fuera de fecha',
  PACKING_LIST_MISSING: 'Sin Packing List',
}

export function ProductionMonitoringRow({ order }: { order: ProductionOrderListItem }) {
  const delayed = order.attention_codes.includes('DUE_DATE_PASSED')
  return (
    <article className="monitoring-order">
      <header className="monitoring-order__header">
        <div>
          <a className="monitoring-order__number" href={legacyUrl(order.legacy_routes.workspace)}>
            {order.number}<Icon name="arrow" />
          </a>
          <strong>{order.client || 'Sin cliente'}</strong>
        </div>
        <StatusBadge status={order.status} />
      </header>
      <p className="monitoring-order__description">{order.description || 'Sin descripción registrada'}</p>
      <div className="monitoring-order__statusline">
        <span className={delayed ? 'is-danger' : undefined}>
          <Icon name="calendar" />{displayDate(order.dates.end)}
        </span>
        <span>{order.preparation.packing_lists} PL · {order.preparation.fabrication_items} elementos</span>
        <span>{numberFormatter.format(order.progress.advanced_weight_kg)} / {numberFormatter.format(order.progress.total_weight_kg)} kg</span>
      </div>
      {order.attention_codes.length > 0 && (
        <div className="attention-list" aria-label="Alertas de la orden">
          {order.attention_codes.map((code) => <span key={code}>{attentionLabel[code] || code}</span>)}
        </div>
      )}
      <div className="monitoring-order__progress">
        <div><span>Avance físico</span><strong>{order.progress.physical.toFixed(1)}%</strong></div>
        <ProgressBar value={order.progress.physical} label={`Avance de ${order.number}`} />
      </div>
      <div className="monitoring-processes" aria-label={`Procesos de ${order.number}`}>
        {order.route.processes.length > 0 ? order.route.processes.map((process) => (
          <div key={process.code} aria-label={`${process.name}: ${process.progress.toFixed(1)}%`}>
            <span><strong>{process.name}</strong><small>{process.progress.toFixed(0)}%</small></span>
            <i><b style={{ width: `${process.progress}%` }} /></i>
          </div>
        )) : <span className="monitoring-processes__empty">Sin procesos medibles</span>}
      </div>
    </article>
  )
}
