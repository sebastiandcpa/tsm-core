import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiClientError, getJson, putJson } from '../../shared/api/client'
import { SectionHeading } from '../../shared/ui/SectionHeading'

interface Dispatch { fecha_despacho: string; registrado_por: string }
interface DispatchState {
  version: number; dispatch: Dispatch | null; can_record: boolean
  ready_to_dispatch: boolean; blocking_reason: string | null; packing_lists: number
}

function plantToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  return ['year', 'month', 'day'].map((key) => parts.find((part) => part.type === key)?.value).join('-')
}

export function OrderDispatchForm({ orderId, onChanged }: { orderId: number; onChanged: () => void }) {
  const [data, setData] = useState<DispatchState | null>(null)
  const [day, setDay] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const initialized = useRef(false)
  const writing = useRef(false)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    getJson<{ data: DispatchState }>(`/api/v1/orders/${orderId}/dispatch`, controller.signal)
      .then(({ data: value }) => {
        if (controller.signal.aborted) return
        setData(value)
        if (!initialized.current) { setDay(value.dispatch?.fecha_despacho ?? ''); initialized.current = true }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) { setData(null); setError(cause instanceof ApiClientError ? cause.message : 'No se pudo consultar el despacho. Recarga el estado para continuar.') }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [orderId, retry])

  const correcting = !!data?.dispatch && day !== data.dispatch.fecha_despacho
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!data?.can_record || !data.ready_to_dispatch || loading || writing.current || !day) return
    if (correcting && !reason.trim()) { setError('Explica por qué corriges la fecha de despacho.'); return }
    writing.current = true; setBusy(true); setError(''); setNotice('')
    try {
      const { data: receipt } = await putJson<{ data: { version: number; dispatch: Dispatch } }>(`/api/v1/orders/${orderId}/dispatch`, {
        expected_version: data.version, fecha_despacho: day, motivo: reason.trim(),
      })
      setData({ ...data, version: receipt.version, dispatch: receipt.dispatch })
      setReason('')
      setNotice('Fecha de despacho guardada.')
      onChanged()
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'No se pudo guardar el despacho. Recarga el estado antes de reintentar.')
      // Refresh the version and eligibility, preserving the operator's draft.
      setRetry((value) => value + 1)
    } finally { writing.current = false; setBusy(false) }
  }

  return <section className="surface ot-card ot-dispatch" aria-labelledby="ot-dispatch-title" aria-busy={loading || busy}>
    <SectionHeading icon="calendar" id="ot-dispatch-title" title="Registrar despacho" description="Producción oficina y administración registran el día en que salió la OT." />
    {loading && <p role="status">Consultando estado del despacho…</p>}
    {data && <>
      <p className="field__hint">{data.packing_lists ? 'Con Packing List: se exige el 100% de fabricación.' : 'Sin Packing List: puedes registrar una fecha histórica aunque no exista seguimiento de fabricación.'}</p>
      {data.blocking_reason && <p role="status">{data.blocking_reason}</p>}
      {!data.can_record && <p>No tienes permiso para registrar despachos.</p>}
      <form onSubmit={submit} className="ot-dispatch__form">
        <div className="field"><label htmlFor="dispatch-day">Fecha real de despacho</label>
          <input id="dispatch-day" type="date" required max={plantToday()} value={day} disabled={loading || busy || !data.can_record || !data.ready_to_dispatch} onChange={(event) => { setDay(event.target.value); setNotice('') }} />
        </div>
        {correcting && <div className="field ot-dispatch__reason"><label htmlFor="dispatch-reason">Motivo de la corrección</label>
          <textarea id="dispatch-reason" rows={2} maxLength={2000} required value={reason} disabled={loading || busy || !data.can_record || !data.ready_to_dispatch} onChange={(event) => setReason(event.target.value)} />
        </div>}
        <button className="button button--primary" type="submit" disabled={loading || busy || !data.can_record || !data.ready_to_dispatch || !day}>{busy ? 'Guardando…' : correcting ? 'Corregir fecha de despacho' : 'Guardar despacho'}</button>
      </form>
    </>}
    {notice && <p role="status">{notice}</p>}
    {error && <div className="ot-dispatch__feedback"><p role="alert">{error}</p><button className="button button--secondary" type="button" disabled={loading || busy} onClick={() => { setError(''); setRetry((value) => value + 1) }}>Recargar estado</button></div>}
  </section>
}
