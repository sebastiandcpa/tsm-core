import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import logoLight from '../../assets/tsm-core-logo-light.png'
import logoDark from '../../assets/tsm-core-logo-dark.png'
import { ApiClientError } from '../../shared/api/client'
import { getTheme, setTheme, type Theme } from '../../shared/theme'
import { LoadingState } from '../../shared/ui/PageState'
import { Icon, type IconName } from '../../shared/ui/Icon'
import { Modal } from '../../shared/ui/Modal'
import { SectionHeading } from '../../shared/ui/SectionHeading'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { formatBusinessDateTime, groupByBusinessDay } from '../../shared/businessTime'
import { OrderReader } from '../orders/components/OrderReader'
import { OrderSummaryPanel } from '../orders/components/OrderSummaryPanel'
import { OrderOriginSection } from '../orders/components/OrderOriginSection'
import { PhotoLightbox } from '../orders/components/PhotoLightbox'
import { NO_THUMBNAIL, ReportCards } from '../orders/components/ReportCards'
import { DocumentLightbox, type LightboxDocument } from '../orders/components/DocumentLightbox'
import type { OrderSummary, WorkspacePhoto } from '../orders/types'
import { OrderDetailHeader, OrderDetailIndicators, OrderDetailPhoto, OrderDetailPhotoViewer, OrderDetailReview, OrderDetailTabs, orderDetailTabs, type OrderDetailSection } from '../orders/components/OrderDetailChrome'
import { OrderMotionIcon } from '../orders/components/OrderMotionIcon'
import { OrderPackingSheet, ProgressSaveStatus } from '../orders/components/OrderPackingProgress'
import { reportClock } from './components/SharedProgressReport'
import {
  orderSharedPagePath, plantDate, readSharedOrderCover, readSharedOrderDetail, readSharedOrderProgress,
  startOrderProgressSession, readSharedOrderPhoto, readSharedOrderDocument, type SharedOrderDetail, type SharedOrderEvent, type SharedOrderProgress,
} from './packingProgress'
import './packing-progress.css'
import './shared-packing-progress.css'
import '../../styles/order-document-workspace.css'
import '../../styles/shell.css'
import '../orders/orderWorkspaceRefresh.css'
import '../orders/orders.css'
import '../orders/orderDetail.css'
import './shared-order-progress.css'

const invitationKey = 'tsm:ot-guest-invitation'
export default function SharedOrderProgressPage() {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const [remembered, setRemembered] = useState(() => {
    try { return sessionStorage.getItem(invitationKey) ?? '' } catch { return '' }
  })
  useEffect(() => {
    try {
      for (let index = sessionStorage.length - 1; index >= 0; index--) {
        const key = sessionStorage.key(index)
        if (key?.startsWith('tsm:order-progress:')) sessionStorage.removeItem(key)
      }
    } catch { /* The guest can still use the current tab. */ }
  }, [])
  const invitation = hash ? hash.slice(1) : remembered
  return <OrderConsultation key={invitation} invitation={invitation} resume={!hash && !!remembered}
    onAuthorized={() => {
      setRemembered(invitation)
      try { sessionStorage.setItem(invitationKey, invitation) } catch { /* Retain only the reference in memory. */ }
      navigate(orderSharedPagePath, { replace: true })
    }} />
}

function GuestThemeToggle({ theme, onChange }: { theme: Theme; onChange: (theme: Theme) => void }) {
  const dark = theme === 'dark'
  return <button type="button" role="switch" className="ot-guest-theme"
    aria-label="Tema oscuro" aria-checked={dark} title={dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
    onClick={() => onChange(dark ? 'light' : 'dark')}>
    <span className="ot-guest-theme__knob" aria-hidden="true">
      <svg className="ot-guest-theme__sun" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="5" fill="currentColor" />
        <path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1"
          fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <svg className="ot-guest-theme__moon" viewBox="0 0 24 24">
        <path d="M20.5 15.2A8.6 8.6 0 0 1 8.8 3.5a8.6 8.6 0 1 0 11.7 11.7Z" fill="currentColor" />
      </svg>
    </span>
  </button>
}

function OrderConsultation({ invitation, resume, onAuthorized }: {
  invitation: string; resume: boolean; onAuthorized: () => void
}) {
  const [name, setName] = useState('')
  const [authorized, setAuthorized] = useState(resume)
  const [theme, setThemeState] = useState<Theme>(getTheme)
  const [data, setData] = useState<SharedOrderProgress | null>(null)
  const [detail, setDetail] = useState<SharedOrderDetail | null>(null)
  const [packingId, setPackingId] = useState<number | null>(null)
  const [date, setDate] = useState('')
  const [error, setError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)

  function resetSession() {
    setData(null); setDetail(null); setDetailError(''); setAuthorized(false)
  }

  function changeTheme(next: Theme) {
    setTheme(next); setThemeState(next)
  }

  useEffect(() => {
    if (!authorized) return
    setDetailError('')
    let pending: AbortController | null = null
    function load() {
      if (pending) return
      const controller = new AbortController()
      pending = controller
      readSharedOrderDetail(invitation, controller.signal).then(result => {
        if (!controller.signal.aborted) { setDetail(result.data); setDetailError('') }
      }).catch(reason => {
        if (controller.signal.aborted) return
        if (reason instanceof ApiClientError && reason.status === 401) {
          resetSession()
          setError(reason.message)
        } else setDetailError(reason instanceof Error ? reason.message : 'No se pudo cargar el detalle de la OT.')
      }).finally(() => { pending = null })
    }
    load()
    const timer = window.setInterval(() => { if (!document.hidden) load() }, 60_000)
    return () => { pending?.abort(); window.clearInterval(timer) }
  }, [authorized, invitation, reload])

  useEffect(() => {
    if (!authorized) return
    let pending: AbortController | null = null
    function load() {
      if (pending) return
      const controller = new AbortController()
      pending = controller
      readSharedOrderProgress(invitation, packingId, date, controller.signal).then(result => {
        if (!controller.signal.aborted) { setData(result.data); setError('') }
      }).catch(reason => {
        if (controller.signal.aborted) return
        if (reason instanceof ApiClientError && reason.status === 401) {
          resetSession()
        }
        setError(reason instanceof Error ? reason.message : 'No se pudo consultar el avance.')
      }).finally(() => { pending = null })
    }
    load()
    const timer = window.setInterval(() => { if (!document.hidden) load() }, 15_000)
    return () => { pending?.abort(); window.clearInterval(timer) }
  }, [authorized, invitation, packingId, date, reload])

  async function enter(event: FormEvent) {
    event.preventDefault()
    if (!invitation || busy || !name.trim()) return
    setBusy(true); setError('')
    try {
      await startOrderProgressSession(invitation, name.trim())
      setPackingId(null); setDate(''); setAuthorized(true); onAuthorized()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo iniciar la sesión.')
    } finally { setBusy(false) }
  }

  if (authorized && data && detail) return <SharedDetail invitation={invitation} name={data.name} detail={detail} data={data}
    date={date} onDate={setDate} onPacking={setPackingId} error={error} theme={theme} onTheme={changeTheme} />

  const loadingError = detailError || error
  const formError = !authorized && invitation ? loadingError : ''
  return <main className="ot-guest-entry" aria-labelledby="ot-guest-entry-title">
    {formError && <p id="ot-guest-entry-error" role="alert" className="ot-guest-entry__toast">{formError}</p>}
    <section className="ot-guest-entry__panel">
      <header><img src={theme === 'dark' ? logoDark : logoLight} alt="TSM Core" />
        <GuestThemeToggle theme={theme} onChange={changeTheme} /></header>
      <h1 id="ot-guest-entry-title">Consulta de OT</h1>
      {!authorized && invitation ? <form onSubmit={enter}>
        <label className="field"><span>Ingresa tu nombre real</span>
          <input type="text" name="name" autoComplete="name" value={name} maxLength={120} required
            aria-invalid={!!formError} aria-describedby={formError ? 'ot-guest-entry-error' : undefined}
            onChange={event => { setName(event.target.value); setError('') }} />
        </label>
        <button type="submit" className="button button--primary" disabled={busy || !name.trim()}>{busy ? 'Ingresando…' : 'Ver detalle de la OT'}</button>
      </form> : authorized ? (loadingError ? <>
        <p role="alert" className="ot-guest-entry__error">{loadingError}</p>
        <button type="button" className="button button--secondary" onClick={() => setReload(value => value + 1)}>Reintentar</button>
      </> : <LoadingState label="Cargando detalle de la OT" />) : <p>Abre el enlace que te enviaron para consultar la OT.</p>}
      <footer><span>¿Tienes una cuenta activa?</span> <Link to="/login">Iniciar sesión</Link></footer>
    </section>
  </main>
}

function SharedDetail({ invitation, name, detail, data, date, onDate, onPacking, error, theme, onTheme }: {
  invitation: string; name: string; detail: SharedOrderDetail; data: SharedOrderProgress; date: string
  onDate: (value: string) => void; onPacking: (value: number) => void; error: string
  theme: Theme; onTheme: (theme: Theme) => void
}) {
  const [section, setSection] = useState<OrderDetailSection>(data.progress ? 'progress' : 'summary')
  const [coverUrl, setCoverUrl] = useState('')
  const [modal, setModal] = useState<{ type: 'cover' | 'messages'; trigger: HTMLButtonElement } | null>(null)
  useEffect(() => {
    if (detail.cover == null) return
    const controller = new AbortController()
    let url = ''
    readSharedOrderCover(invitation, controller.signal).then(blob => {
      if (!blob || controller.signal.aborted) return
      url = URL.createObjectURL(blob)
      setCoverUrl(url)
    }).catch(() => {})
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); setCoverUrl('') }
  }, [invitation, detail.cover?.version])

  const indicators = { progress: detail.progress, lots: detail.lots, completed: detail.completed,
    total: detail.total, personnel: detail.personnel.length }
  const review = <OrderDetailReview statistics={<OrderDetailIndicators {...indicators} packing={detail.packing} />}
    history={<SharedEvents events={detail.history} empty="Sin cambios registrados." />}
    leading={<button type="button" className="button button--secondary" aria-haspopup="dialog"
      aria-label="Mensajería" title="Mensajería" onClick={event => setModal({ type: 'messages', trigger: event.currentTarget })}>
      <OrderMotionIcon name="message" />
    </button>} />
  const progress = <section className="ot-progress" aria-labelledby="shared-packing-title">
    <div className="ot-progress__toolbar">
      <h2 id="shared-packing-title">Packing list</h2>
      {data.selected_id !== null && <><select aria-label="Lote" value={data.selected_id} onChange={event => onPacking(Number(event.target.value))}>
        {data.packings.map(packing => <option key={packing.id} value={packing.id}>{packing.name}</option>)}
      </select>
      <label className="ot-progress__cut"><span>Corte</span><input type="date" aria-label="Avance al día"
        max={plantDate()} value={date || data.progress?.days[0]?.date || ''} onChange={event => onDate(event.target.value)} /></label>
      {date && <button type="button" className="button button--secondary" onClick={() => onDate('')}>Ver avance actual</button>}</>}
      {!data.progress?.exists_at_date && review}
    </div>
    <ProgressSaveStatus saved={data.progress?.last_saved} />
    {!data.progress ? <p>Esta OT todavía no tiene un packing list con avance confirmado.</p> : data.progress.exists_at_date
      ? <OrderPackingSheet key={data.selected_id} name={data.progress.packing_name} rows={data.progress.rows}
        summary={data.progress.summary} structures={data.progress.structures} review={review} />
      : <p>No había avance confirmado en esta fecha.</p>}
  </section>

  return <>
    <header className="ot-workspace__guest-bar">
      <div className="ot-workspace__guest-brand"><img src={theme === 'dark' ? logoDark : logoLight} alt="TSM Core" /> <span>Consulta de OT</span></div>
      <div className="ot-workspace__guest-actions">
        <GuestThemeToggle theme={theme} onChange={onTheme} />
        <div className="ot-workspace__guest-identity">
          <span aria-hidden="true" className="ot-workspace__guest-avatar">{name.trim().charAt(0).toLocaleUpperCase('es')}</span>
          <span><strong>{name}</strong><small>Invitado</small></span>
        </div>
        <Link className="button button--primary" to="/login">Iniciar sesión</Link>
      </div>
    </header>
    <main className="page-stack ot-detail ot-workspace ot-workspace--shared" aria-labelledby="order-title">
    <OrderDetailHeader number={detail.number} status={detail.status} description={detail.description ?? ''}
      client={detail.client} photo={detail.cover && coverUrl ? <OrderDetailPhoto
        photo={{ ...detail.cover, src: coverUrl }} onPreview={event => setModal({ type: 'cover', trigger: event.currentTarget })} /> : undefined}>
      <OrderDetailIndicators {...indicators} />
    </OrderDetailHeader>
    <div className="ot-detail__workspace">
      <OrderDetailTabs tabs={orderDetailTabs} active={section} onSelect={setSection}
        actions={section !== 'progress' ? review : undefined} />
      <div id="order-workspace-panel" className={`ot-detail__panel ot-detail__panel--${section}`} role="tabpanel" aria-labelledby={`order-tab-${section}`}>
        {section === 'progress' ? progress : <SharedSection section={section} detail={detail} invitation={invitation} />}
      </div>
    </div>
    {error && <p role="alert" className="progress-sheet__error">{error}</p>}
    {modal?.type === 'cover' && coverUrl && <OrderDetailPhotoViewer src={coverUrl} description="Foto de referencia de la OT"
      trigger={modal.trigger} onClose={() => setModal(null)} />}
    {modal?.type === 'messages' && <Modal label="Mensajería"
      returnFocus={modal.trigger} onClose={() => setModal(null)} closeOnBackdrop dialogClassName="ot-workspace__cover-dialog">
      <div className="ot-workspace__dialog-header"><h2>Mensajería</h2>
        <button type="button" className="button button--secondary" aria-label="Cerrar" onClick={() => setModal(null)}><OrderMotionIcon name="close" /></button>
      </div>
      <SharedEvents events={detail.messages} empty="Sin mensajes para esta OT." />
      <p className="ot-guest-message-note">¿Tienes una cuenta activa? <Link to="/login">Inicia sesión</Link> para escribir.</p>
    </Modal>}
    </main>
  </>
}

function SharedEvents({ events, empty }: { events: SharedOrderEvent[]; empty: string }) {
  return events.length ? <ul className="ot-workspace__published-list">{events.map(event => <li key={event.id}>
    <small>{[event.author, event.date && reportClock(event.date)].filter(Boolean).join(' · ')}</small>
    <p>{event.text}</p>
  </li>)}</ul> : <p>{empty}</p>
}

function SharedEmpty({ icon, text }: { icon: IconName; text: string }) {
  return <div className="ot-guest-empty"><Icon name={icon} /><p>{text}</p></div>
}

/** Ver y descargar documentos del enlace dentro de TSM Core (con la invitación, nunca por Drive). */
function useGuestDocuments(invitation: string) {
  const [downloading, setDownloading] = useState<number | null>(null)
  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach(url => URL.revokeObjectURL(url)), [])
  const load = useCallback(async (item: LightboxDocument) => {
    const blob = await readSharedOrderDocument(invitation, item.id, 'content')
    if (!blob) return null
    const url = URL.createObjectURL(blob)
    urls.current.push(url)
    return url
  }, [invitation])
  const download = useCallback(async (item: { id: number; name: string }) => {
    setDownloading(item.id)
    try {
      const blob = await readSharedOrderDocument(invitation, item.id, 'download')
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url; anchor.download = item.name
      document.body.append(anchor); anchor.click(); anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } finally { setDownloading(null) }
  }, [invitation])
  return { load, download, downloading }
}

function viewerDocuments(files: SharedDocument[]): LightboxDocument[] {
  return files.map(file => ({ id: file.id, name: file.name, date: file.updated_at ?? null, mime_type: file.mime_type, previewable: file.previewable }))
}

function SharedSection({ section, detail, invitation }: {
  section: OrderDetailSection; detail: SharedOrderDetail; invitation: string
}) {
  const entry = orderDetailTabs.find(tab => tab.id === section)
  if (!entry) return null
  // En Resumen la pestaña ya lo dice y sus subpestañas nombran cada parte: sin título repetido.
  const titled = section !== 'summary'
  return <section className="ot-guest-content" aria-labelledby={titled ? 'ot-guest-section-title' : undefined}
    aria-label={titled ? undefined : entry.label}>
    {titled && <SectionHeading id="ot-guest-section-title" title={entry.label} icon={entry.icon} variant="inset" />}
    {section === 'summary' && (detail.order
      ? <SharedSummary detail={detail} />
      : <><dl className="ot-guest-facts">
        <div><dt>Suministro</dt><dd>{detail.description || '—'}</dd></div>
        <div><dt>Cliente</dt><dd>{detail.client || '—'}</dd></div>
        <div><dt>Inicio documental</dt><dd>{detail.start ?? '—'}</dd></div>
        <div><dt>Término documental</dt><dd>{detail.end ?? '—'}</dd></div>
      </dl>
      <section className="ot-guest-subsection"><h3>Documento de origen</h3>
        <SharedDocumentCards invitation={invitation} files={detail.documents.filter(file => file.category === 'origen')} empty="Sin documento de origen publicado." label="Documento de origen" />
      </section></>)}
    {section === 'photos' && (detail.photos.length
      ? <SharedPhotos invitation={invitation} photos={detail.photos} />
      : <SharedEmpty icon="image" text="Sin fotografías publicadas." />)}
    {section === 'personnel' && (detail.personnel.length ? <div className="ot-guest-personnel"><table>
      <thead><tr><th scope="col">Persona</th><th scope="col">Procesos</th></tr></thead><tbody>
        {detail.personnel.map(person => <tr key={person.name}><th scope="row">{person.name}</th><td>{person.processes || '—'}</td></tr>)}
      </tbody></table></div> : <SharedEmpty icon="people" text="Sin personal asignado." />)}
    {section === 'labor' && (detail.labor ? <dl className="ot-guest-facts ot-guest-facts--metrics">
      <div><dt>Horas registradas</dt><dd>{detail.labor.hours.toLocaleString('es-PE')} h</dd></div>
      <div><dt>Días con tareo</dt><dd>{detail.labor.days}</dd></div>
    </dl> : <SharedEmpty icon="clock" text="Sin horas publicadas." />)}
    {section === 'reports' && <SharedDocumentCards invitation={invitation} files={detail.documents.filter(file => file.category === 'reportes')} empty="Sin reportes publicados." label="Reportes por día" />}
    {section === 'other' && <SharedDocumentCards invitation={invitation} files={detail.documents.filter(file => file.category === 'otros')} empty="Sin documentos publicados." label="Documentos de la OT" />}
    {section === 'incidents' && (detail.incidents.length ? <ul className="ot-guest-incidents">{detail.incidents.map(incident => <li key={incident.id}>
      <div><strong>{incident.description}</strong><small>{[incident.component_code, incident.reported_at && reportClock(incident.reported_at)].filter(Boolean).join(' · ')}</small></div>
      <StatusBadge status={incident.state} />
    </li>)}</ul> : <SharedEmpty icon="warning" text="Sin incidencias registradas." />)}
  </section>
}

function SharedSummary({ detail }: { detail: SharedOrderDetail }) {
  const order = { ...detail.order, description: detail.order?.description ?? detail.description, client: detail.order?.client ?? detail.client } as OrderSummary
  return <OrderReader label="Consultar expediente de la OT" className="ot-summary-reader" items={[
    { id: 'information', label: 'Suministro y entrega', meta: 'Suministro, cantidad y destino', icon: 'info', content: <OrderSummaryPanel order={order} section="information" /> },
    { id: 'dates', label: 'Fechas', meta: 'Documento, fabricación y despacho', icon: 'calendar', content: <OrderSummaryPanel order={order} section="dates" /> },
    { id: 'origin', label: 'Documento de origen', meta: 'Referencia, Sub-OT y características', icon: 'document',
      content: <OrderOriginSection origin={order.origin} orderClient={order.client} inOverview editPath={null} /> },
    ...(detail.labor ? [{ id: 'hours', label: 'Horas registradas', meta: 'Tareo y esfuerzo de la OT', icon: 'timer' as IconName,
      content: <dl className="ot-guest-facts ot-guest-facts--metrics">
        <div><dt>Horas registradas</dt><dd>{detail.labor.hours.toLocaleString('es-PE')} h</dd></div>
        <div><dt>Días con tareo</dt><dd>{detail.labor.days}</dd></div>
      </dl> }] : []),
  ]} />
}

type SharedPhoto = SharedOrderDetail['photos'][number]

function sharedPhotoMoment(photo: SharedPhoto) {
  const moment = formatBusinessDateTime(photo.date || photo.capture_date || photo.updated_at)
  return moment ? `${photo.date_source === 'capture' ? 'Tomada' : 'Subida'} ${moment}` : null
}

/** La galería del enlace: miniaturas como con sesión, leídas con la invitación (que no va en la URL). */
function SharedPhotos({ invitation, photos }: { invitation: string; photos: SharedPhoto[] }) {
  const [thumbs, setThumbs] = useState<Record<number, string>>({})
  const [full, setFull] = useState<Record<number, string>>({})
  const [broken, setBroken] = useState<number[]>([])
  const [open, setOpen] = useState<{ id: number; trigger: HTMLElement } | null>(null)
  const urls = useRef<string[]>([])
  const requested = useRef(new Set<string>())
  const controller = useRef(new AbortController())

  useEffect(() => {
    const active = controller.current
    const created = urls.current
    return () => { active.abort(); created.forEach(url => URL.revokeObjectURL(url)) }
  }, [])

  const load = useCallback((id: number, kind: 'thumbnail' | 'image') => {
    const key = `${kind}-${id}`
    if (requested.current.has(key)) return
    requested.current.add(key)
    readSharedOrderPhoto(invitation, id, kind, controller.current.signal).then(blob => {
      if (!blob) { if (kind === 'thumbnail') setBroken(list => [...list, id]); return }
      const url = URL.createObjectURL(blob)
      urls.current.push(url)
      if (kind === 'thumbnail') setThumbs(map => ({ ...map, [id]: url }))
      else setFull(map => ({ ...map, [id]: url }))
    }).catch(() => { if (kind === 'thumbnail') setBroken(list => [...list, id]) })
  }, [invitation])

  useEffect(() => { photos.forEach(photo => load(photo.id, 'thumbnail')) }, [photos, load])

  const viewerPhotos = useMemo<WorkspacePhoto[]>(() => photos.map(photo => ({
    id: photo.id, name: photo.name, image_url: full[photo.id] ?? '', thumbnail_url: null,
    effective_date: photo.date, capture_date: photo.capture_date, updated_at: photo.updated_at,
    date_source: photo.date_source, uploaded_by: photo.uploaded_by,
  })), [photos, full])
  const previewOf = useCallback((photo: WorkspacePhoto) => thumbs[Number(photo.id)] ?? null, [thumbs])
  const onShow = useCallback((photo: WorkspacePhoto) => load(Number(photo.id), 'image'), [load])

  const days = groupByBusinessDay(photos, photo => photo.date)
  return <div className="workspace-photo-days ot-guest-photos">
    {days.map((day, index) => <details key={day.key} open={index === 0} className="ot-guest-photo-day">
      <summary><Icon name="calendar" /><span>{day.label}</span>
        <small>{day.items.length} {day.items.length === 1 ? 'foto' : 'fotos'}</small><Icon name="chevronDown" /></summary>
      <div className="workspace-photo-grid">{day.items.map(photo => {
        const moment = sharedPhotoMoment(photo)
        const failed = broken.includes(photo.id)
        return <article className="workspace-photo-card" key={photo.id}>
          <button type="button" className="workspace-photo-card__open" aria-label={`Ver ${photo.name}`}
            onClick={event => setOpen({ id: photo.id, trigger: event.currentTarget })}>
            {failed || !thumbs[photo.id]
              ? <span className="workspace-photo-card__placeholder">
                  <Icon name="image" /><small>{failed ? 'Vista previa no disponible' : 'Cargando…'}</small>
                </span>
              : <img src={thumbs[photo.id]} alt={photo.name} decoding="async" />}
            <strong>{photo.name}</strong>
          </button>
          {(moment || photo.uploaded_by) && <small>{photo.uploaded_by || 'Usuario no informado'}{moment ? ` · ${moment}` : ''}</small>}
        </article>
      })}</div>
    </details>)}
    {open && <PhotoLightbox photos={viewerPhotos} startId={open.id} returnFocus={open.trigger}
      previewOf={previewOf} onShow={onShow} onClose={() => setOpen(null)} />}
  </div>
}

type SharedDocument = SharedOrderDetail['documents'][number]

/** Reportes y Documentos del enlace: tarjetas con vista previa; ver y descargar sin salir de TSM Core. */
function SharedDocumentCards({ invitation, files: reports, empty, label }: {
  invitation: string; files: SharedDocument[]; empty: string; label: string
}) {
  const [thumbs, setThumbs] = useState<Record<number, string | null>>({})
  const [open, setOpen] = useState<{ id: number; trigger: HTMLElement } | null>(null)
  const { load, download, downloading } = useGuestDocuments(invitation)
  useEffect(() => {
    const controller = new AbortController()
    const created: string[] = []
    reports.forEach(report => {
      // ZIP, RAR y otros formatos sin miniatura: la tarjeta muestra el formato.
      if (NO_THUMBNAIL.test(report.name)) { setThumbs(map => ({ ...map, [report.id]: null })); return }
      readSharedOrderDocument(invitation, report.id, 'thumbnail', controller.signal).then(blob => {
        const url = blob ? URL.createObjectURL(blob) : null
        if (url) created.push(url)
        setThumbs(map => ({ ...map, [report.id]: url }))
      }).catch(() => setThumbs(map => ({ ...map, [report.id]: null })))
    })
    return () => { controller.abort(); created.forEach(url => URL.revokeObjectURL(url)) }
  }, [invitation, reports])

  if (!reports.length) return <SharedEmpty icon="document" text={empty} />
  return <>
    <ReportCards label={label}
      reports={reports.map(report => ({ id: report.id, name: report.name, date: report.updated_at ?? null, by: report.uploaded_by,
        thumbnail: thumbs[report.id] === undefined ? null : thumbs[report.id] || false }))}
      onOpen={(item, trigger) => setOpen({ id: item.id, trigger })}
      actions={(item) => <>
        <button type="button" className="button button--secondary" onClick={event => setOpen({ id: item.id, trigger: event.currentTarget })}>
          <Icon name="view" />Ver
        </button>
        <button type="button" className="button button--secondary" disabled={downloading === item.id} onClick={() => void download(item)}>
          <Icon name="download" />{downloading === item.id ? 'Descargando…' : 'Descargar'}
        </button>
      </>} />
    {open && <DocumentLightbox documents={viewerDocuments(reports)} startId={open.id} returnFocus={open.trigger}
      load={load} onDownload={item => void download(item)} onClose={() => setOpen(null)} />}
  </>
}
