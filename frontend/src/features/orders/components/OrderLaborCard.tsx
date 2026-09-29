import { useEffect, useState } from 'react'
import { getOrderLaborBreakdown, type LaborOrderBreakdown } from '../../labor/api'
import { SectionHeading } from '../../../shared/ui/SectionHeading'

function hours(value: string | number | null | undefined): string {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return '—'
  return numeric.toLocaleString('es-PE', { maximumFractionDigits: 2 })
}

function money(value: string | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return Number(value).toLocaleString('es-PE', { style: 'currency', currency: 'PEN' })
}

/** Solo las cifras principales; el análisis del tareo vive en Horas hombre. */
export function OrderLaborCard({ orderId }: { orderId: number }) {
  const [data, setData] = useState<LaborOrderBreakdown | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    setError('')
    getOrderLaborBreakdown(orderId, controller.signal)
      .then(setData)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError('No se pudo cargar el tareo de esta OT.')
      })
    return () => controller.abort()
  }, [orderId])

  const planned = Number(data?.horas_hombre_previstas)
  const worked = Number(data?.totales?.horas_total)
  const share = planned > 0 ? Math.round((worked / planned) * 100) : null
  const withCost = data?.incluye_costo ?? false
  const unpriced = Number(data?.sin_valorizar?.horas ?? 0)

  return <section className="surface ot-card ot-labor" aria-labelledby="ot-labor-title">
    <SectionHeading variant="inset" icon="timer" id="ot-labor-title"
      title="Horas registradas" description="Horas hombre del tareo diario de esta OT." />
    {error ? <p className="ot-labor__message" role="alert">{error}</p>
      : !data ? <p className="ot-labor__message">Cargando horas registradas…</p>
        : !data.totales ? <p className="ot-labor__message">No se pudieron mostrar las horas de esta OT.</p>
        : data.totales.personas === 0 ? <p className="ot-labor__message">Todavía no hay horas registradas en esta OT.</p>
          : <>
            <div className="ot-labor__grid" aria-label="Resumen del tareo">
              <div><small>Horas trabajadas</small><strong>{hours(data.totales.horas_total)} HH</strong><span>{hours(data.totales.horas_jornal)} normales · {hours(data.totales.horas_extra)} extras</span></div>
              <div><small>Personal</small><strong>{data.totales.personas}</strong><span>En {data.totales.procesos} procesos · {data.totales.dias} días</span></div>
              <div><small>Horas previstas</small><strong>{data.horas_hombre_previstas ? `${hours(data.horas_hombre_previstas)} HH` : '—'}</strong><span>{share === null ? 'Sin plan de horas cargado' : `${share}% consumido`}</span></div>
              {withCost && <div className="ot-labor__cost"><small>Costo registrado de mano de obra</small><strong>{money(data.totales.costo)}</strong><span>{unpriced > 0 ? `${hours(data.sin_valorizar.horas)} HH pendientes de valorizar` : 'Todas las horas valorizadas'}</span></div>}
            </div>
            {unpriced > 0 && <p className="ot-labor__note">{hours(data.sin_valorizar.horas)} HH aún sin valorizar.</p>}
          </>}
  </section>
}
