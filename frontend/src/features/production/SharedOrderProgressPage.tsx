import { useEffect, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { LoadingState } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import { Modal } from '../../shared/ui/Modal'
import { OrderDetailHeader, OrderDetailIndicators, OrderDetailPhoto, OrderDetailPhotoViewer, OrderDetailReview, OrderDetailTabs, orderDetailTabs, type OrderDetailSection } from '../orders/components/OrderDetailChrome'
import { OrderPackingSheet } from '../orders/components/OrderPackingProgress'
import { SharedReportMasthead, reportClock } from './components/SharedProgressReport'
import {
  closeOrderProgressSession, plantDate, readSharedOrderCover, readSharedOrderDetail, readSharedOrderProgress,
  startOrderProgressSession, type SharedOrderDetail, type SharedOrderEvent, type SharedOrderProgress,
} from './packingProgress'
import './packing-progress.css'
import './shared-packing-progress.css'
import '../../styles/order-document-workspace.css'
import '../orders/orderWorkspaceRefresh.css'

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
  const [detail, setDetail] = useState<SharedOrderDetail | null>(null)
  const [packingId, setPackingId] = useState<number | null>(null)
  const [date, setDate] = useState('')
  const [error, setError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)

  function remember(value: string) {
    try {
      if (value) sessionStorage.setItem(storageKey, value)
      else sessionStorage.removeItem(storageKey)
    } catch { /* Memory still supports a session if browser storage is disabled. */ }
    if (!value) { setData(null); setDetail(null); setDetailError('') }
    setToken(value)
  }

  useEffect(() => {
    if (!token) return
    setDetailError('')
    let pending: AbortController | null = null
    function load() {
      if (pending) return
      const controller = new AbortController()
      pending = controller
      readSharedOrderDetail(token, controller.signal).then(result => {
        if (!controller.signal.aborted) { setDetail(result.data); setDetailError('') }
      }).catch(reason => {
        if (controller.signal.aborted) return
        if (reason instanceof ApiClientError && reason.status === 401) {
          remember('')
          setError(reason.message)
        } else setDetailError(reason instanceof Error ? reason.message : 'No se pudo cargar el detalle de la OT.')
      }).finally(() => { pending = null })
    }
    load()
    const timer = window.setInterval(() => { if (!document.hidden) load() }, 60_000)
    return () => { pending?.abort(); window.clearInterval(timer) }
  }, [token, reload])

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

  if (token && data && detail) return <SharedDetail token={token} name={data.name} detail={detail} data={data}
    date={date} onDate={setDate} onPacking={setPackingId} error={error} busy={busy} onLeave={() => void leave()} />

  const loadingError = detailError || error
  return <main className="shared-progress progress-sheet progress-sheet--login">
    <SharedReportMasthead title="Consulta de la OT" context="Acceso compartido" />
    {!token ? <section className="progress-sheet__section">
      <h2>Ingresa tu nombre</h2>
      {invitation ? <form className="progress-sheet__section-body" onSubmit={enter}>
        <label className="field"><span>Nombre tal como se registró para esta OT</span>
          <input type="text" name="name" autoComplete="name" value={name} maxLength={120} required onChange={event => setName(event.target.value)} />
        </label>
        <p>Al ingresar se registran tu nombre, la hora, la dirección IP y el navegador.</p>
        <button type="submit" className="button button--primary" disabled={busy || !name.trim()}>{busy ? 'Ingresando…' : 'Ver detalle de la OT'}</button>
      </form> : <p>Abre el enlace completo que te enviaron.</p>}
    </section> : loadingError ? <button type="button" className="button button--secondary" onClick={() => setReload(value => value + 1)}>Reintentar</button> : <LoadingState label="Cargando detalle de la OT" />}
    {loadingError && <p role="alert" className="progress-sheet__error">{loadingError}</p>}
  </main>
}

function SharedDetail({ token, name, detail, data, date, onDate, onPacking, busy, error, onLeave }: {
  token: string; name: string; detail: SharedOrderDetail; data: SharedOrderProgress; date: string
  onDate: (value: string) => void; onPacking: (value: number) => void; busy: boolean; error: string; onLeave: () => void
}) {
  const [section, setSection] = useState<OrderDetailSection>(data.progress ? 'progress' : 'summary')
  const [coverUrl, setCoverUrl] = useState('')
  const [modal, setModal] = useState<{ type: 'cover' | 'messages' | 'notices'; trigger: HTMLButtonElement } | null>(null)
  useEffect(() => {
    if (detail.cover == null) return
    const controller = new AbortController()
    let url = ''
    readSharedOrderCover(token, controller.signal).then(blob => {
      if (!blob || controller.signal.aborted) return
      url = URL.createObjectURL(blob)
      setCoverUrl(url)
    }).catch(() => {})
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); setCoverUrl('') }
  }, [token, detail.cover?.version])

  const actions = <>
    <div className="ot-workspace__action-group" role="group" aria-label="Comunicación de la OT">
      <button type="button" className="button button--secondary ot-workspace__icon-action" aria-label="Avisos" title="Avisos" aria-haspopup="dialog"
        onClick={event => setModal({ type: 'notices', trigger: event.currentTarget })}><Icon name="bell" /></button>
      <button type="button" className="button button--secondary ot-workspace__icon-action" aria-label="Mensajería" title="Mensajería" aria-haspopup="dialog"
        onClick={event => setModal({ type: 'messages', trigger: event.currentTarget })}><Icon name="message" /></button>
    </div>
    <div className="ot-workspace__action-group">
      <button type="button" className="button button--secondary" disabled={busy} onClick={onLeave}>Cerrar sesión</button>
    </div>
  </>
  const statistics = <OrderDetailIndicators progress={detail.progress} lots={detail.lots} completed={detail.completed}
    total={detail.total} personnel={detail.personnel.length} packing={detail.packing} galvanizing={detail.galvanizing_progress} />
  const review = <OrderDetailReview statistics={statistics} history={<SharedEvents events={detail.history} empty="Sin cambios registrados." />} />
  const progress = <section className="ot-progress" aria-labelledby="shared-packing-title">
    <div className="ot-progress__toolbar">
      <h2 id="shared-packing-title">Packing list</h2>
      {data.selected_id !== null && <><select aria-label="Lote" value={data.selected_id} onChange={event => onPacking(Number(event.target.value))}>
        {data.packings.map(packing => <option key={packing.id} value={packing.id}>{packing.name}</option>)}
      </select>
      <label className="ot-progress__cut"><span>Corte</span><input type="date" aria-label="Avance al día"
        max={plantDate()} value={date || data.progress?.days[0]?.date || ''} onChange={event => onDate(event.target.value)} /></label>
      {date && <button type="button" className="button button--secondary" onClick={() => onDate('')}>Ver avance actual</button>}</>}
      {review}
    </div>
    {!data.progress ? <p>Esta OT todavía no tiene un packing list con avance confirmado.</p> : data.progress.exists_at_date
      ? <OrderPackingSheet key={data.selected_id} name={data.progress.packing_name} rows={data.progress.rows} summary={data.progress.summary} />
      : <p>No había avance confirmado en esta fecha.</p>}
  </section>
  const reports = date ? data.reports.filter(report => report.date === date) : data.reports

  return <main className="page-stack ot-detail ot-workspace ot-workspace--shared" aria-labelledby="order-title">
    <OrderDetailHeader number={detail.number} status={detail.status} description={detail.description ?? ''}
      client={detail.client} actions={actions} photo={detail.cover && coverUrl ? <OrderDetailPhoto
        photo={{ ...detail.cover, src: coverUrl }} onPreview={event => setModal({ type: 'cover', trigger: event.currentTarget })} /> : undefined}>
      {statistics}
    </OrderDetailHeader>
    <div className="ot-detail__workspace">
      <OrderDetailTabs tabs={orderDetailTabs} active={section} onSelect={setSection} />
      <div id="order-workspace-panel" className={`ot-detail__panel ot-detail__panel--${section}`} role="tabpanel" aria-labelledby={`order-tab-${section}`}>
        {section === 'progress' ? progress : <>
          <div className="ot-workspace__review-toolbar">{review}</div>
          <SharedSection section={section} detail={detail} reports={reports} />
        </>}
      </div>
    </div>
    {error && <p role="alert" className="progress-sheet__error">{error}</p>}
    <footer className="ot-workspace__visitor">Consulta de la OT · {name}</footer>
    {modal?.type === 'cover' && coverUrl && <OrderDetailPhotoViewer src={coverUrl} description="Foto de referencia de la OT"
      trigger={modal.trigger} onClose={() => setModal(null)} />}
    {modal && modal.type !== 'cover' && <Modal label={modal.type === 'notices' ? 'Avisos' : 'Mensajería'}
      returnFocus={modal.trigger} onClose={() => setModal(null)} closeOnBackdrop dialogClassName="ot-workspace__cover-dialog">
      <button type="button" className="button button--secondary" onClick={() => setModal(null)}>Cerrar</button>
      <SharedEvents events={modal.type === 'notices'
        ? detail.messages.filter(event => event.important) : detail.messages} empty={modal.type === 'notices' ? 'Sin avisos para esta OT.' : 'Sin mensajes para esta OT.'} />
    </Modal>}
  </main>
}

function SharedEvents({ events, empty }: { events: SharedOrderEvent[]; empty: string }) {
  return events.length ? <ul className="ot-workspace__published-list">{events.map(event => <li key={event.id}>
    <small>{[event.author, event.date && reportClock(event.date)].filter(Boolean).join(' · ')}</small>
    <p>{event.text}</p>
  </li>)}</ul> : <p>{empty}</p>
}

function SharedFiles({ files, empty }: { files: Array<{ id: number; name: string; url: string | null }>; empty: string }) {
  return files.length ? <ul className="ot-workspace__published-list">{files.map(file => <li key={file.id}>
    <span>{file.name}</span>{file.url && <a href={file.url} target="_blank" rel="noreferrer">Abrir en Drive</a>}
  </li>)}</ul> : <p>{empty}</p>
}

function SharedSection({ section, detail, reports }: {
  section: OrderDetailSection; detail: SharedOrderDetail; reports: SharedOrderProgress['reports']
}) {
  const title = orderDetailTabs.find(tab => tab.id === section)?.label
  return <section className="ot-workspace__published">
    <h2>{title}</h2>
    {section === 'summary' && <>
      <dl className="ot-workspace__published-list">
        <div><dt>Suministro</dt><dd>{detail.description || '—'}</dd></div>
        <div><dt>Cliente</dt><dd>{detail.client || '—'}</dd></div>
        <div><dt>Inicio documental</dt><dd>{detail.start ?? '—'}</dd></div>
        <div><dt>Término documental</dt><dd>{detail.end ?? '—'}</dd></div>
      </dl>
      <SharedFiles files={detail.documents.filter(file => file.category === 'origen')} empty="Sin documento de origen publicado." />
    </>}
    {section === 'photos' && <>
      <SharedFiles files={detail.photos} empty="Sin fotografías publicadas." />
      <h3>Reportes fotográficos</h3>
      <SharedFiles files={reports.map((report, index) => ({ id: index, name: report.date, url: report.url }))}
        empty="No hay reporte fotográfico para esta fecha." />
    </>}
    {section === 'personnel' && (detail.personnel.length ? <ul className="ot-workspace__published-list">{detail.personnel.map(person => <li key={person.name}>
      <strong>{person.name}</strong><span>{person.processes}</span>
    </li>)}</ul> : <p>Sin personal asignado.</p>)}
    {section === 'labor' && (detail.labor ? <dl className="ot-workspace__published-list">
      <div><dt>Horas registradas</dt><dd>{detail.labor.hours.toLocaleString('es-PE')} h</dd></div>
      <div><dt>Días con tareo</dt><dd>{detail.labor.days}</dd></div>
    </dl> : <p>Sin horas publicadas.</p>)}
    {section === 'plans' && <SharedFiles files={detail.documents.filter(file => file.category === 'planos')} empty="Sin planos publicados." />}
    {section === 'other' && <SharedFiles files={detail.documents.filter(file => file.category === 'otros')} empty="Sin otros documentos publicados." />}
    {section === 'incidents' && (detail.incidents.length ? <ul className="ot-workspace__published-list">{detail.incidents.map(incident => <li key={incident.id}>
      <strong>{incident.description}</strong><span>{[incident.state, incident.component_code, incident.reported_at && reportClock(incident.reported_at)].filter(Boolean).join(' · ')}</span>
    </li>)}</ul> : <p>Sin incidencias registradas.</p>)}
  </section>
}
