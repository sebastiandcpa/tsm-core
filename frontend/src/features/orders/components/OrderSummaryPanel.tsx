import type { ReactNode } from 'react'
import { SectionHeading } from '../../../shared/ui/SectionHeading'
import { StatusBadge } from '../../../shared/ui/StatusBadge'
import type { OrderSummary } from '../types'

const dayFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
})

function day(value: string | null | undefined) {
  return value ? dayFormatter.format(new Date(`${value}T00:00:00Z`)) : '—'
}

function Rows({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="ot-rows">
      {rows.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  )
}

/**
 * «Resumen de la OT»: información general y fechas clave, cada una de su
 * fuente. Lo que la OT no registra se muestra como «—», nunca inventado.
 */
export function OrderSummaryPanel({ order }: { order: OrderSummary }) {
  const origin = order.origin
  const fechas = order.fechas
  const dispatch = fechas?.fecha_despacho_real
    ? day(fechas.fecha_despacho_real)
    : fechas?.fecha_despacho_planificada
      ? `${day(fechas.fecha_despacho_planificada)} (planificado)`
      : '—'

  return (
    <section className="surface ot-card" aria-labelledby="ot-summary-title">
      <SectionHeading
        icon="info"
        id="ot-summary-title"
        title="Resumen de la OT"
        description="Datos generales y fechas clave de la orden."
      />
      <div className="ot-summary__body">
        <div className="ot-summary__column">
          <h3>Información general</h3>
          <Rows rows={[
            ['Código OT', <strong>{order.number}</strong>],
            ['Cliente', <strong>{order.client || '—'}</strong>],
            ['Suministro', origin?.suministro || order.description || '—'],
            ['Estado', <StatusBadge status={order.status || 'Sin estado'} />],
            ['Responsable', '—'],
            ['Prioridad', '—'],
            ['Área responsable', origin?.area_responsable || '—'],
            ['Observaciones', order.nota?.texto || '—'],
          ]} />
        </div>
        <div className="ot-summary__column">
          <h3>Fechas clave</h3>
          <Rows rows={[
            ['Creación', day(origin?.doc_fecha_inicio ?? fechas?.fecha_creacion)],
            ['Término documental', day(fechas?.fecha_termino_documental ?? origin?.comp_termino_original)],
            ['Inicio fabricación', day(fechas?.fecha_inicio_fabricacion_configurada)],
            ['Término fabricación', day(fechas?.fecha_fin_fabricacion_configurada)],
            ['Fecha de despacho', dispatch],
          ]} />
        </div>
      </div>
    </section>
  )
}
