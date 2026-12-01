import { Link } from 'react-router-dom'
import { StatusBadge } from '../../../shared/ui/StatusBadge'
import type { PackingGroupKey, ProductionOrderListItem, ProductionPackingBreakdown } from '../types'
import { productionOrderPath } from '../../orders/orderRef'

const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 })
const date = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
})
const displayDate = (value: string | null) => value
  ? date.format(new Date(`${value}T00:00:00Z`))
  : 'Sin fecha'

const attentionLabel: Record<string, string> = {
  DUE_DATE_PASSED: 'Fuera de fecha',
  PACKING_LIST_MISSING: 'Sin Packing List',
}

const GROUPS: Array<[PackingGroupKey, string]> = [
  ['pending', 'Pendiente'], ['fabrication', 'Fabricación'], ['ready', 'Listo'],
  ['galvanized', 'Galvanizado'], ['complete', 'Completo'],
]
const percent = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 })
const kilograms = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 })

/** Barra por estados igual a «Resumen del lote»: cuánto está listo y cómo se reparte. */
function StateBar({ packing, metric }: { packing: ProductionPackingBreakdown; metric: 'quantity' | 'weight' }) {
  const share = (key: PackingGroupKey) => {
    const value = packing.groups[key][metric === 'quantity' ? 'quantity_percent' : 'weight_percent']
    return value ?? 0
  }
  const done = share('ready') + share('galvanized') + share('complete')
  const total = metric === 'quantity' ? `${number.format(packing.quantity)} und.` : `${kilograms.format(packing.weight ?? 0)} kg`
  const detail = GROUPS.map(([key, label]) => {
    const measure = packing.groups[key]
    const amount = metric === 'quantity' ? `${number.format(measure.quantity)} und.` : `${kilograms.format(measure.weight ?? 0)} kg`
    return `${label}: ${amount} (${percent.format(share(key))} %)`
  }).join('\n')
  return <div className="queue-state-bar" title={detail}>
    <span className="queue-state-bar__head"><strong>{percent.format(done)} %</strong><small>{total}</small></span>
    <span className="queue-state-bar__track" role="img" aria-label={`${percent.format(done)} % fabricado. ${detail.replace(/\n/g, '. ')}`}>
      {GROUPS.map(([key]) => share(key) > 0 && <i key={key} className={`is-${key}`} style={{ width: `${share(key)}%` }} />)}
    </span>
  </div>
}

export function ProductionQueueRow({ order }: { order: ProductionOrderListItem }) {
  const packing = order.packing

  return (
    <tr>
      <th scope="row" className="queue-col-ot">
        <Link className="data-table__ref" to={productionOrderPath(order.number)}>{order.number}</Link>
        <small className="data-table__sub">{order.client || 'Sin cliente'}</small>
      </th>
      <td className="queue-col-desc">
        <span className="is-truncate" title={order.description || undefined}>
          {order.description || 'Sin descripción registrada'}
        </span>
        {order.attention_codes.length > 0 && (
          <span className="queue-attention">
            {order.attention_codes.map((code) => (
              <em className="chip chip--danger" key={code}>{attentionLabel[code] || code}</em>
            ))}
          </span>
        )}
      </td>
      <td className="queue-col-prep is-muted">
        {order.production_mode === 'SIMPLE' ? 'Seguimiento simple' : `${order.preparation.packing_lists} PL · ${order.preparation.fabrication_items} elem.`}
        <small className="data-table__sub">
          {order.preparation.sites.length > 0 ? order.preparation.sites.join(' · ') : 'Sin site'}
        </small>
      </td>
      <td className="queue-col-progress">
        {order.production_mode === 'SIMPLE'
          ? <span>{order.simple_summary?.done ?? 0} / {order.simple_summary?.total ?? 0}<small className="data-table__sub">entregables</small></span>
          : packing ? <StateBar packing={packing} metric="quantity" /> : <span className="queue-state-bar__empty">Sin avance</span>}
      </td>
      <td className="queue-col-weight">
        {order.production_mode === 'SIMPLE' ? '—'
          : packing && packing.weight ? <StateBar packing={packing} metric="weight" />
            : <span className="queue-state-bar__empty">{packing ? 'Sin pesos' : 'Sin avance'}</span>}
      </td>
      <td className="queue-col-date is-muted">{displayDate(order.dates.end)}</td>
      <td className="queue-col-status is-center"><StatusBadge status={order.status} /></td>
    </tr>
  )
}
