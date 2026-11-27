import { useEffect, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { LoadingState } from '../../shared/ui/PageState'
import { PackingProgressBars } from './components/PackingProgressBars'
import { SharedProgressTable } from './components/SharedProgressTable'
import { SharedReportFooter, SharedReportHeader, SharedReportHistory, SharedReportMasthead } from './components/SharedProgressReport'
import { closeOrderProgressSession, plantDate, readSharedOrderProgress, startOrderProgressSession, type SharedOrderProgress } from './packingProgress'
import './packing-progress.css'
import './shared-packing-progress.css'

export default function SharedOrderProgressPage() {
  const invitation = useLocation().hash.slice(1)
  return <OrderConsultation key={invitation} invitation={invitation} />
}

function OrderConsultation({ invitation }: { invitation: string }) {
  const storageKey = `tsm:order-progress:${invitation}`
  const [name, setName] = useState('')
  const [token, setToken] = useState(() => {
    try { return invitation ? sessionStorage.getItem(storageKey) ?? '' : '' } catch { return '' }
  })
  const [data, setData] = useState<SharedOrderProgress | null>(null)
  const [packingId, setPackingId] = useState<number | null>(null)
  const [date, setDate] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)

  function remember(value: string) {
    try {
      if (value) sessionStorage.setItem(storageKey, value)
      else sessionStorage.removeItem(storageKey)
    } catch { /* Memory still supports a session if browser storage is disabled. */ }
    setToken(value)
  }

  useEffect(() => {
    if (!token) return
    let pending: AbortController | null = null
    function load() {
      if (pending) return
      const controller = new AbortController()
      pending = controller
      readSharedOrderProgress(token, packingId, date, controller.signal).then(result => {
        if (!controller.signal.aborted) { setData(result.data); setError('') }
      }).catch(reason => {
        if (controller.signal.aborted) return
        if (reason instanceof ApiClientError && reason.status === 401) {
          setData(null); remember('')
        }
        setError(reason instanceof Error ? reason.message : 'No se pudo consultar el avance.')
      }).finally(() => { pending = null })
    }
    load()
    const timer = window.setInterval(() => { if (!document.hidden) load() }, 15_000)
    return () => { pending?.abort(); window.clearInterval(timer) }
  }, [token, packingId, date, reload])

  async function enter(event: FormEvent) {
    event.preventDefault()
    if (!invitation || busy || !name.trim()) return
    setBusy(true); setError('')
    try {
      const result = await startOrderProgressSession(invitation, name.trim())
      setPackingId(null); setDate(''); remember(result.token)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo iniciar la sesión.')
    } finally { setBusy(false) }
  }

  async function leave() {
    setBusy(true); setError('')
    try {
      await closeOrderProgressSession(token)
      setData(null); remember('')
    } catch (reason) {
      if (reason instanceof ApiClientError && reason.status === 401) { setData(null); remember('') }
      else setError('No se pudo cerrar la sesión. Intenta otra vez.')
    } finally { setBusy(false) }
  }

  return <main className={`shared-progress progress-sheet${token ? '' : ' progress-sheet--login'}`}>
    <SharedReportMasthead title={data ? 'Informe general de avance' : 'Consulta de avance'} order={data?.order} context={data?.progress.packing_name || 'Consulta de la OT'} />
    {!token ? <section className="progress-sheet__section">
      <h2>Ingresa tu nombre</h2>
      {invitation ? <form className="progress-sheet__section-body" onSubmit={enter}>
        <label className="field"><span>Nombre tal como se registró para esta OT</span>
          <input type="text" name="name" autoComplete="name" value={name} maxLength={120} required onChange={event => setName(event.target.value)} />
        </label>
        <p>Al ingresar se registran tu nombre, la hora, la dirección IP y el navegador.</p>
        <button type="submit" className="button button--primary" disabled={busy || !name.trim()}>{busy ? 'Ingresando…' : 'Ver avance'}</button>
      </form> : <p>Abre el enlace completo que te enviaron.</p>}
    </section> : data ? <>
      <div className="shared-progress__actions progress-sheet__account"><strong>{data.name}</strong>
        <button type="button" className="button button--secondary" onClick={leave} disabled={busy}>Cerrar sesión</button>
      </div>
      <SharedReportHeader data={data.progress} />
      <section className="progress-sheet__section" aria-label="Resumen del avance">
        <h2>B. Avance general</h2>
        <div className="shared-progress__actions">
          {data.packings.length > 1 && <label className="field"><span>Packing list</span>
            <select value={packingId ?? data.selected_id} onChange={event => setPackingId(Number(event.target.value))}>
              {data.packings.map(packing => <option key={packing.id} value={packing.id}>{packing.name}</option>)}
            </select></label>}
          <label className="field"><span>Avance al día</span><input type="date" max={plantDate()} value={date} onChange={event => setDate(event.target.value)} /></label>
          {date && <button type="button" className="button button--secondary" onClick={() => setDate('')}>Ver avance actual</button>}
        </div>
        {data.progress.exists_at_date ? <PackingProgressBars summary={data.progress.summary} report /> : <p>No había avance confirmado en esta fecha.</p>}
      </section>
      {data.progress.exists_at_date && <section className="progress-sheet__section">
        <h2>C. Avance por código · Packing list</h2>
        <SharedProgressTable rows={data.progress.rows} structures={data.progress.structures} />
      </section>}
      <SharedReportHistory days={data.progress.days} reports={data.reports} date={date} />
      <SharedReportFooter order={data.order} scope={data.progress.packing_name} />
    </> : error ? <button type="button" className="button button--secondary" onClick={() => setReload(value => value + 1)}>Reintentar</button> : <LoadingState label="Cargando avance" />}
    {error && <p role="alert" className="progress-sheet__error">{error}</p>}
  </main>
}
