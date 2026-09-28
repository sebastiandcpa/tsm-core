import { useEffect, useState } from 'react'
import { getJson } from '../../../shared/api/client'
import { SectionHeading } from '../../../shared/ui/SectionHeading'

/**
 * Horas-hombre registradas en la OT.
 *
 * Vienen del tareo, que es la única fuente de horas pagadas: no se deducen de
 * las sesiones ni de la duración de los procesos, que responden otra pregunta.
 * El costo de esas horas vive detrás de otro permiso y no aparece aquí.
 */

interface LaborMetrics {
  man_hours: string
  effective_days: number
  worker_days: number
  unpriced_records: number
}

function hours(value: string | number | null | undefined): string {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return '—'
  return `${Number.isInteger(numeric) ? numeric : numeric.toFixed(1)} HH`
}

export function OrderLaborCard({ orderId }: { orderId: number }) {
  const [metrics, setMetrics] = useState<LaborMetrics | null>(null)
  const [plannedHours, setPlannedHours] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    getJson<{ data: LaborMetrics }>(
      `/api/v1/production/labor/metrics?ot_id=${orderId}`, controller.signal,
    )
      .then((response) => setMetrics(response.data))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        // Las horas son información adicional: si fallan, la OT sigue completa.
        setFailed(true)
      })
    getJson<{ data: { horas_hombre_previstas: string | null } }>(
      `/api/v1/production/orders/${orderId}/plan-dates`, controller.signal,
    )
      .then((response) => setPlannedHours(response.data.horas_hombre_previstas))
      .catch(() => {})
    return () => controller.abort()
  }, [orderId])

  if (failed || !metrics) return null

  const worked = Number(metrics.man_hours) || 0
  const planned = Number(plannedHours)
  const hasPlan = Number.isFinite(planned) && planned > 0
  const share = hasPlan ? Math.round((worked / planned) * 100) : null

  return (
    <section className="surface ot-card ot-labor" aria-labelledby="ot-labor-title">
      <SectionHeading
        icon="timer"
        id="ot-labor-title"
        title="Horas registradas"
        description="Horas hombre del tareo diario, por día trabajado."
      />
      <div className="ot-labor__grid">
        <div>
          <strong>{hours(metrics.man_hours)}</strong>
          <small>Acumulado en la OT</small>
        </div>
        <div>
          <strong>{metrics.effective_days}</strong>
          <small>Días con registro</small>
        </div>
        <div>
          <strong>{metrics.worker_days}</strong>
          <small>Jornadas de persona</small>
        </div>
        <div>
          {/* Sin HH cotizadas no hay comparación posible, y no se supone una. */}
          <strong>{hasPlan ? `${share}%` : '—'}</strong>
          <small>{hasPlan ? `de las ${hours(plannedHours)} previstas` : 'Sin HH previstas cargadas'}</small>
        </div>
      </div>
      {metrics.unpriced_records > 0 && <p className="ot-labor__note">
        {metrics.unpriced_records === 1
          ? '1 registro sin valorizar: falta el jornal de esa persona.'
          : `${metrics.unpriced_records} registros sin valorizar: falta el jornal de esas personas.`}
      </p>}
    </section>
  )
}
