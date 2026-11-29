import { useEffect, useState, type FormEvent } from 'react'
import { getJson, postJson } from '../../../shared/api/client'
import { useCan } from '../../../shared/session'
import { ApiErrorNotice } from '../../../shared/ui/PageState'
import { orderAccessPath, orderSharedPagePath, type OrderProgressAccess, type OrderProgressLogin } from '../packingProgress'
import { reportClock } from './SharedProgressReport'

export function OrderProgressAccessPanel({ orderId }: { orderId: number }) {
  const path = orderAccessPath(orderId)
  const canAudit = useCan('audit.view')
  const [access, setAccess] = useState<OrderProgressAccess | null>(null)
  const [names, setNames] = useState('')
  const [records, setRecords] = useState<OrderProgressLogin[] | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    getJson<{ data: OrderProgressAccess }>(path, controller.signal).then(result => {
      if (!controller.signal.aborted) { setAccess(result.data); setNames(result.data.names.join('\n')) }
    }).catch(reason => { if (!controller.signal.aborted) setError(reason) })
    return () => controller.abort()
  }, [path])

  async function manage(action: 'save' | 'revoke') {
    setBusy(true); setError(null); setNotice('')
    try {
      const list = names.split(/[\n,]+/).map(name => name.trim()).filter(Boolean)
      const result = await postJson<{ data: OrderProgressAccess }>(path, { action, names: list })
      setAccess(result.data); setNames(result.data.names.join('\n'))
      setNotice(action === 'revoke' ? 'Enlace y sesiones desactivados.'
        : result.data.token === access?.token ? 'Nombres autorizados guardados.' : 'Enlace de consulta generado.')
    } catch (reason) { setError(reason instanceof Error ? reason : new Error('No se pudo actualizar el enlace.')) }
    finally { setBusy(false) }
  }

  async function loadAudit() {
    setBusy(true); setError(null)
    try { setRecords((await getJson<{ data: OrderProgressLogin[] }>(`${path}/ingresos`)).data) }
    catch (reason) { setError(reason instanceof Error ? reason : new Error('No se pudo consultar los ingresos.')) }
    finally { setBusy(false) }
  }

  function submit(event: FormEvent) { event.preventDefault(); void manage('save') }
  const url = access?.token ? `${window.location.origin}${orderSharedPagePath}#${access.token}` : ''
  return <div>
    <h3>Enlace único de consulta de la OT</h3>
    {error && <ApiErrorNotice error={error} />}
    {notice && <p role="status">{notice}</p>}
    <form className="packing-sharing__fields" onSubmit={submit}>
      <label className="field"><span>Nombres autorizados</span>
        <textarea placeholder={'Juan\nMaría\nJulián'} rows={3} maxLength={12000} required value={names} onChange={event => setNames(event.target.value)} />
      </label>
      <button type="submit" className="button button--primary" disabled={busy || !access || !names.trim()}>
        {access?.active ? 'Guardar nombres' : access?.expired ? 'Generar nuevo enlace' : 'Generar enlace de la OT'}
      </button>
    </form>
    <p>Escribe un nombre por línea. El enlace permite consultar los packing lists y los reportes de la OT durante 3 días desde su generación.</p>
    {access?.expired && access.expires_at && <p>El enlace anterior venció el {reportClock(access.expires_at)} (hora de Lima).</p>}
    {url && <div className="packing-sharing__issued">
      {access?.expires_at && <p>Vence el <time dateTime={access.expires_at}>{reportClock(access.expires_at)}</time> (hora de Lima).</p>}
      <label className="field"><span>Enlace para el cliente</span><input readOnly value={url} onFocus={event => event.currentTarget.select()} /></label>
      {navigator.clipboard && <button type="button" className="button button--secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setNotice('Enlace copiado.') }
        catch { setNotice('Copia el enlace desde el campo.') }
      }}>Copiar enlace</button>}
      <a className="button button--secondary" href={url} target="_blank" rel="noreferrer">Abrir consulta</a>
      <button type="button" className="button button--secondary" disabled={busy} onClick={() => manage('revoke')}>Desactivar enlace de la OT</button>
    </div>}
    {canAudit && <details><summary>Registro de ingresos</summary>
      <button type="button" className="button button--secondary" disabled={busy} onClick={loadAudit}>{records ? 'Actualizar ingresos' : 'Ver ingresos'}</button>
      {records && (records.length ? <div className="packing-sharing__audit"><table className="data-table"><thead><tr>
        <th>Nombre</th><th>Inicio en Lima</th><th>Dirección IP</th><th>Navegador</th><th>Fin o vencimiento</th>
      </tr></thead><tbody>{records.map(item => <tr key={item.id}>
        <td>{item.name}</td><td>{reportClock(item.started_at)}</td><td>{item.ip || '—'}</td><td>{item.user_agent || '—'}</td>
        <td>{reportClock(item.ended_at ?? item.expires_at)}</td>
      </tr>)}</tbody></table></div> : <p>Todavía no se registran ingresos.</p>)}
    </details>}
  </div>
}
