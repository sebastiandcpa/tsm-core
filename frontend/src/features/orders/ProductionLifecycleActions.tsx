import { useEffect, useState } from 'react'
import { ApiClientError, getJson, postJson } from '../../shared/api/client'

interface Lifecycle {
  version: number
  production_status: string
  ot_status: string
  stored_state: string | null
  ready_to_complete: boolean
  blocking_reason: string | null
  can_complete: boolean
  can_close: boolean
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
      onLocked(true)
      setNotice(receipt.data.ot_status === 'CLOSED' ? 'OT cerrada explícitamente.' : 'Producción terminada. La OT sigue abierta.')
      onChanged()
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'No se pudo guardar la acción.')
    } finally { setBusy(false) }
  }

  if (!data && !error) return null
  return <section className="toolbar" aria-label="Cierre de producción y OT">
    {data && <span>Producción: {data.production_status === 'COMPLETED' ? 'Terminada' : 'En curso'} · OT: {data.ot_status === 'CLOSED' ? 'Cerrada' : data.ot_status === 'CANCELLED' ? 'Cancelada' : 'Abierta'}</span>}
    {data?.can_complete && data.ready_to_complete && !error && <button type="button" disabled={busy} onClick={() => run('complete-production')}>Marcar producción como terminada</button>}
    {data?.can_close && data.production_status === 'COMPLETED' && data.ot_status === 'ACTIVE' && !error && <button type="button" disabled={busy} onClick={() => run('close')}>Cerrar OT</button>}
    {data?.can_complete && data.production_status !== 'COMPLETED' && data.blocking_reason && <small>{data.blocking_reason}</small>}
    {notice && <span role="status">{notice}</span>}
    {error && <><span role="alert">{error}</span><button disabled={busy} onClick={() => setRetry((key) => key + 1)}>Recargar estado</button></>}
  </section>
}
