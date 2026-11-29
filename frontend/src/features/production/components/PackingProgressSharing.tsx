import { useEffect, useState, type FormEvent } from 'react'
import { getJson, postJson } from '../../../shared/api/client'
import { useCan, useSession } from '../../../shared/session'
import { ApiErrorNotice } from '../../../shared/ui/PageState'
import { plantDate, sharedPagePath, sharingPath, type ProgressSharingSettings } from '../packingProgress'
import { OrderProgressAccessPanel } from './OrderProgressAccessPanel'

export function PackingProgressSharing({ orderId, packingListId }: { orderId: number; packingListId: number }) {
  const path = sharingPath(orderId, packingListId)
  const canPrepareReport = useCan('reports.generate')
  const user = useSession()
  const canShareProgress = Boolean(user?.roles.includes('administrador_sistema') && user.permissions.includes('ot.view'))
  const [settings, setSettings] = useState<ProgressSharingSettings | null>(null)
  const [label, setLabel] = useState('')
  const [issued, setIssued] = useState('')
  const [notice, setNotice] = useState('')
  const [reportDate, setReportDate] = useState(plantDate)
  const [reportUrl, setReportUrl] = useState('')
  const [error, setError] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    getJson<{ data: ProgressSharingSettings }>(path, controller.signal).then(result => setSettings(result.data))
      .catch(reason => { if (!controller.signal.aborted) setError(reason) })
    return () => controller.abort()
  }, [path])

  async function manage(payload: Record<string, unknown>) {
    setBusy(true)
    setError(null)
    setNotice('')
    try {
      const result = await postJson<{ data: ProgressSharingSettings; token: string | null }>(path, payload)
      setSettings(result.data)
      if (result.token) {
        setIssued(`${window.location.origin}${sharedPagePath}#${result.token}`)
        setLabel('')
      }
      if (payload.action === 'revoke') { setIssued(''); setNotice('Enlace desactivado.') }
      if (payload.action === 'save_report') { setReportUrl(''); setNotice('Reporte fotográfico guardado.') }
      if (payload.action === 'remove_report') setNotice('Enlace del reporte retirado.')
    } catch (reason) { setError(reason instanceof Error ? reason : new Error('No se pudo guardar el cambio.')) }
    finally { setBusy(false) }
  }

  function create(event: FormEvent) {
    event.preventDefault()
    void manage({ action: 'create', mode: 'plant', label })
  }

  return <section className="packing-sharing" aria-label="Administrar enlaces y reportes fotográficos">
    {error && <ApiErrorNotice error={error} />}
    {notice && <p role="status">{notice}</p>}
    <div>
      <h3>Enlace de edición para planta</h3>
      <form className="packing-sharing__fields" onSubmit={create}>
        <label className="field"><span>Nombre del encargado</span>
          <input required maxLength={100} value={label} onChange={event => setLabel(event.target.value)} />
        </label>
        <button className="button button--primary" disabled={busy || !settings || !label.trim()}>Generar enlace de planta</button>
      </form>
      <p>Las actualizaciones quedan a nombre del encargado asignado a este enlace.</p>
      {issued && <div className="packing-sharing__issued">
        <label className="field"><span>Enlace generado</span><input readOnly value={issued} onFocus={event => event.currentTarget.select()} /></label>
        {navigator.clipboard && <button type="button" className="button button--secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(issued); setNotice('Enlace copiado.') }
          catch { setNotice('Selecciona el enlace y cópialo desde el campo.') }
        }}>Copiar enlace</button>}
        <a className="button button--secondary" href={issued} target="_blank" rel="noreferrer">Abrir enlace</a>
        <p>Cópialo ahora. Si lo pierdes, puedes desactivarlo y generar otro.</p>
      </div>}
      {settings?.links.length ? <ul className="packing-sharing__list">{settings.links.map(link => <li key={link.id}>
        <span><strong>{link.label}</strong> · {link.active ? 'Activo' : 'Desactivado'}</span>
        {link.active && <button type="button" className="button button--secondary" disabled={busy} aria-label={`Desactivar enlace de ${link.label}`} onClick={() => manage({ action: 'revoke', link_id: link.id })}>Desactivar</button>}
      </li>)}</ul> : settings && <p>Aún no hay enlaces.</p>}
    </div>
    <div>
      <h3>Reportes fotográficos de Drive</h3>
      {canPrepareReport && <p><a href={`/orders/${orderId}/reporte-fotografico`}>Preparar reporte fotográfico en TSM Core</a></p>}
      <form className="packing-sharing__fields" onSubmit={event => { event.preventDefault(); void manage({ action: 'save_report', date: reportDate, url: reportUrl }) }}>
        <label className="field"><span>Fecha del reporte</span><input type="date" value={reportDate} required max={plantDate()} onChange={event => setReportDate(event.target.value)} /></label>
        <label className="field"><span>Enlace del archivo en Drive</span><input type="url" placeholder="https://drive.google.com/file/d/…" required value={reportUrl} maxLength={2048} onChange={event => setReportUrl(event.target.value)} /></label>
        <button className="button button--primary" disabled={busy || !settings || !reportUrl.trim()}>Guardar reporte</button>
      </form>
      <p>El archivo se abre con los permisos que tenga en Drive. Guardar otra URL para la misma fecha reemplaza el enlace.</p>
      {Boolean(settings?.reports.length) && <ul className="packing-sharing__list">{settings?.reports.map(report => <li key={report.date}>
        <a href={report.url} target="_blank" rel="noreferrer">Reporte del {report.date}</a>
        <button className="button button--secondary" disabled={busy} type="button" onClick={() => manage({ action: 'remove_report', date: report.date })}>Retirar enlace</button>
      </li>)}</ul>}
    </div>
    {canShareProgress && <OrderProgressAccessPanel key={orderId} orderId={orderId} />}
  </section>
}
