import { useEffect, useState } from 'react'
import { ApiClientError, getJson, postJson } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'

interface Lifecycle {
  version: number
  production_status: string
  ot_status: string
  stored_state: string | null
  ready_to_complete: boolean
  blocking_reason: string | null
  can_complete: boolean
  can_close: boolean
  // Desde cuándo, no sólo qué. «Producción: Terminada» sin fecha obliga a
  // abrir la bitácora para saber si se terminó dentro del compromiso.
  production_completed_on: string | null
  closed_on: string | null
}

const dayFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
})

/** El día ya viene en día de planta desde el servidor; aquí sólo se formatea. */
function displayDay(value: string | null) {
  return value ? dayFormatter.format(new Date(`${value}T00:00:00Z`)) : null
}

export function ProductionLifecycleActions({ orderId, reloadKey, onChanged, onLocked }: {
  orderId: number; reloadKey: number; onChanged: () => void; onLocked: (locked: boolean) => void
}) {
  const [data, setData] = useState<Lifecycle | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    getJson<{ data: Lifecycle | null }>(`/api/v1/orders/${orderId}/lifecycle`, controller.signal)
      .then(({ data: value }) => {
        setData(value)
        onLocked(!!value && ['COMPLETADA', 'CERRADA', 'CANCELADA'].includes(value.stored_state ?? ''))
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof ApiClientError ? cause.message : 'No se pudo consultar el cierre de producción.')
      })
    return () => controller.abort()
  }, [orderId, reloadKey, retry, onLocked])

  async function run(command: 'complete-production' | 'close') {
    if (!data || busy) return
    if (command === 'close' && !window.confirm('¿Cerrar esta OT? No se podrán modificar su alcance ni su ejecución de producción.')) return
    setBusy(true); setError(''); setNotice('')
    try {
      const receipt = await postJson<{ data: Pick<Lifecycle, 'version' | 'stored_state' | 'production_status' | 'ot_status'> }>(`/api/v1/orders/${orderId}/commands/${command}`, { expected_version: data.version })
      setData({ ...data, ...receipt.data, ready_to_complete: false })
      // El recibo del comando no trae las fechas del final; se vuelven a leer
      // para que el panel las muestre sin esperar a la siguiente visita.
      setRetry((key) => key + 1)
      onLocked(true)
      setNotice(receipt.data.ot_status === 'CLOSED' ? 'OT cerrada explícitamente.' : 'Producción terminada. La OT sigue abierta.')
      onChanged()
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'No se pudo guardar la acción.')
    } finally { setBusy(false) }
  }

  if (!data && !error) return null
  return <section className="production-lifecycle-panel" aria-label="Cierre de producción y OT">
    <div className="production-lifecycle-panel__content">
      {data && <div className="production-lifecycle-panel__summary">
        <Icon name="info" />
        <span>Producción: {data.production_status === 'COMPLETED' ? 'Terminada' : 'En curso'}{
          displayDay(data.production_completed_on) && <> el {displayDay(data.production_completed_on)}</>}</span>
        <i aria-hidden="true">·</i>
        <span>OT: {data.ot_status === 'CLOSED' ? 'Cerrada' : data.ot_status === 'CANCELLED' ? 'Cancelada' : 'Abierta'}{
          displayDay(data.closed_on) && <> el {displayDay(data.closed_on)}</>}</span>
      </div>}
      {data?.can_complete && data.production_status !== 'COMPLETED' && data.blocking_reason && <p>{data.blocking_reason}</p>}
      {data?.can_complete && data.ready_to_complete && <p>Revisa el tareo y las correcciones del trabajo antes de terminar producción. Después se bloquearán los cambios de fabricación y tareo; la OT seguirá abierta.</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    <div className="production-lifecycle-panel__actions">
      {data?.can_complete && data.ready_to_complete && !error && <button className="button button--secondary" type="button" disabled={busy} onClick={() => run('complete-production')}>Marcar producción como terminada</button>}
      {data?.can_close && data.production_status === 'COMPLETED' && data.ot_status === 'ACTIVE' && !error && <button className="button button--secondary" type="button" disabled={busy} onClick={() => run('close')}>Cerrar OT</button>}
      {error && <button className="button button--secondary" type="button" disabled={busy} onClick={() => setRetry((key) => key + 1)}>Recargar estado</button>}
    </div>
  </section>
}
