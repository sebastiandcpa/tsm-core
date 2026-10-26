import { cloneElement, useCallback, useEffect, useId, useRef, useState, type ReactElement } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useSession } from '../../shared/session'
import { usePendingChanges } from '../../shared/ui/PendingChanges'
import { PhotoEditor } from './components/PhotoEditor'
import { ReportPhotoPreview } from './components/ReportPhotoPreview'
import { WrittenEditorTabs } from './WrittenEditorTabs'
import { GeneralProductionPreview } from './GeneralProductionPreview'
import { MAX_LOCAL_PHOTOS, NO_EDIT, nextLocalPhotoId, readLocalPhoto } from './photoEditing'
import { preparePhotoReportDocument } from './photoReportDocument'
import {
  GENERAL_TEMPLATES, filterError, generateGeneralReport, generalPhotoSource, listGeneralDrafts,
  loadGeneralSource, mergeGeneralSource, newGeneralReport, saveGeneralDraft,
  type GeneralActivity, type GeneralDraft, type GeneralOrder, type GeneralPhoto, type GeneralReport,
} from './generalProductionReport'
import './writtenReports.css'
import './generalProductionReports.css'

function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId()
  return <div className="written-field"><label htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>
}
const message = (reason: unknown) => reason instanceof Error ? reason.message : 'No se pudo completar la operación. Inténtalo de nuevo.'

export function GeneralProductionReportsPage() {
  const user = useSession()
  const [params] = useSearchParams()
  const [report, setReport] = useState<GeneralReport>(() => {
    const initial = newGeneralReport()
    if (params.get('start')) initial.start = params.get('start')!
    if (params.get('end')) initial.end = params.get('end')!
    if (params.get('kind') === 'daily') {
      initial.kind = 'daily'; initial.title = GENERAL_TEMPLATES.daily; initial.end = initial.start
    }
    return initial
  })
  const [filters, setFilters] = useState(report)
  const [orders, setOrders] = useState<GeneralOrder[]>([])
  const [gallery, setGallery] = useState<GeneralPhoto[]>([])
  const [notices, setNotices] = useState<string[]>([])
  const [drafts, setDrafts] = useState<GeneralDraft[]>([])
  const [draftId, setDraftId] = useState<string>(() => crypto.randomUUID())
  const [dirty, setDirty] = useState(false)
  const [saved, setSaved] = useState('Sin guardar · borradores en este equipo')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [tab, setTab] = useState('content')
  const [activityId, setActivityId] = useState('')
  const [editing, setEditing] = useState<GeneralPhoto | null>(null)
  const [expanded, setExpanded] = useState<{ photo: GeneralPhoto; focus: HTMLElement | null } | null>(null)
  const [resultUrl, setResultUrl] = useState('')
  const mounted = useRef(true)
  const request = useRef<AbortController | null>(null)
  const pending = usePendingChanges()
  const update = useCallback((next: GeneralReport | ((previous: GeneralReport) => GeneralReport)) => {
    setReport(next); setDirty(true); setSaved('Cambios sin guardar'); setResultUrl('')
  }, [])
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; request.current?.abort() } }, [])
  useEffect(() => { if (resultUrl) return () => URL.revokeObjectURL(resultUrl) }, [resultUrl])
  useEffect(() => {
    if (user) listGeneralDrafts(user.id).then(setDrafts).catch(reason => setError(message(reason)))
  }, [user?.id])
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    const unregister = pending?.register({ requestAction: action => { if (window.confirm('Hay cambios sin guardar en el informe. ¿Salir de todas formas?')) action() }, allowNavigation: () => setDirty(false) })
    return () => { window.removeEventListener('beforeunload', warn); unregister?.() }
  }, [dirty, pending])
  useEffect(() => {
    const controller = new AbortController()
    if (!filterError({ ...report, scope: 'all' })) {
      setBusy('Recuperando registros…')
      loadGeneralSource({ ...report, scope: 'all' }, controller.signal).then(source => {
        if (controller.signal.aborted) return
        setOrders(source.orders); setGallery(source.photos); setNotices(source.notices)
        setReport(previous => mergeGeneralSource(previous, source))
        setActivityId(source.activities[0]?.id || '')
      }).catch(reason => { if (!controller.signal.aborted) setError(message(reason)) })
        .finally(() => { if (!controller.signal.aborted) setBusy('') })
    }
    return () => controller.abort()
    // Initial load only. Subsequent retrieval is an explicit filter action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function retrieve() {
    const invalid = filterError(filters)
    if (invalid) { setError(invalid); return }
    setBusy('Recuperando registros…'); setError('')
    const controller = new AbortController(); request.current = controller
    try {
      const source = await loadGeneralSource(filters, controller.signal)
      if (!mounted.current) return
      const title = report.title === GENERAL_TEMPLATES[report.kind] ? GENERAL_TEMPLATES[filters.kind] : report.title
      const next = mergeGeneralSource({ ...report, kind: filters.kind, start: filters.start, end: filters.end,
        scope: filters.scope, orderIds: filters.orderIds, title }, source)
      update(next); setOrders(source.orders); setGallery(source.photos); setNotices(source.notices)
      setActivityId(next.activities[0]?.id || '')
    } catch (reason) { if (mounted.current && !controller.signal.aborted) setError(message(reason)) }
    finally { if (mounted.current) setBusy('') }
  }
  async function save() {
    if (!user) return
    setBusy('Guardando borrador…'); setError('')
    try {
      const snapshot = { id: draftId, userId: user.id, report, orders, gallery, updatedAt: new Date().toISOString() }
      await saveGeneralDraft(snapshot)
      if (!mounted.current) return
      setDrafts(previous => [snapshot, ...previous.filter(d => d.id !== draftId)])
      setDirty(false); setSaved('Borrador guardado en este equipo')
    } catch (reason) { if (mounted.current) setError(message(reason)) }
    finally { if (mounted.current) setBusy('') }
  }
  function openDraft(id: string) {
    const draft = drafts.find(d => d.id === id)
    if (!draft || (dirty && !window.confirm('Hay cambios sin guardar. ¿Abrir el otro borrador?'))) return
    setDraftId(draft.id); setReport(draft.report); setFilters(draft.report); setOrders(draft.orders); setGallery(draft.gallery)
    setDirty(false); setSaved('Borrador recuperado de este equipo'); setActivityId(draft.report.activities[0]?.id || ''); setError(''); setResultUrl('')
  }
  function newDraft() {
    if (dirty && !window.confirm('Hay cambios sin guardar. ¿Crear otro informe?')) return
    const next = newGeneralReport()
    setDraftId(crypto.randomUUID()); setReport(next); setFilters(next); setGallery([]); setDirty(false)
    setSaved('Sin guardar · borradores en este equipo'); setActivityId(''); setError(''); setResultUrl('')
  }
  const availableOrders = report.scope === 'selected' ? orders.filter(o => report.orderIds.includes(o.id)) : orders
  const activity = report.activities.find(a => a.id === activityId) || report.activities[0]
  function patchActivity(patch: Partial<GeneralActivity>) {
    if (activity) update(previous => ({ ...previous, activities: previous.activities.map(a => a.id === activity.id ? { ...a, ...patch } : a) }))
  }
  function addActivity() {
    if (!availableOrders.length) { setError('Recupera las OTs antes de agregar un trabajo.'); return }
    const row: GeneralActivity = { id: `manual:${crypto.randomUUID()}`, orderId: availableOrders[0].id, date: report.start,
      process: '', work: '', status: '', observations: '', dateBasis: 'manual', origin: 'manual' }
    update(previous => ({ ...previous, activities: [...previous.activities, row] })); setActivityId(row.id)
  }
  function patchPhoto(id: string, patch: Partial<GeneralPhoto>) {
    update(previous => ({ ...previous, photos: previous.photos.map(p => p.id === id ? { ...p, ...patch } : p) }))
  }
  function togglePhoto(photo: GeneralPhoto) {
    const existing = report.photos.find(p => p.id === photo.id)
    if (!existing && report.photos.length >= 40) { setError('El informe admite hasta 40 fotografías.'); return }
    update(previous => {
      if (existing) return { ...previous, photos: previous.photos.map(p => p.id === photo.id ? { ...p, hidden: !p.hidden } : p) }
      const photos = [...previous.photos]
      const index = photos.findIndex(p => p.orderId === photo.orderId && ((p.processOrder ?? 999) > (photo.processOrder ?? 999)
        || (p.processOrder ?? 999) === (photo.processOrder ?? 999) && p.date > photo.date))
      photos.splice(index < 0 ? photos.length : index, 0, { ...photo, hidden: false })
      return { ...previous, photos }
    })
  }
  function movePhoto(id: string, direction: number) {
    update(previous => {
      const photos = [...previous.photos], index = photos.findIndex(p => p.id === id), photo = photos[index]
      let target = index + direction
      while (target >= 0 && target < photos.length && photos[target].orderId !== photo.orderId) target += direction
      if (target < 0 || target >= photos.length) return previous
      ;[photos[index], photos[target]] = [photos[target], photos[index]]
      return { ...previous, photos }
    })
  }
  async function addPhotos(files: FileList | null) {
    if (!files?.length) return
    if (!availableOrders.length) { setError('Recupera las OTs antes de agregar fotos.'); return }
    if (report.photos.filter(p => p.id.startsWith('local_')).length + files.length > MAX_LOCAL_PHOTOS || report.photos.length + files.length > 40) {
      setError(`Admite hasta ${MAX_LOCAL_PHOTOS} fotos del equipo y 40 en total.`); return
    }
    setBusy('Preparando fotografías…'); setError('')
    try {
      const additions: GeneralPhoto[] = []
      for (const file of Array.from(files)) {
        const image = await readLocalPhoto(file)
        additions.push({ id: nextLocalPhotoId(), orderId: availableOrders[0].id, date: report.start, process: '', name: file.name,
          title: '', description: '', hidden: false, source: '', dataUri: image.dataUri, origin: 'local' })
      }
      if (mounted.current) update(previous => ({ ...previous, photos: [...previous.photos, ...additions] }))
    } catch (reason) { if (mounted.current) setError(message(reason)) }
    finally { if (mounted.current) setBusy('') }
  }
  async function generate() {
    setBusy('Preparando PDF…'); setError(''); setResultUrl('')
    const controller = new AbortController(); request.current = controller
    try {
      const result = await generateGeneralReport(report, controller.signal)
      if (!mounted.current) return
      const url = URL.createObjectURL(new Blob([preparePhotoReportDocument(result.html_report)], { type: 'text/html;charset=utf-8' }))
      setResultUrl(url); window.open(url, '_blank', 'noopener')
    } catch (reason) { if (mounted.current && !controller.signal.aborted) setError(message(reason)) }
    finally { if (mounted.current) setBusy('') }
  }
  const includedPhotos = report.photos.filter(p => !p.hidden).length
  const pendingFilters = filters.kind !== report.kind || filters.start !== report.start || filters.end !== report.end
    || filters.scope !== report.scope || [...filters.orderIds].sort().join(',') !== [...report.orderIds].sort().join(',')
  const sourcePhotos = gallery.filter(p => p.date >= report.start && p.date <= report.end && (report.scope === 'all' || report.orderIds.includes(p.orderId)))
  return <section className="page general-reports-page" aria-label="Informes generales de producción" aria-busy={!!busy}>
    <header className="page-header"><div><Link className="general-back" to="/production">Producción</Link><h1 className="page-title">Informes generales</h1><p className="page-subtitle">Actividades por fecha y OT, con revisión antes de enviar.</p></div><button className="button button--secondary" disabled={!!busy} onClick={newDraft}>Nuevo informe</button></header>
    {report.example && <p className="general-example-banner">DATOS DE EJEMPLO · Demostración local. Las actividades y las imágenes son ilustrativas.</p>}
    <div className="general-report-toolbar"><label>Borradores en este equipo <select aria-label="Abrir borrador" value={drafts.some(d => d.id === draftId) ? draftId : ''} onChange={e => openDraft(e.target.value)} disabled={!!busy}><option value="">Seleccionar borrador…</option>{drafts.map(d => <option key={d.id} value={d.id}>{d.report.title} · {d.report.start} · {new Date(d.updatedAt).toLocaleString('es-PE')}</option>)}</select></label><span role="status">{busy || saved}</span><button className="button button--secondary" disabled={!!busy} onClick={() => void save()}>Guardar borrador</button><button className="button button--primary" disabled={!!busy || pendingFilters || (!report.activities.length && !includedPhotos)} onClick={() => void generate()}>Generar PDF</button></div>
    {pendingFilters && <p className="written-notice" role="status">Hay cambios de plantilla o filtros pendientes. Pulsa «Recuperar registros» para aplicarlos al documento.</p>}
    {error && <div className="written-notice" role="alert">{error}</div>}
    {resultUrl && <p className="written-notice" role="status">Documento preparado. <a href={resultUrl} target="_blank" rel="noreferrer">Abrir documento para guardar como PDF</a>. Elige A4 y desactiva los encabezados y pies del navegador.</p>}
    <div className="general-workbench">
      <div className="general-editor-column">
        <fieldset className="general-filter-panel" disabled={!!busy}>
          <legend>Período y órdenes de trabajo</legend>
          <Field label="Plantilla"><select value={filters.kind} onChange={e => { const kind = e.target.value as GeneralReport['kind']; setFilters(previous => ({ ...previous, kind, end: kind === 'daily' ? previous.start : previous.end })) }}><option value="daily">Parte diario de producción</option><option value="period">Informe de avance de producción</option></select></Field>
          <div className="written-meta-fields"><Field label="Fecha inicial"><input type="date" value={filters.start} onChange={e => setFilters(previous => ({ ...previous, start: e.target.value, ...(previous.kind === 'daily' ? { end: e.target.value } : {}) }))} /></Field><Field label="Fecha final"><input type="date" value={filters.end} disabled={filters.kind === 'daily'} onChange={e => setFilters(previous => ({ ...previous, end: e.target.value }))} /></Field></div>
          <Field label="Órdenes de trabajo"><select value={filters.scope} onChange={e => setFilters(previous => ({ ...previous, scope: e.target.value as GeneralReport['scope'] }))}><option value="all">Todas las OTs con actividad</option><option value="selected">Elegir OTs</option></select></Field>
          {filters.scope === 'selected' && <div className="general-order-picker" role="group" aria-label="Elegir órdenes de trabajo">{orders.map(order => <label key={order.id}><input type="checkbox" checked={filters.orderIds.includes(order.id)} onChange={() => setFilters(previous => ({ ...previous, orderIds: previous.orderIds.includes(order.id) ? previous.orderIds.filter(id => id !== order.id) : [...previous.orderIds, order.id] }))} /><span>OT {order.number}<small>{order.project}{order.hasActivity ? ' · Con registros en la última consulta' : ''}</small></span></label>)}</div>}
          <button className="button button--primary" onClick={() => void retrieve()}>Recuperar registros</button><p className="general-help">Aplica la plantilla y los filtros. Conserva las correcciones de registros coincidentes y los trabajos manuales dentro del período.</p>
        </fieldset>
        <div className="written-editor general-content-editor">
          <WrittenEditorTabs id="general-report" active={tab} onChange={setTab} sections={[{ id: 'content', label: 'Contenido', count: report.activities.length }, { id: 'photos', label: 'Fotografías', count: includedPhotos }]} />
          <fieldset disabled={!!busy} className="written-fields" role="tabpanel" id={`general-report-panel-${tab}`} aria-labelledby={`general-report-tab-${tab}`}>
            {tab === 'content' ? <>
              <section className="written-section"><h2>{GENERAL_TEMPLATES[report.kind]}</h2><p>{report.start} al {report.end} · {new Set([...report.activities, ...report.photos.filter(p => !p.hidden)].map(a => a.orderId)).size} OTs incluidas</p>
                <Field label="Título del informe"><input maxLength={160} value={report.title} onChange={e => update(previous => ({ ...previous, title: e.target.value }))} /></Field>
                <Field label={report.kind === 'daily' ? 'Resumen del día' : 'Resumen del período'}><textarea maxLength={4000} rows={3} value={report.summary} onChange={e => update(previous => ({ ...previous, summary: e.target.value }))} placeholder="Describe solo lo realizado durante las fechas indicadas." /></Field>
              </section>
              <section className="written-section"><h2>Trabajos realizados <span>{report.activities.length} registros</span></h2>
                {report.activities.length > 0 && <Field label="Trabajo a editar"><select value={activity?.id || ''} onChange={e => setActivityId(e.target.value)}>{report.activities.map((a, i) => <option key={a.id} value={a.id}>{i + 1}. {a.date} · OT {orders.find(o => o.id === a.orderId)?.number || a.orderId} · {a.process || 'Sin proceso'} · {a.work.slice(0, 45) || 'Completar descripción'}</option>)}</select></Field>}
                {!activity && <p>No hay trabajos en el período. Puedes recuperar registros o agregar un trabajo manual.</p>}
                {activity && <div className="general-activity-fields">
                  <p className="general-origin">{activity.dateBasis === 'registration' ? 'Fecha de registro: confirma o corrige el día real del trabajo.' : activity.dateBasis === 'manual' ? 'Contenido manual o corregido para este informe.' : 'Fecha de trabajo declarada en Producción.'}</p>
                  <div className="written-meta-fields"><Field label="Fecha del trabajo"><input type="date" min={report.start} max={report.end} value={activity.date} onChange={e => patchActivity({ date: e.target.value, dateBasis: 'manual' })} /></Field><Field label="OT del trabajo"><select value={activity.orderId} onChange={e => patchActivity({ orderId: Number(e.target.value), project: undefined })}>{availableOrders.map(o => <option key={o.id} value={o.id}>{o.number}</option>)}</select></Field></div>
                  <Field label="Proyecto"><input maxLength={500} value={activity.project ?? orders.find(o => o.id === activity.orderId)?.project ?? ''} onChange={e => patchActivity({ project: e.target.value })} /></Field>
                  <Field label="Proceso"><input maxLength={100} value={activity.process} onChange={e => patchActivity({ process: e.target.value })} /></Field>
                  <Field label="Trabajo realizado"><textarea maxLength={1500} rows={3} value={activity.work} onChange={e => patchActivity({ work: e.target.value })} /></Field>
                  <Field label="Estado informado"><input maxLength={100} value={activity.status} onChange={e => patchActivity({ status: e.target.value })} placeholder="Estado correspondiente al registro, si se conoce" /></Field>
                  <Field label="Observaciones del trabajo"><textarea maxLength={1000} rows={2} value={activity.observations} onChange={e => patchActivity({ observations: e.target.value })} /></Field>
                  <button className="studio-link" onClick={() => { update(previous => ({ ...previous, activities: previous.activities.filter(a => a.id !== activity.id) })); setActivityId('') }}>Retirar este trabajo</button>
                </div>}
                <button className="button button--secondary" disabled={report.activities.length >= 1000} onClick={addActivity}>Agregar trabajo manual</button>
              </section>
              <section className="written-section"><Field label="Observaciones generales"><textarea maxLength={3000} rows={3} value={report.notes} onChange={e => update(previous => ({ ...previous, notes: e.target.value }))} /></Field><Field label="Elaborado por (opcional)"><input maxLength={150} value={report.preparedBy} onChange={e => update(previous => ({ ...previous, preparedBy: e.target.value }))} /></Field></section>
            </> : <>
              <section className="written-section"><h2>Fotografías opcionales <span>{includedPhotos} incluidas</span></h2><p>Cada OT reúne sus procesos arriba y sus fotografías en una fila debajo. Puedes cambiar el orden de las fotos dentro de la OT; cada una conserva su proceso y fecha.</p>
                {sourcePhotos.length > 0 && <details open><summary>Fotos publicadas del período ({sourcePhotos.length})</summary><div className="general-photo-picker">{sourcePhotos.map(photo => <label key={photo.id}><input type="checkbox" checked={report.photos.some(p => p.id === photo.id && !p.hidden)} onChange={() => togglePhoto(photo)} /><img src={photo.source} alt={photo.name} loading="lazy" /><span>{photo.date} · OT {orders.find(o => o.id === photo.orderId)?.number}<small>{photo.process || 'Proceso por completar'}</small></span></label>)}</div></details>}
                {!sourcePhotos.length && <p>No hay fotos publicadas con fecha de captura en este período.</p>}
                <Field label={`Agregar fotos del equipo (hasta ${MAX_LOCAL_PHOTOS})`}><input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={e => { void addPhotos(e.target.files); e.target.value = '' }} /></Field>
              </section>
              <div className="general-photo-list">{report.photos.map(photo => {
                const group = report.photos.filter(p => p.orderId === photo.orderId)
                return <section className={`written-section general-photo-row${photo.hidden ? ' is-hidden' : ''}`} key={photo.id}>
                  <div className="general-photo-actions"><label className="written-toggle"><input type="checkbox" checked={!photo.hidden} onChange={() => togglePhoto(photo)} />Incluir fotografía</label><button className="studio-link" onClick={() => movePhoto(photo.id, -1)} disabled={group[0]?.id === photo.id} aria-label={`Subir ${photo.name}`}>Subir</button><button className="studio-link" onClick={() => movePhoto(photo.id, 1)} disabled={group.at(-1)?.id === photo.id} aria-label={`Bajar ${photo.name}`}>Bajar</button><button className="studio-link" onClick={() => update(previous => ({ ...previous, photos: previous.photos.filter(p => p.id !== photo.id) }))} aria-label={`Retirar ${photo.name}`}>Retirar</button></div>
                  <button className="general-photo-image" onClick={e => setExpanded({ photo, focus: e.currentTarget })} aria-label={`Ampliar ${photo.name}`}><img src={generalPhotoSource(photo)} alt={photo.name} /></button>
                  <div className="general-photo-actions"><button className="button button--secondary" onClick={() => setEditing(photo)}>Recortar / girar</button>{photo.editedDataUri && <button className="studio-link" onClick={() => patchPhoto(photo.id, { edit: undefined, editedDataUri: undefined })}>Restaurar original</button>}</div>
                  <div className="written-meta-fields"><Field label={`Fecha de ${photo.name}`}><input type="date" min={report.start} max={report.end} value={photo.date} onChange={e => patchPhoto(photo.id, { date: e.target.value })} /></Field><Field label={`OT de ${photo.name}`}><select value={photo.orderId} onChange={e => patchPhoto(photo.id, { orderId: Number(e.target.value), project: undefined })}>{availableOrders.map(o => <option key={o.id} value={o.id}>{o.number}</option>)}</select></Field></div>
                  <Field label={`Proceso de ${photo.name}`}><input maxLength={100} value={photo.process} onChange={e => patchPhoto(photo.id, { process: e.target.value })} /></Field><Field label={`Título de ${photo.name}`}><input maxLength={150} value={photo.title} onChange={e => patchPhoto(photo.id, { title: e.target.value })} /></Field><Field label={`Descripción de ${photo.name}`}><textarea maxLength={600} rows={2} value={photo.description} onChange={e => patchPhoto(photo.id, { description: e.target.value })} /></Field>
                </section>
              })}</div>
            </>}
          </fieldset>
        </div>
        <details className="general-source-notes"><summary>Procedencia y límites de los registros</summary>{notices.map((notice, i) => <p key={i}>{notice}</p>)}<p>Los eventos, notas y fotos son fuentes distintas y pueden describir un mismo trabajo. Revisa y retira duplicados. Las correcciones del informe no modifican los registros originales.</p></details>
      </div>
      <GeneralProductionPreview report={report} />
    </div>
    {editing && <PhotoEditor photo={{ id: editing.id, name: editing.name, source: editing.dataUri || `${editing.source}?uso=editar`, remote: false }} edit={editing.edit || NO_EDIT} onCancel={() => setEditing(null)} onApply={(edit, dataUri) => { patchPhoto(editing.id, { edit, editedDataUri: dataUri }); setEditing(null) }} />}
    {expanded && <ReportPhotoPreview source={generalPhotoSource(expanded.photo)} name={expanded.photo.name} returnFocus={expanded.focus} onClose={() => setExpanded(null)} />}
  </section>
}
