import { type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { StatusBadge } from '../../../shared/ui/StatusBadge'
import type { ProductionOrderListItem } from '../types'
import { processIdentity } from '../../../shared/ui/processIdentity'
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

function progressTone(value: number) {
  if (value >= 99.95) return 'is-complete'
  if (value > 0) return 'is-progress'
  return 'is-zero'
}

export function ProductionQueueRow({ order }: { order: ProductionOrderListItem }) {
  const progress = Math.max(0, Math.min(order.progress.physical, 100))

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
      <td className="queue-col-route">
        {order.production_mode === 'SIMPLE' ? <span>Por entregables</span> : <><div className="queue-processes">
          {order.route.processes.length === 0 && <span className="queue-processes__empty">Sin ruta</span>}
          {order.route.processes.map((process) => {
            const identity = processIdentity(process.code, process.name)
            return (
              <span
                className="queue-process"
                key={process.code}
                title={`${process.name}: ${process.progress.toFixed(1)}%`}
                style={{ '--process-accent': identity.accent } as CSSProperties}
              >
                {identity.short}
                <i aria-hidden="true"><b style={{ width: `${Math.min(process.progress, 100)}%` }} /></i>
              </span>
            )
          })}
        </div>
        <small className="data-table__sub">
          {order.route.completed_processes} / {order.route.total_processes} procesos
        </small></>}
      </td>
      <td className="queue-col-progress">
        {order.production_mode === 'SIMPLE' ? <span>{order.simple_summary?.done ?? 0} / {order.simple_summary?.total ?? 0}<small className="data-table__sub">entregables</small></span> : <div className="table-progress">
          <strong className={progressTone(progress)}>{progress.toFixed(1)}%</strong>
          <i aria-hidden="true"><b className={progressTone(progress)} style={{ width: `${progress}%` }} /></i>
        </div>}
      </td>
      <td className="queue-col-weight is-num is-muted">
        {order.production_mode === 'SIMPLE' ? '—' : `${number.format(order.progress.advanced_weight_kg)} / ${number.format(order.progress.total_weight_kg)}`}
      </td>
      <td className="queue-col-date is-muted">{displayDate(order.dates.end)}</td>
      <td className="queue-col-status is-center"><StatusBadge status={order.status} /></td>
    </tr>
  )
}
