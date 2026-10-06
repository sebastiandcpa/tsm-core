import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { orderPath } from '../orders/orderRef'
import { businessDayKey } from '../../shared/businessTime'
import { useCan } from '../../shared/session'
import { ErrorState, LoadingState } from '../../shared/ui/PageState'
import { getLaborRoster, LABOR_MANAGE_PERMISSION, type LaborRoster } from './api'
import { editPhoto, identifyPhotos, listPhotos, photoCalendar, retryPhoto, sendPhotos, uploadPhoto, type InboxPhoto, type PhotoDay, photoDrive, syncPhotoDay, createPhotoDay, type PhotoDriveStatus, type PhotoSyncResult } from './photoApi'
import './photoInbox.css'
import { PhotoDayContext } from './PhotoDayContext'
import { Modal } from '../../shared/ui/Modal'
import { Icon } from '../../shared/ui/Icon'
import { SearchablePicker } from './SearchablePicker'
import './labor.css'
import { readOriginalCapture } from './photoApi'
import { captureLabel, repeatedFilenameClock } from './photoCapture'

const clock = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false })
const readable = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', day: 'numeric', month: 'long' })
const states: Record<string, string> = { IDENTIFICAR: 'Sin identificar', LISTA: 'Lista para enviar', PUBLICADA: 'Publicada', PENDIENTE: 'Espera tareo', REVISAR: 'Revisar datos', REINTENTAR: 'Envío pendiente', ALMACENAMIENTO: 'Archivo pendiente', RETIRADA: 'Retirada' }
function localCapture(value: string | null) {
  return value ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(value)).replace(' ', 'T') : ''
}
function usePhotoDesktop() {
  const [desktop, setDesktop] = useState(() => window.matchMedia?.('(min-width: 1100px)').matches ?? false)
  useEffect(() => {
    const query = window.matchMedia?.('(min-width: 1100px)')
    if (!query) return
    const update = () => setDesktop(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return desktop
}
const photoCount = (count: number) => `${count} ${count === 1 ? 'foto' : 'fotos'}`
function thumbnail(photo: InboxPhoto, size: 640 | 1024) {
  const url = photo.miniatura_url
  if (!url || !url.includes('/api/')) return url || undefined
  const result = new URL(url, window.location.origin)
  result.searchParams.set('size', String(size))
  return result.pathname + result.search
}
function errorText(error: unknown) { return error instanceof Error ? error.message : 'No se completó la operación. Reintenta.' }
interface UploadItem { file: File; key: string; done: boolean; error?: string }

export function PhotoInboxPage() {
  const desktop = usePhotoDesktop()
  const inspectorRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const panel = inspectorRef.current
    if (!desktop || !panel) return
    const fit = () => {
      const top = panel.getBoundingClientRect().top
      panel.style.height = `${Math.max(280, window.innerHeight - top - 24)}px`
    }
    const observer = window.ResizeObserver ? new ResizeObserver(fit) : null
    if (panel.parentElement?.parentElement) observer?.observe(panel.parentElement.parentElement)
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener('scroll', fit, true)
    return () => { observer?.disconnect(); window.removeEventListener('resize', fit); window.removeEventListener('scroll', fit, true) }
  }, [desktop])
  const [focused, setFocused] = useState<number | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [drive, setDrive] = useState<PhotoDriveStatus | null>(null)
  const [driveRefresh, setDriveRefresh] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const [syncResult, setSyncResult] = useState<PhotoSyncResult | null>(null)
  const canManage = useCan(LABOR_MANAGE_PERMISSION)
  const canOpenOrder = useCan('ot.view')
  const destination = (photo: InboxPhoto) => <>{canOpenOrder && photo.estado === 'PUBLICADA' && photo.foto_publicada_id && photo.ot ? <Link className="photo-inbox__ot-link" to={`${orderPath(photo.ot)}?section=photos`} aria-label={`Ver fotografías de la OT ${photo.ot}`}>{photo.ot}</Link> : photo.ot} · {photo.es_material ? 'Material' : photo.proceso}</>
  const [date, setDate] = useState(businessDayKey(new Date()) || '')
  const [days, setDays] = useState<PhotoDay[]>([])
  const [roster, setRoster] = useState<LaborRoster | null>(null)
  const [photos, setPhotos] = useState<InboxPhoto[]>([])
  const [selected, setSelected] = useState<number[]>([])
  const [filter, setFilter] = useState('all')
  const [people, setPeople] = useState<number[]>([])
  const [peopleDirty, setPeopleDirty] = useState(false)
  const [material, setMaterial] = useState(false)
  const [materialOrder, setMaterialOrder] = useState('')
  const [search, setSearch] = useState('')
  const [uploads, setUploads] = useState<UploadItem[]>([])
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<Error | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [offset, setOffset] = useState(0)
  const [total, setTotal] = useState(0)
  const [next, setNext] = useState<number | null>(null)
  const [review, setReview] = useState<InboxPhoto[] | null>(null)
  const [editing, setEditing] = useState<InboxPhoto | null>(null)
  const [capture, setCapture] = useState('')
  const [captureMessage, setCaptureMessage] = useState('')
  const [section, setSection] = useState<'photos' | 'labor'>('photos')
  const [archiveOpen, setArchiveOpen] = useState(false)
  useEffect(() => { setCaptureMessage('') }, [editing?.id])
  const [uploadOpen, setUploadOpen] = useState(false)
  const [otherDaysOpen, setOtherDaysOpen] = useState(false)
  const [identifyOpen, setIdentifyOpen] = useState(false)
  const [line, setLine] = useState('TELECOM')
  const identifyDraft = useRef<number[]>([])
  const materialDraft = useRef({ material: false, order: '', dirty: false })
  const returnFocus = useRef<HTMLElement | null>(null)
  const operation = useRef<{ signature: string; key: string } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const month = date.slice(0, 7)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setLoadError(null); setReview(null)
    Promise.all([getLaborRoster(controller.signal), listPhotos(date, controller.signal, offset), photoCalendar(month, controller.signal)])
      .then(([r, result, calendar]) => { if (controller.signal.aborted) return; setRoster(r); setPhotos(result.fotos); setDays(calendar); setTotal(result.total); setNext(result.next_offset) })
      .catch(e => { if (!controller.signal.aborted) setLoadError(e) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [date, month, offset, reload])
  useEffect(() => {
    const controller = new AbortController()
    setSyncResult(null); setSyncing(false); setDrive(null)
    photoDrive(month, controller.signal).then(async status => {
      if (controller.signal.aborted) return
      setDrive(status)
      if (!status.enabled || !canManage) return
      setSyncing(true)
      try {
        const result = await syncPhotoDay(date)
        if (!controller.signal.aborted) { setSyncResult(result); if (result.imported > 0) setReload(n => n + 1) }
      } catch (e) { if (!controller.signal.aborted) setError(errorText(e)) }
      finally { if (!controller.signal.aborted) setSyncing(false) }
    }).catch(e => { if (!controller.signal.aborted) { setDrive(null); setError(errorText(e)); setSyncing(false) } })
    return () => controller.abort()
  }, [date, month, driveRefresh, canManage])
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible' && !busy && !review && !editing && !identifyOpen && !uploadOpen && !selected.length && !syncing) { setReload(n => n + 1); setDriveRefresh(n => n + 1) } }
    window.addEventListener('focus', refresh)
    const timer = window.setInterval(refresh, 30000)
    return () => { window.removeEventListener('focus', refresh); window.clearInterval(timer) }
  }, [busy, review, editing, identifyOpen, uploadOpen, selected.length, syncing])
  function chooseDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(new Date(value + 'T12:00:00Z').getTime())) return
    setFocused(null); setPreviewOpen(false); setIdentifyOpen(false); setSyncResult(null); setError(null); setNotice(null); setDate(value); setOffset(0); setSelected([]); setPeople([]); setPeopleDirty(false); setMaterial(false); setMaterialOrder(''); setSearch(''); setReview(null); setEditing(null); operation.current = null
    setPhotos([]); setLoading(true)
  }
  function keyFor(signature: string) {
    if (operation.current?.signature !== signature) operation.current = { signature, key: crypto.randomUUID() }
    return operation.current.key
  }
  async function uploadAll() {
    if (busy) return
    setBusy(true); setError(null); setNotice(null)
    const queue = uploads.map(item => ({ ...item }))
    for (let index = 0; index < queue.length; index++) {
      const item = queue[index]
      if (item.done) continue
      setProgress(`Subiendo ${index + 1} de ${queue.length}`)
      try {
        const result = await uploadPhoto(item.file, [], '', item.key, date)
        item.done = result.almacenada
        item.error = result.almacenada ? undefined : result.motivo || 'Archivo pendiente; reintenta.'
      } catch (e) { item.error = errorText(e) }
      setUploads([...queue])
    }
    const complete = queue.filter(item => item.done).length
    setNotice(`${complete} de ${queue.length} fotos almacenadas. Selecciónalas en la galería para identificar personas.`)
    if (complete === queue.length) { setUploads([]); setUploadOpen(false); if (fileInput.current) fileInput.current.value = '' }
    setProgress(''); setBusy(false); setReload(n => n + 1)
  }
  const selectedPhotos = photos.filter(p => selected.includes(p.id))
  async function identify() {
    if (busy || !selectedPhotos.length || (material ? selectedPhotos.length !== 1 || !materialOrder : !people.length)) return
    setBusy(true); setError(null)
    try {
      const key = keyFor(JSON.stringify(['identify', selectedPhotos.map(p => [p.id, p.version]), [...people].sort(), material, materialOrder]))
      if (material || selectedPhotos.length === 1 && selectedPhotos[0].es_material) {
        await editPhoto(selectedPhotos[0], material ? [] : people, undefined, key, { es_material: material, ...(material ? { ot_material_id: Number(materialOrder) } : {}) })
      } else await identifyPhotos(selectedPhotos, people, key)
      setNotice(material ? 'OT del material guardada. La foto está lista para enviar una copia.' : `Identificación guardada en ${photoCount(selectedPhotos.length)}. Destinos actualizados según tareo.`)
      setIdentifyOpen(false); setPeopleDirty(false); operation.current = null; setReload(n => n + 1)
    } catch (e) { setError(errorText(e)) }
    finally { setBusy(false) }
  }
  async function send(delivery: InboxPhoto[] = review || ready) {
    if (busy || syncing || peopleDirty || !delivery.length) return
    setBusy(true); setError(null)
    try {
      const key = keyFor(JSON.stringify(['send', delivery.map(p => [p.id, p.version, p.tramos])]))
      const results = await sendPhotos(delivery, key)
      const published = results.filter(p => p.estado === 'PUBLICADA').length
      setNotice(`${published} de ${results.length} fotos publicadas en sus OT.${published < results.length ? ' Las restantes conservan el envío autorizado para reintentar.' : ''}`)
      setSelected([]); setReview(null); operation.current = null; setReload(n => n + 1)
    } catch (e) { setError(errorText(e)) }
    finally { setBusy(false) }
  }
  async function saveCorrection() {
    if (!editing || busy || (material ? !materialOrder : (!people.length && editing.personal.length > 0) || !capture)) return
    setBusy(true); setError(null)
    try {
      await editPhoto(editing, material ? [] : people, capture || undefined, keyFor(JSON.stringify(['edit', editing.id, editing.version, people, capture, material, materialOrder])), { es_material: material, ...(material ? { ot_material_id: Number(materialOrder) } : {}) })
      setNotice(material ? 'Destino del material guardado. Revisa la OT antes de realizar el envío.' : 'Identificación corregida. Se revisó el cruce con el tareo.')
      setEditing(null); setPeople(identifyDraft.current); setPeopleDirty(false); setMaterial(false); setMaterialOrder(''); setSelected([]); setCapture(''); operation.current = null; setReload(n => n + 1)
    } catch (e) { setError(errorText(e)) }
    finally { setBusy(false) }
  }
  async function recoverCapture() {
    if (!editing || busy || syncing) return
    setBusy(true); setError(null); setCaptureMessage('')
    try {
      const result = await readOriginalCapture(editing.id)
      if (result.version !== editing.version) throw new Error('La foto cambió. Cierra la corrección y actualiza la galería.')
      if (result.captura) {
        setCapture(localCapture(result.captura))
        setCaptureMessage('Hora original recuperada. Revisa el dato y guarda la corrección para aplicarlo.')
      } else {
        setCaptureMessage('El original no conserva la hora de la cámara. Comprueba el sello visible en la foto y escribe la fecha y hora reales.')
      }
    } catch (reason) { setError(errorText(reason)) }
    finally { setBusy(false) }
  }
  async function retry(photo: InboxPhoto) {
    setBusy(true); setError(null)
    try { await retryPhoto(photo.id); setReload(n => n + 1) }
    catch (e) { setError(errorText(e)) }
    finally { setBusy(false) }
  }
  async function createFolder() {
    if (busy || syncing) return
    setBusy(true); setError(null)
    try {
      const folder = await createPhotoDay(date)
      setNotice(`Carpeta ${folder.name} disponible en la bandeja.`)
      setDriveRefresh(n => n + 1)
    } catch (e) { setError(errorText(e)) }
    finally { setBusy(false) }
  }
  const filters = [
    { id: 'all', label: 'Todas', states: [] },
    { id: 'IDENTIFICAR', label: 'Por identificar', states: ['IDENTIFICAR'] },
    { id: 'LISTA', label: 'Listas', states: ['LISTA'] },
    { id: 'pending', label: 'Por revisar', states: ['PENDIENTE', 'REVISAR', 'REINTENTAR', 'ALMACENAMIENTO'] },
    { id: 'PUBLICADA', label: 'Publicadas', states: ['PUBLICADA'] },
    { id: 'RETIRADA', label: 'Retiradas', states: ['RETIRADA'] },
  ]
  const activeFilter = filters.find(f => f.id === filter)!
  const visible = photos.filter(p => filter === 'all' || activeFilter.states.includes(p.estado))
  const selectable = visible.filter(p => p.almacenada && p.estado !== 'RETIRADA' && !p.foto_publicada_id)
  const ready = selectedPhotos.filter(p => p.estado === 'LISTA' && !p.revisar_pendiente)
  const directory = [...(roster?.personal || [])]
  for (const person of editing?.personal || []) if (!directory.some(p => p.id === person.id)) directory.push({ ...person, codigo_trabajador: null, linea: null, puesto_principal: null, puestos_secundarios: [] })
  const workers = directory.filter(p => (line === 'all' || (p.linea === 'GRATING' ? 'GRATING' : 'TELECOM') === line) && `${p.nombre} ${p.codigo_trabajador || ''}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
  function rememberFocus() { returnFocus.current = document.activeElement as HTMLElement }
  function openPhoto(photo: InboxPhoto) {
    if (busy || syncing || loading) return
    rememberFocus(); setFocused(photo.id); setEditing(null); setSearch('')
    const editable = canManage && photo.almacenada && !photo.foto_publicada_id && photo.estado !== 'RETIRADA'
    setPeopleDirty(false); setSelected(editable ? [photo.id] : []); setPeople(editable ? photo.personal.map(p => p.id) : [])
    setMaterial(!!photo.es_material); setMaterialOrder(String(photo.ot_material_id || ''))
    if (!desktop) setPreviewOpen(true)
  }
  function closePeople() {
    if (busy) return
    if (editing) { setEditing(null); setPeople(identifyDraft.current); setMaterial(materialDraft.current.material); setMaterialOrder(materialDraft.current.order); setPeopleDirty(materialDraft.current.dirty); operation.current = null }
    setIdentifyOpen(false)
  }
  const blocked = busy || syncing
  const activePhoto = editing || photos.find(p => p.id === focused) || selectedPhotos[0] || null
  const assignmentPhoto = editing || (selectedPhotos.length === 1 ? selectedPhotos[0] : null)
  const assignmentValid = material ? !!materialOrder && !!assignmentPhoto : (people.length > 0 || (!!editing && editing.personal.length === 0 && !!capture)) && people.length <= 12 && !(selectedPhotos.length > 1 && selectedPhotos.some(p => p.es_material))
  const modalError = error && <p className="photo-inbox__error" role="alert">{error}</p>
  const picker = <fieldset disabled={blocked} className="photo-inbox__picker"><legend className="sr-only">Personas en las fotografías</legend>
    <div className="photo-inbox__line-filters" role="group" aria-label="Línea de producción">{[['TELECOM', 'Producción Telecom'], ['GRATING', 'Producción Grating'], ['all', 'Todos']].map(([value, label]) => <button type="button" key={value} aria-pressed={line === value} onClick={() => setLine(value)}>{label}</button>)}</div>
    <label htmlFor="photo-people-search">Buscar trabajador</label><input id="photo-people-search" type="search" placeholder="Nombre o código" value={search} onChange={e => setSearch(e.target.value)} />
    <p className="photo-inbox__picker-count">{people.length} {people.length === 1 ? 'persona seleccionada' : 'personas seleccionadas'} · Máximo 12</p>
    {people.length > 0 && <div className="photo-inbox__chosen" aria-label="Personas seleccionadas">{directory.filter(p => people.includes(p.id)).map(p => <button type="button" key={p.id} aria-label={`Quitar a ${p.nombre}`} onClick={() => { setPeopleDirty(true); setPeople(prev => prev.filter(id => id !== p.id)) }}>{p.nombre}<Icon name="close" size={16} /></button>)}</div>}
    <div className="photo-inbox__people" role="group" aria-label="Personas en las fotos">{workers.map(p => <label key={p.id}><input type="checkbox" aria-label={`${p.nombre} · ${p.codigo_trabajador || 'Sin código'}`} checked={people.includes(p.id)} disabled={!people.includes(p.id) && people.length >= 12} onChange={e => { setPeopleDirty(true); setPeople(prev => e.target.checked ? [...prev, p.id] : prev.filter(id => id !== p.id)) }} /><span>{p.nombre}<small>{p.codigo_trabajador || 'Sin código'}</small></span></label>)}{!workers.length && <p>No hay trabajadores con ese nombre en esta línea. Prueba en Todos.</p>}</div>
    <small>La asignación reemplaza la identificación anterior. La búsqueda y los filtros conservan tu selección.</small>
  </fieldset>
  const assignment = <div className="photo-inbox__assignment">
    {!assignmentPhoto && selectedPhotos.some(p => p.es_material) && <p>Las fotos de material se asignan individualmente. Puedes enviar juntas las que ya tienen OT.</p>}
    {assignmentPhoto && <label className="photo-inbox__material"><input type="checkbox" checked={material} disabled={blocked || (!assignmentPhoto.supports_material && !material)} onChange={e => { setMaterial(e.target.checked); setPeopleDirty(true) }} /><span>Fotografía de material<small>Elige la OT directamente; no requiere personas ni tareo.</small></span></label>}
    {assignmentPhoto && assignmentPhoto.supports_material === false && <small>Disponible al actualizar la base de datos y usar fotos de la carpeta diaria.</small>}
    {material && assignmentPhoto ? <SearchablePicker id="photo-material-order" label="Orden de trabajo" placeholder="Elegir OT del material" searchLabel="Buscar OT o cliente" emptyLabel="No hay OT que coincidan." value={materialOrder} options={(roster?.ots || []).map(ot => ({ value: String(ot.id), label: ot.ot, hint: ot.cliente, search: ot.descripcion || '', group: 'Órdenes de trabajo' }))} onChange={value => { setMaterialOrder(value); setPeopleDirty(true) }} disabled={blocked} compact persistent={!desktop} closeOnSelect /> : picker}
  </div>
  const captureControl = editing && <div className="photo-inbox__capture-control">
    <label className="photo-inbox__capture">Fecha y hora de la foto<input aria-label="Fecha y hora de la foto" type="datetime-local" step="1" value={capture} disabled={blocked} onChange={e => setCapture(e.target.value)} /><small>Hora de Perú. {captureLabel(editing)}. Comprueba el sello de la foto si el archivo fue renombrado.</small></label>
    <button type="button" className="button button--secondary" disabled={blocked || !editing.almacenada} onClick={recoverCapture}><Icon name="clock" size={16} />Leer hora del original</button>
    {captureMessage && <p className="photo-inbox__capture-message" role="status">{captureMessage}</p>}
  </div>
  const navigation = <nav className="photo-inbox__nav" aria-label="Secciones de fotografías"><div role="group" aria-label="Estado de las fotos">{filters.map(f => <button type="button" key={f.id} aria-pressed={section === 'photos' && filter === f.id} disabled={blocked || !!editing} onClick={() => { setSection('photos'); setFilter(f.id); setArchiveOpen(false) }}><Icon name={f.id === 'all' ? 'image' : f.id === 'pending' ? 'warning' : 'check'} size={18} /><span><strong>{f.id === 'all' ? 'Archivo diario' : f.label}</strong><small>{f.id === 'all' ? 'Todas las fotografías' : f.id === 'IDENTIFICAR' ? 'Personas por completar' : f.id === 'LISTA' ? 'Destino validado' : f.id === 'pending' ? 'Hora, tareo o envío' : f.id === 'PUBLICADA' ? 'Copias enviadas a las OT' : 'Fuera de publicación'}</small></span><span className="photo-inbox__nav-count">{photos.filter(p => f.id === 'all' || f.states.includes(p.estado)).length}</span></button>)}</div><button type="button" aria-pressed={section === 'labor'} disabled={blocked || !!editing} onClick={() => { setSection('labor'); setArchiveOpen(false) }}><Icon name="clock" size={18} /><span><strong>Tareo del día</strong><small>OT, procesos y personas</small></span><Icon name="chevron" size={14} /></button></nav>
  return <div className={`photo-inbox photo-inbox--workbench ${desktop ? 'is-desktop' : ''} ${selected.length ? 'has-selection' : ''}`}>
    <header className="photo-inbox__header"><div><h1 className="page-title">Fotografías de planta</h1><p>Archivo diario · Identificación · Envíos por tareo</p></div><div className="photo-inbox__header-actions">{drive?.root_url && <a className="button button--secondary" href={drive.root_url} target="_blank" rel="noreferrer">Bandeja de fotografías<Icon name="external" size={18} /></a>}{canManage && <button className="button button--secondary" disabled={blocked || !roster || !!loadError} onClick={() => { rememberFocus(); setError(null); setUploadOpen(true) }}><Icon name="add" size={18} />{uploads.length ? 'Continuar carga' : 'Subir fotos'}</button>}<button className="button button--primary" disabled={blocked || loading || !drive?.enabled} onClick={() => { setError(null); setDriveRefresh(n => n + 1) }}>{syncing ? 'Sincronizando…' : 'Sincronizar Drive'}<Icon name="refresh" size={18} /></button></div></header>
    {notice && <p className="photo-inbox__notice" role="status">{notice}</p>}
    {error && !uploadOpen && (!identifyOpen || desktop) && (!editing || desktop) && !review && <p className="photo-inbox__error" role="alert">{error}</p>}
    {loadError && <ErrorState message={loadError.message} retry={() => setReload(n => n + 1)} />}
    {drive && !drive.enabled && <p className="photo-inbox__connection" role="status">{drive.reason}</p>}
    {syncResult && (syncResult.has_more || syncResult.errors.length > 0) && <details className="photo-inbox__sync-result"><summary>{syncResult.has_more ? 'Quedan fotos por importar: sincroniza nuevamente' : `${syncResult.errors.length} avisos de sincronización`}</summary><ul>{syncResult.errors.map((row, i) => <li key={i}><strong>{row.name}</strong>: {row.reason}</li>)}</ul></details>}
    <div className="photo-inbox__workbench">
      <aside className={`photo-inbox__folders ${archiveOpen ? 'is-open' : ''}`} aria-label="Carpetas diarias">{!desktop && <button type="button" className="photo-inbox__nav-toggle" aria-label="Archivo y filtros" aria-expanded={archiveOpen} aria-controls="photo-navigation-body" onClick={() => setArchiveOpen(open => !open)}><Icon name="image" size={18} /><span><strong>{section === 'labor' ? 'Tareo del día' : filter === 'all' ? 'Archivo diario' : activeFilter.label}</strong><small>{readable.format(new Date(date + 'T12:00:00Z'))} · {photoCount(total)}</small></span><Icon name="chevronDown" size={16} /></button>}<div id="photo-navigation-body" className="photo-inbox__navigation-body"><div className="photo-inbox__sidebar-heading"><h2>Fotografías</h2><small>Archivo, identificación y envíos</small></div>{navigation}<div className="photo-inbox__folder-fields"><label className="photo-inbox__date">Mes<input type="month" value={month} disabled={blocked || uploads.length > 0} onChange={e => chooseDate(e.target.value + '-01')} /></label>
        <label className="photo-inbox__date">Día de la carpeta<input type="date" value={date} disabled={blocked || uploads.length > 0} onChange={e => chooseDate(e.target.value)} /></label>
        <div className="photo-inbox__folder-actions">{drive?.enabled && canManage && <button className="button button--secondary" disabled={blocked} onClick={createFolder}>Crear carpeta del día</button>}{drive?.folders.find(f => f.fecha === date) && <a className="photo-inbox__folder-link" href={drive.folders.find(f => f.fecha === date)!.url} target="_blank" rel="noreferrer">Abrir carpeta del día<Icon name="external" size={16} /></a>}</div>
        <button className="button button--secondary photo-inbox__days-toggle" aria-expanded={otherDaysOpen} aria-controls="photo-other-days" onClick={() => setOtherDaysOpen(prev => !prev)}>Días con fotografías<Icon name="chevronDown" size={16} /></button>
        {(desktop || otherDaysOpen) && <nav id="photo-other-days" className="photo-inbox__day-links" aria-label="Días del mes">{Array.from(new Set([...days.map(d => d.fecha), ...(drive?.folders || []).map(f => f.fecha)])).sort().reverse().map(value => { const day = days.find(d => d.fecha === value); return <button className="photo-inbox__day" key={value} aria-pressed={date === value} disabled={blocked || uploads.length > 0} onClick={() => chooseDate(value)}><strong>{readable.format(new Date(value + 'T12:00:00Z'))}</strong><span>{day ? `${photoCount(day.total)} · ${day.publicadas} enviadas` : 'Pendiente de sincronizar'}</span></button> })}</nav>}
      </div></div></aside>
    {loading && !roster ? <LoadingState /> : <section hidden={section !== 'photos'} className="photo-inbox__list" aria-label="Galería del día" aria-busy={loading}>
      <header><h2>{readable.format(new Date(date + 'T12:00:00Z'))} · {photoCount(total)}</h2>{canManage && <button className="button button--secondary" disabled={blocked || loading || !selectable.length} onClick={() => { setSelected(selectable.every(p => selected.includes(p.id)) ? [] : selectable.map(p => p.id)); setPeople([]); setPeopleDirty(false); setMaterial(false); setMaterialOrder('') }}>{selectable.length > 0 && selectable.every(p => selected.includes(p.id)) ? 'Quitar selección' : 'Seleccionar esta página'}</button>}</header>
      <p className="photo-inbox__rule">{canManage ? 'Identifica una foto o selecciona un lote del mismo equipo.' : 'Fotos del día y su destino según el tareo.'}{(offset > 0 || next !== null) && ' Los filtros y la selección se aplican a esta página.'}</p>
      {repeatedFilenameClock(photos) && <p className="photo-inbox__clock-warning" role="status"><Icon name="warning" size={18} />Varias fotos tienen la misma hora en el nombre del archivo. Revisa la hora de la cámara o el sello visible antes de enviarlas.</p>}
      {!visible.length && !loading && !syncing && !loadError && <p className="photo-inbox__empty">{photos.length ? 'No hay fotos con este estado en esta página.' : 'No hay fotos registradas para esta fecha. Abre la carpeta del día en la bandeja, carga las fotos y sincroniza Drive.'}</p>}
      <div className="photo-inbox__gallery">{visible.map(photo => <article className={`photo-inbox__tile ${selected.includes(photo.id) ? 'is-selected' : ''}`} key={photo.id}>
        <div className="photo-inbox__image"><button className="photo-inbox__open-photo" aria-label={`Ver fotografía ${photo.nombre}`} disabled={blocked || loading} onClick={() => openPhoto(photo)} >{photo.miniatura_url ? <img src={thumbnail(photo, 640)} alt={`Vista previa de ${photo.nombre}`} loading="lazy" /> : <span>Sin imagen</span>}</button>{canManage && photo.almacenada && photo.estado !== 'RETIRADA' && !photo.foto_publicada_id && <label className="photo-inbox__select"><input type="checkbox" aria-label={`Seleccionar ${photo.nombre}`} checked={selected.includes(photo.id)} disabled={blocked || loading} onChange={e => { const ids = e.target.checked ? [...selected, photo.id] : selected.filter(id => id !== photo.id); const single = ids.length === 1 ? photos.find(p => p.id === ids[0]) : null; setSelected(ids); setFocused(single?.id || photo.id); setPeople([]); setPeopleDirty(false); setMaterial(!!single?.es_material); setMaterialOrder(String(single?.ot_material_id || '')) }} /></label>}</div>
        <div className="photo-inbox__tile-head"><h3>{photo.nombre}</h3><span className={`photo-inbox__state is-${photo.estado.toLowerCase()}`}>{states[photo.estado] || photo.estado}</span></div>
        <p>{photo.captura ? `${clock.format(new Date(photo.captura))} · ${captureLabel(photo)}` : 'Hora sin confirmar'}</p><p>{photo.es_material ? 'Material · OT asignada directamente' : photo.personal.map(p => p.nombre).join(', ') || 'Personas sin identificar'}</p>
        {photo.ot && <p className="photo-inbox__destination">{destination(photo)}</p>}{photo.motivo && <p className="photo-inbox__reason">{photo.motivo}</p>}
        {photo.ot && !photo.es_material && <details className="photo-inbox__scope-details"><summary>Ver estructura y lote</summary>{photo.estructuras?.map(row => <p key={row.id}>{row.codigo} · {row.site || 'Site pendiente'} · Sub-OT: {row.sub_ot || 'Sin Sub-OT'} · Tipo: {row.tipo || 'Pendiente'}</p>)}<p>{photo.packing_list_nombre ? `Lote: ${photo.packing_list_nombre}` : photo.estructuras?.length ? 'Alcance identificado; PL pendiente' : 'Estructura y lote sin identificar en el tareo'}</p></details>}
        {canManage && photo.almacenada && photo.estado !== 'RETIRADA' && <div className="photo-inbox__actions"><button className="button button--secondary" disabled={blocked || loading} onClick={() => { rememberFocus(); identifyDraft.current = people; materialDraft.current = { material, order: materialOrder, dirty: peopleDirty }; setEditing(photo); setMaterial(!!photo.es_material); setMaterialOrder(String(photo.ot_material_id || '')); setPeople(photo.personal.map(p => p.id)); setLine('all'); setSearch(''); setCapture(localCapture(photo.captura)); setError(null); operation.current = null }}>Corregir datos</button>{photo.estado !== 'PUBLICADA' && <button className="button button--secondary" disabled={blocked || loading} onClick={() => retry(photo)}>Revisar cruce</button>}</div>}
      </article>)}</div>
      {(offset > 0 || next !== null) && <div className="photo-inbox__pagination"><button className="button button--secondary" disabled={blocked || loading || offset === 0} onClick={() => { setOffset(Math.max(0, offset - 200)); setSelected([]) }}>Anterior</button><span>{offset + 1}–{offset + photos.length} de {total}</span><button className="button button--secondary" disabled={blocked || loading || next === null} onClick={() => { setOffset(next!); setSelected([]) }}>Siguiente</button></div>}
    </section>}
    {desktop && <aside hidden={section !== 'photos'} ref={inspectorRef} className="photo-inbox__inspector" aria-label="Identificación y envío"><header><h2>{editing ? 'Corregir fotografía' : activePhoto ? 'Identificación y destino' : 'Fotografía'}</h2>{editing && <button className="button button--secondary" disabled={blocked} onClick={closePeople}>Cancelar</button>}</header><div className="photo-inbox__inspector-body">
      {activePhoto ? <><div className="photo-inbox__inspector-preview">{activePhoto.miniatura_url && <img src={thumbnail(activePhoto, 1024)} alt={`Foto seleccionada: ${activePhoto.nombre}`} />}<strong>{activePhoto.nombre}</strong>{activePhoto.original_url && <a href={activePhoto.original_url} target="_blank" rel="noreferrer">Abrir original<Icon name="external" size={16} /></a>}</div><dl className="photo-inbox__facts"><div><dt>{captureLabel(activePhoto)}</dt><dd>{activePhoto.captura ? `${localCapture(activePhoto.captura).slice(0, 10).split('-').reverse().join('/')} · ${clock.format(new Date(activePhoto.captura))}` : 'Sin hora verificada'}</dd></div><div><dt>{activePhoto.es_material ? 'Tipo de fotografía' : 'Personas'}</dt><dd>{activePhoto.es_material ? 'Material' : activePhoto.personal.map(p => p.nombre).join(', ') || 'Sin identificar'}</dd></div><div><dt>{activePhoto.es_material ? 'OT del material' : 'Destino del tareo'}</dt><dd>{activePhoto.ot ? destination(activePhoto) : 'Pendiente de cruce'}</dd></div>{activePhoto.tramos_detalle?.map((row, i) => <div key={i}><dt>Tramo registrado</dt><dd>{clock.format(new Date(row.inicio))}–{clock.format(new Date(row.fin))} · {Number(row.horas)} h</dd></div>)}</dl></> : <p className="photo-inbox__empty">Selecciona una fotografía para identificarla y consultar su destino.</p>}
      {canManage && (editing || selectedPhotos.length > 0) && <div className="photo-inbox__inspector-form"><h3>{editing ? 'Corregir datos' : `${photoCount(selectedPhotos.length)} ${selectedPhotos.length === 1 ? 'seleccionada' : 'seleccionadas'}`}</h3>{captureControl}{assignment}<button className="button button--secondary" disabled={blocked || loading || !assignmentValid || (editing ? !material && !capture : !selectedPhotos.length)} onClick={editing ? saveCorrection : identify}>{busy ? 'Guardando…' : editing ? 'Guardar corrección' : material ? 'Guardar OT del material' : 'Asignar personas'}</button></div>}
      </div>{canManage && selectedPhotos.length > 0 && !editing && <div className="photo-inbox__dispatch"><h3>Envío a las OT</h3>{peopleDirty && <p role="status">Guarda los cambios de identificación o destino antes de enviar.</p>}{ready.length ? <ul>{ready.map(p => <li key={p.id}><strong>{p.ot} · {p.es_material ? 'Material' : p.proceso}</strong><span>{p.nombre} · {p.captura ? clock.format(new Date(p.captura)) : 'Sin hora'}</span></li>)}</ul> : <p>Ninguna foto seleccionada tiene un destino validado.</p>}{selectedPhotos.length > ready.length && <small>{selectedPhotos.length - ready.length} pendientes de identificación o cruce.</small>}<button className="button button--primary" disabled={blocked || loading || peopleDirty || !ready.length} onClick={() => send(ready)}>{busy ? 'Enviando…' : `Realizar envíos · ${ready.length}`}</button><small>{ready.some(p => p.tipo_envio === 'movimiento') ? 'La selección incluye registros anteriores que mueven el archivo.' : 'Se envía una copia a cada OT. Los originales permanecen en el día.'}</small></div>}
    </aside>}
    {section === 'labor' && roster && <section className="photo-inbox__context" aria-label="Tareo del día"><header><h2>Tareo del día y cruce automático</h2><button className="button button--secondary" onClick={() => setSection('photos')}>Volver a las fotos</button></header><p>La hora de captura y las personas identificadas proponen la OT y el proceso. Revisa el destino antes de enviar.</p><PhotoDayContext date={date} roster={roster} reload={reload} /></section>}
    </div>
    {canManage && !desktop && selectedPhotos.length > 0 && <aside className="photo-inbox__selection" aria-label="Acciones de las fotos seleccionadas"><div><strong>{photoCount(selectedPhotos.length)} {selectedPhotos.length === 1 ? 'seleccionada' : 'seleccionadas'}</strong><button disabled={blocked} onClick={() => setSelected([])}>Quitar selección</button></div><div><button className="button button--secondary" disabled={blocked || loading} onClick={() => { rememberFocus(); setIdentifyOpen(true); setError(null) }}>{selectedPhotos.length === 1 && selectedPhotos[0].es_material ? 'Cambiar OT del material' : 'Identificar personas'}</button><button className="button button--primary" disabled={blocked || loading || peopleDirty || !ready.length} onClick={() => { rememberFocus(); setReview(ready); setError(null); operation.current = null }}>Revisar envío · {ready.length} {ready.length === 1 ? 'lista' : 'listas'}</button></div></aside>}
    {!desktop && previewOpen && activePhoto && <Modal labelledBy="preview-title" dialogClassName="photo-inbox__dialog" busy={blocked} returnFocus={returnFocus.current} onClose={() => setPreviewOpen(false)}><header className="workspace-modal__header"><div><h2 id="preview-title">Fotografía del día</h2><p>{activePhoto.nombre}</p></div><button className="button button--secondary" aria-label="Cerrar fotografía" onClick={() => setPreviewOpen(false)}><Icon name="close" size={20} /></button></header><div className="workspace-modal__body">{activePhoto.miniatura_url && <img className="photo-inbox__preview-photo" src={thumbnail(activePhoto, 1024)} alt={activePhoto.nombre} />}<p>{activePhoto.captura ? `Captura: ${clock.format(new Date(activePhoto.captura))}` : 'Hora sin confirmar'}</p><p>{activePhoto.personal.map(p => p.nombre).join(', ') || 'Personas sin identificar'}</p><p>{activePhoto.ot ? destination(activePhoto) : 'Destino pendiente'}</p>{activePhoto.original_url && <a href={activePhoto.original_url} target="_blank" rel="noreferrer">Abrir original</a>}</div><footer className="workspace-modal__footer"><button className="button button--secondary" onClick={() => setPreviewOpen(false)}>Volver a las fotos</button>{canManage && selectedPhotos.length > 0 && <button className="button button--primary" disabled={blocked} onClick={() => { setPreviewOpen(false); setIdentifyOpen(true) }}>{selectedPhotos.length === 1 && selectedPhotos[0].es_material ? 'Cambiar OT del material' : 'Identificar personas'}</button>}</footer></Modal>}
    {uploadOpen && <Modal labelledBy="upload-title" dialogClassName="photo-inbox__dialog" busy={blocked} returnFocus={returnFocus.current} onClose={() => setUploadOpen(false)}><header className="workspace-modal__header"><div><h2 id="upload-title">Subir fotos del día</h2><p>Carpeta del {date.split('-').reverse().join('/')}</p></div><button className="button button--secondary" aria-label="Cerrar carga" disabled={blocked} onClick={() => setUploadOpen(false)}><Icon name="close" size={20} /></button></header><div className="workspace-modal__body">{modalError}<p>Sube juntas las fotos de todas las OT, aunque aún no tengan tareo. Después podrás identificar a las personas.</p><small>JPG, PNG o WEBP · Hasta 12 MB y 13 megapíxeles por foto · 50 archivos por carga.</small><label htmlFor="photo-files">Fotografías del día</label><input ref={fileInput} id="photo-files" type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={blocked || uploads.length > 0} onChange={e => { const files = Array.from(e.target.files || []); if (files.length > 50) { setError('Selecciona hasta 50 fotos por carga.'); e.target.value = ''; return }; setUploads(files.map(file => ({ file, key: crypto.randomUUID(), done: false }))); setError(null) }} />{uploads.length > 0 && <ul className="photo-inbox__queue">{uploads.map(p => <li key={p.key}><strong>{p.file.name}</strong><span>{p.done ? 'Almacenada' : p.error || 'Pendiente de subir'}</span></li>)}</ul>}<p role="status">{progress}</p></div><footer className="workspace-modal__footer"><button className="button button--secondary" disabled={blocked} onClick={() => { setUploads([]); setError(null); if (fileInput.current) fileInput.current.value = ''; setUploadOpen(false) }}>Cancelar carga</button><button className="button button--primary" disabled={blocked || !uploads.length} onClick={uploadAll}>{busy ? progress || 'Subiendo…' : uploads.some(p => p.done || p.error) ? 'Reintentar pendientes' : `Subir ${photoCount(uploads.length)}`}</button></footer></Modal>}
    {!desktop && (identifyOpen || editing) && <Modal labelledBy="identify-title" dialogClassName="photo-inbox__dialog" busy={blocked} returnFocus={returnFocus.current} onClose={closePeople}><header className="workspace-modal__header"><div><h2 id="identify-title">{editing ? 'Corregir fotografía' : material ? 'Asignar OT del material' : 'Identificar personas'}</h2><p>{editing ? editing.nombre : `${photoCount(selectedPhotos.length)} ${selectedPhotos.length === 1 ? 'seleccionada' : 'seleccionadas'}`}</p></div><button className="button button--secondary" aria-label="Cerrar identificación" disabled={blocked} onClick={closePeople}><Icon name="close" size={20} /></button></header><div className="workspace-modal__body">{modalError}<p>{material ? 'Elige la OT a la que pertenece el material.' : editing ? 'Confirma las personas y la hora real de captura.' : 'Elige a las personas que aparecen en todas las fotos seleccionadas.'}</p>{captureControl}{assignment}</div><footer className="workspace-modal__footer"><small>{material ? 'Guardar deja la foto lista; Realizar envíos publica la copia.' : editing ? 'El destino se volverá a cruzar con el tareo.' : 'Tu selección se conserva al cerrar. Asignar no publica las fotos.'}</small><button className="button button--secondary" disabled={blocked} onClick={closePeople}>{editing ? 'Cancelar corrección' : 'Volver a las fotos'}</button><button className="button button--primary" disabled={blocked || !assignmentValid || loading || (editing ? !material && !capture : !selectedPhotos.length)} onClick={editing ? saveCorrection : identify}>{busy ? 'Guardando…' : editing ? 'Guardar corrección' : material ? 'Guardar OT del material' : 'Asignar a las fotos'}</button></footer></Modal>}
    {review && <Modal labelledBy="review-title" dialogClassName="photo-inbox__dialog photo-inbox__review" busy={blocked} returnFocus={returnFocus.current} onClose={() => setReview(null)}><header className="workspace-modal__header"><div><h2 id="review-title">Revisar envío a las OT</h2><p>{photoCount(review.length)} {review.length === 1 ? 'lista' : 'listas'} para enviar</p></div><button className="button button--secondary" aria-label="Cerrar revisión" disabled={blocked} onClick={() => setReview(null)}><Icon name="close" size={20} /></button></header><div className="workspace-modal__body">{modalError}<p>{selectedPhotos.length - review.length} seleccionadas quedarán pendientes. {review.some(p => p.tipo_envio === 'movimiento') ? 'Esta selección incluye registros anteriores con envío por movimiento.' : 'Se creará una copia en Fotografías de cada OT. El original permanece en la carpeta del día.'}</p><table><thead><tr><th>Foto</th><th>Personas</th><th>OT</th><th>Proceso</th></tr></thead><tbody>{review.map(photo => <tr key={photo.id}><td data-label="Foto">{photo.nombre}</td><td data-label="Personas">{photo.es_material ? 'Material' : photo.personal.map(p => p.nombre).join(', ')}</td><td data-label="OT">{photo.ot}</td><td data-label="Proceso">{photo.es_material ? 'No aplica' : photo.proceso}</td></tr>)}</tbody></table></div><footer className="workspace-modal__footer"><button className="button button--secondary" disabled={blocked} onClick={() => setReview(null)}>Volver a la selección</button><button className="button button--primary" disabled={blocked} onClick={() => send()}>{busy ? 'Enviando…' : `Enviar ${photoCount(review.length)} a las OT`}</button></footer></Modal>}
  </div>
}
