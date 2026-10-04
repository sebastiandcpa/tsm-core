import type { ReactNode } from 'react'
import { SectionHeading } from '../../../shared/ui/SectionHeading'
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
export function OrderSummaryPanel({ order, section }: { order: OrderSummary; section?: 'information' | 'dates' }) {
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
        title={section === 'information' ? 'Información de la orden' : section === 'dates' ? 'Fechas de la OT' : 'Resumen de la OT'}
        description={section === 'information' ? 'Suministro, entrega y observaciones registradas.' : section === 'dates' ? 'Fechas documentales, fabricación y despacho, cada una desde su fuente.' : 'Datos principales y plazos de la OT.'}
      />
      <div className="ot-summary__body">
        {section !== 'dates' && <div className="ot-summary__column">
          <h3>Datos generales</h3>
          <Rows rows={[
            ['Suministro', origin?.suministro || order.description || '—'],
            ...(origin?.cantidad !== null && origin?.cantidad !== undefined ? [['Cantidad', origin.cantidad] as [string, ReactNode]] : []),
            ...(origin?.lugar_entrega ? [['Lugar de entrega', origin.lugar_entrega] as [string, ReactNode]] : []),
            ...(origin?.area_responsable ? [['Área responsable', origin.area_responsable] as [string, ReactNode]] : []),
            ...(order.nota?.texto ? [['Observaciones', order.nota.texto] as [string, ReactNode]] : []),
          ]} />
        </div>}
        {section !== 'information' && <div className="ot-summary__column">
          <h3>Fechas clave</h3>
          <Rows rows={[
            ['Inicio documental', day(origin?.doc_fecha_inicio ?? order.dates.doc_start)],
            ['Término documental', day(fechas?.fecha_termino_documental ?? origin?.comp_termino_original)],
            ['Inicio de fabricación', day(fechas?.fecha_inicio_fabricacion_configurada)],
            ['Término de fabricación', day(fechas?.fecha_fin_fabricacion_configurada)],
            ['Despacho', dispatch],
          ]} />
        </div>}
      </div>
    </section>
  )
}
