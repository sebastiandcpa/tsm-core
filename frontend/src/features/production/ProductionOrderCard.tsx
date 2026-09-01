import { legacyUrl } from '../../api/client'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { ProgressBar } from '../../components/ProgressBar'
import { StatusBadge } from '../../components/StatusBadge'
import type { ProductionOrderListItem } from '../../types/api'
import { ProcessStrip } from './ProcessStrip'

const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 })
const date = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
})
const displayDate = (value: string | null) => value
  ? date.format(new Date(`${value}T00:00:00Z`))
  : 'Sin fecha'

const attentionLabel: Record<string, string> = {
  DUE_DATE_PASSED: 'Fuera de fecha',
  PACKING_LIST_MISSING: 'Sin Packing List',
}

export function ProductionOrderCard({ order }: { order: ProductionOrderListItem }) {
  const workspaceUrl = legacyUrl(order.legacy_routes.workspace)
  return (
    <article className="production-card">
      <header className="production-card__header">
        <div>
          <a className="production-card__number" href={workspaceUrl}>{order.number}<Icon name="arrow" /></a>
          <span>{order.client || 'Sin cliente'}</span>
        </div>
        <StatusBadge status={order.status} />
      </header>
      <p className="production-card__description">{order.description || 'Sin descripción registrada'}</p>
      {order.attention_codes.length > 0 && (
        <div className="attention-list" aria-label="Atenciones de la OT">
          {order.attention_codes.map((code) => <span key={code}>{attentionLabel[code] || code}</span>)}
        </div>
      )}
      <section className="production-card__progress" aria-label="Avance físico">
        <div><span>Avance físico</span><strong>{order.progress.physical.toFixed(1)}%</strong></div>
        <ProgressBar value={order.progress.physical} label="Avance físico" />
      </section>
      <dl className="production-card__facts">
        <div><dt>Procesos</dt><dd>{order.route.completed_processes} / {order.route.total_processes}</dd></div>
        <div><dt>Peso</dt><dd>{number.format(order.progress.advanced_weight_kg)} / {number.format(order.progress.total_weight_kg)} kg</dd></div>
        <div><dt>Preparación</dt><dd>{order.preparation.packing_lists} PL · {order.preparation.fabrication_items} elementos</dd></div>
        <div><dt>Término</dt><dd>{displayDate(order.dates.end)}</dd></div>
      </dl>
      <ProcessStrip processes={order.route.processes} routeNames={order.route.names} />
      <footer className="production-card__footer">
        <Link to={`/production/orders/${order.id}`}>Vista React de consulta</Link>
        <a className="button button--secondary" href={workspaceUrl}>Abrir producción <Icon name="external" /></a>
      </footer>
    </article>
  )
}
