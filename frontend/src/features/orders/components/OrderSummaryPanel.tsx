import type { ReactNode } from 'react'
import { SectionHeading } from '../../../shared/ui/SectionHeading'
import type { OrderSummary } from '../types'

const dayFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
})

function day(value: string | null | undefined) {
  if (!value) return 'Por definir'
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(parsed.getTime()) ? 'Por definir' : dayFormatter.format(parsed)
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
 * fuente. Las fechas pendientes se muestran como «Por definir».
 */
export function OrderSummaryPanel({ order, section, metrics }: { order: OrderSummary; section?: 'information' | 'dates'; metrics?: { completed: number; total: number; lots: number | null; personnel: number | null } }) {
  const origin = order.origin
  const fechas = order.fechas
  const dispatch = fechas?.fecha_despacho_real
    ? day(fechas.fecha_despacho_real)
    : fechas?.fecha_despacho_planificada
      ? `${day(fechas.fecha_despacho_planificada)} (planificado)`
      : '—'

  return (
    <section className={`surface ot-card${section ? ' ot-summary--reader' : ''}`} aria-labelledby="ot-summary-title">
      <SectionHeading
        icon="info"
        id="ot-summary-title"
        title={section === 'information' ? 'Suministro y entrega' : section === 'dates' ? 'Fechas de la OT' : 'Resumen de la OT'}
        description={section === 'information' ? 'Información registrada para esta orden.' : section === 'dates' ? 'Fechas documentales, fabricación y despacho, cada una desde su fuente.' : 'Datos principales y plazos de la OT.'}
      />
      <div className="ot-summary__body">
        {section !== 'dates' && <div className="ot-summary__column">
          <h3>Datos generales</h3>
          <Rows rows={[
            ['Suministro', origin?.suministro || order.description || '—'],
            ['Cantidad documental', origin?.cantidad ?? '—'],
            ['Lugar de entrega', origin?.lugar_entrega || order.site || 'Por definir'],
            ...(metrics ? [
              ['Elementos completados', <span className="ot-summary__completed" key="completed">{metrics.completed}<span> / {metrics.total}</span></span>] as [string, ReactNode],
              ['Lotes', metrics.lots ?? '—'] as [string, ReactNode],
              ['Personal asignado', metrics.personnel ?? '—'] as [string, ReactNode],
            ] : []),
            ...(origin?.area_responsable ? [['Área responsable', origin.area_responsable] as [string, ReactNode]] : []),
            ...(order.nota?.texto ? [['Observaciones', order.nota.texto] as [string, ReactNode]] : []),
          ]} />
        </div>}
        {section !== 'information' && <div className="ot-summary__column ot-summary__dates">
          <h3>Fechas clave</h3>
          <Rows rows={[
            ['Inicio documental', day(origin?.doc_fecha_inicio ?? order.dates.doc_start)],
            ['Término documental', day(fechas?.fecha_termino_documental ?? origin?.comp_termino_original ?? origin?.doc_fecha_termino)],
            ['Inicio de fabricación', day(fechas?.fecha_inicio_fabricacion_configurada)],
            ['Término de fabricación', day(fechas?.fecha_fin_fabricacion_configurada)],
            ['Despacho planificado', day(fechas?.fecha_despacho_planificada)],
            ...(fechas?.fecha_despacho_real ? [['Despacho real', dispatch] as [string, ReactNode]] : []),
          ]} />
        </div>}
      </div>
    </section>
  )
}
