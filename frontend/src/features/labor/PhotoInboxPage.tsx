import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { orderPath } from '../orders/orderRef'
import { businessDayKey } from '../../shared/businessTime'
import { useCan } from '../../shared/session'
import { ErrorState, LoadingState } from '../../shared/ui/PageState'
import { getLaborRoster, LABOR_MANAGE_PERMISSION, type LaborRoster } from './api'
import { PHOTO_PAGE_SIZE, editPhoto, identifyPhotos, listPhotos, photoCalendar, retryPhoto, sendPhotos, uploadPhoto, type InboxPhoto, type PhotoDay, photoDrive, syncPhotoDay, createPhotoDay, type PhotoDriveStatus, type PhotoSyncResult } from './photoApi'
import './photoInbox.css'
import { PhotoDayContext } from './PhotoDayContext'
import { PhotoPeoplePicker } from './PhotoPeoplePicker'
import { PhotoStage } from './PhotoStage'
import { PhotoDatePicker } from './PhotoDatePicker'
import { Modal } from '../../shared/ui/Modal'
import { Icon } from '../../shared/ui/Icon'
import { ModuleKpis, type ModuleKpiTone } from '../../shared/ui/ModuleKpis'
import '../../shared/ui/moduleHeader.css'
import '../../styles/operations-redesign.css'
import { SearchablePicker } from './SearchablePicker'
import './labor.css'
import './photoWorkbench.css'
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
const normalizeSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim()
const matchesSearch = (value: string, query: string) => normalizeSearch(query).split(/\s+/).every(word => normalizeSearch(value).includes(word))
const photoCount = (count: number) => `${count} ${count === 1 ? 'foto' : 'fotos'}`
const PHOTO_TONE: Record<string, ModuleKpiTone | undefined> = { IDENTIFICAR: 'is-warning', LISTA: 'is-progress', pending: 'is-danger', PUBLICADA: 'is-positive', RETIRADA: 'is-idle' }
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
  const [searchParams] = useSearchParams()
  const desktop = usePhotoDesktop()
  const [inspecting, setInspecting] = useState(false)
  const [focused, setFocused] = useState<number | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [drive, setDrive] = useState<PhotoDriveStatus | null>(null)
  const [driveRefresh, setDriveRefresh] = useState(0)
  const [driveLoading, setDriveLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [syncResult, setSyncResult] = useState<PhotoSyncResult | null>(null)
  const canManage = useCan(LABOR_MANAGE_PERMISSION)
  const canOpenOrder = useCan('ot.view')
  const destination = (photo: InboxPhoto) => <>{canOpenOrder && photo.estado === 'PUBLICADA' && photo.foto_publicada_id && photo.ot ? <Link className="photo-inbox__ot-link" to={`${orderPath(photo.ot)}?section=photos`} aria-label={`Ver fotografías de la OT ${photo.ot}`}>{photo.ot}</Link> : photo.ot} · {photo.es_material ? 'Material' : photo.proceso}</>
  const [date, setDate] = useState(() => {
    const requested = searchParams.get('date') || ''
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(requested) ? new Date(`${requested}T12:00:00Z`) : null
    return parsed && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === requested ? requested : businessDayKey(new Date()) || ''
  })
  const [days, setDays] = useState<PhotoDay[]>([])
  const [roster, setRoster] = useState<LaborRoster | null>(null)
  const [photos, setPhotos] = useState<InboxPhoto[]>([])
  const [selected, setSelected] = useState<number[]>([])
  const [filter, setFilter] = useState('all')
  const [people, setPeople] = useState<number[]>([])
  const [peopleDirty, setPeopleDirty] = useState(false)
  const [material, setMaterial] = useState(false)
  const [materialOrder, setMaterialOrder] = useState('')
  const [manual, setManual] = useState(false)
  const [manualOrder, setManualOrder] = useState('')
  const [manualProcess, setManualProcess] = useState('')
  const [search, setSearch] = useState('')
  const [photoSearch, setPhotoSearch] = useState('')
  const [lastTeam, setLastTeam] = useState<number[]>([])
  const selectionAnchor = useRef<number | null>(null)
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
  const [identifyOpen, setIdentifyOpen] = useState(false)
  const [line, setLine] = useState('TELECOM')
  const identifyDraft = useRef<number[]>([])
  const materialDraft = useRef({ material: false, order: '', dirty: false })
  const manualDraft = useRef({ manual: false, order: '', process: '' })
  const returnFocus = useRef<HTMLElement | null>(null)
  const operation = useRef<{ signature: string; key: string } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLElement>(null)
  const pageChanged = useRef(false)
  const month = date.slice(0, 7)
  function loadDestination(photo?: InboxPhoto | null) {
    setMaterial(!!photo?.es_material); setMaterialOrder(String(photo?.ot_material_id || ''))
    setManual(!!photo?.destino_manual); setManualOrder(String(photo?.ot_manual_id || photo?.ot_id || '')); setManualProcess(String(photo?.proceso_manual_id || photo?.proceso_id || ''))
  }
  const manualAssignment = { destino_manual: manual && !material, ...(manual && !material ? { ot_manual_id: Number(manualOrder), proceso_manual_id: Number(manualProcess) } : {}) }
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
    if (loading || !pageChanged.current) return
    pageChanged.current = false
    gallery.current?.focus({ preventScroll: true })
    gallery.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [loading])
  useEffect(() => {
    const controller = new AbortController()
    setDrive(null); setDriveLoading(true)
    photoDrive(month, controller.signal).then(status => {
      if (controller.signal.aborted) return
      setDrive(status)
    }).catch(e => { if (!controller.signal.aborted) { setDrive(null); setError(errorText(e)) } }).finally(() => { if (!controller.signal.aborted) setDriveLoading(false) })
    return () => controller.abort()
  }, [month, driveRefresh])
  async function synchronize() {
    if (busy || syncing || !canManage) return
    setSyncing(true); setError(null); setNotice(null)
    try {
      const result = await syncPhotoDay(date)
      setSyncResult(result)
      setNotice(`Sincronización terminada: ${photoCount(result.imported)} nuevas; ${result.corrected || 0} horas corregidas; ${result.backups || 0} respaldos reconocidos.${result.has_more ? ' Pulsa nuevamente para continuar.' : ''}`)
      setSelected([]); setReview(null); setFocused(null); operation.current = null
      setReload(n => n + 1); setDriveRefresh(n => n + 1)
    } catch (e) { setError(errorText(e)) }
    finally { setSyncing(false) }
  }
  function chooseDate(value: string) {
    if (peopleDirty || editing) { setNotice('Guarda o descarta los cambios antes de cambiar de día.'); return }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(new Date(value + 'T12:00:00Z').getTime())) return
    if (value === date) return
    setFocused(null); setInspecting(false); setPreviewOpen(false); setIdentifyOpen(false); setSyncResult(null); setError(null); setNotice(null); setDate(value); setOffset(0); setSelected([]); setPeople([]); setPeopleDirty(false); setMaterial(false); setMaterialOrder(''); setSearch(''); setPhotoSearch(''); selectionAnchor.current = null; setReview(null); setEditing(null); operation.current = null
    setPhotos([]); setLoading(true)
    loadDestination()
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
  async function identify(advance = false) {
    if (busy || !selectedPhotos.length || !assignmentValid) return
    setBusy(true); setError(null)
    try {
      const key = keyFor(JSON.stringify(['identify', selectedPhotos.map(p => [p.id, p.version]), [...people].sort(), material, materialOrder, manualAssignment]))
      if (material || selectedPhotos.length === 1 && selectedPhotos[0].es_material) {
        await editPhoto(selectedPhotos[0], material ? [] : people, undefined, key, { es_material: material, ...manualAssignment, ...(material ? { ot_material_id: Number(materialOrder) } : {}) })
      } else await identifyPhotos(selectedPhotos, people, key, manualAssignment)
      setNotice(material ? 'OT del material guardada. La foto está lista para moverla a su OT.' : manual ? `OT y proceso guardados manualmente en ${photoCount(selectedPhotos.length)}. Revisa el envío para publicarlas.` : `Identificación guardada en ${photoCount(selectedPhotos.length)}. Destinos actualizados según tareo.`)
      if (!material && people.length) setLastTeam([...people])
      setIdentifyOpen(false); setPeopleDirty(false); operation.current = null; setReload(n => n + 1)
      if (advance) {
        const remaining = visible.filter(p => !selected.includes(p.id) && p.estado === 'IDENTIFICAR' && p.almacenada && !p.foto_publicada_id)
        const position = visible.findIndex(p => p.id === selectedPhotos[selectedPhotos.length - 1]?.id)
        const following = remaining.find(p => visible.indexOf(p) > position) || remaining[0]
        if (following) {
          setSelected([following.id]); setFocused(following.id); setPeople(following.personal.map(p => p.id)); loadDestination(following); setSearch('')
          if (!desktop) setIdentifyOpen(true)
        } else { setSelected([]); setFocused(null); setPeople([]); setNotice('Identificación guardada. No quedan fotos por identificar en este filtro de la página.') }
      }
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
      const pending = results.filter(p => p.estado !== 'PUBLICADA')
      setNotice(`${published} de ${results.length} fotos publicadas en sus OT.${pending.length ? ` ${pending.map(p => `${p.nombre}: ${p.motivo || 'Envío pendiente.'}`).join(' ')}` : ''}`)
      setSelected([]); setReview(null); operation.current = null; setReload(n => n + 1)
    } catch (e) { setError(errorText(e)) }
    finally { setBusy(false) }
  }
  async function saveCorrection() {
    if (!editing || busy || !assignmentValid || (!material && !manual && !capture)) return
    setBusy(true); setError(null)
    try {
      await editPhoto(editing, material ? [] : people, capture || undefined, keyFor(JSON.stringify(['edit', editing.id, editing.version, people, capture, material, materialOrder, manualAssignment])), { es_material: material, ...manualAssignment, ...(material ? { ot_material_id: Number(materialOrder) } : {}) })
      setNotice(material ? 'Destino del material guardado. Revisa la OT antes de realizar el envío.' : manual ? 'OT y proceso manuales guardados. Revisa el destino antes de enviar.' : 'Identificación corregida. Se revisó el cruce con el tareo.')
      setEditing(null); setPeople(identifyDraft.current); setPeopleDirty(false); setMaterial(false); setMaterialOrder(''); setSelected([]); setCapture(''); operation.current = null; setReload(n => n + 1)
      loadDestination()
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
    if (photo.estado === 'REINTENTAR' && photo.ot_id && photo.supports_movement !== false) {
      rememberFocus(); setReview([photo]); setError(null); operation.current = null
      return
    }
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
  const visible = photos.filter(p => (filter === 'all' || activeFilter.states.includes(p.estado)) && matchesSearch(`${p.nombre} ${p.ot || ''} ${p.personal.map(person => person.nombre).join(' ')}`, photoSearch))
  const selectable = visible.filter(p => p.almacenada && p.estado !== 'RETIRADA' && !p.foto_publicada_id)
  const ready = selectedPhotos.filter(p => p.supports_movement !== false && (p.estado === 'LISTA' && !p.revisar_pendiente || p.estado === 'REINTENTAR' && !!p.ot_id))
  const directory = [...(roster?.personal || [])]
  for (const person of editing?.personal || []) if (!directory.some(p => p.id === person.id)) directory.push({ ...person, codigo_trabajador: null, linea: null, puesto_principal: null, puestos_secundarios: [] })
  const workers = directory.filter(p => (line === 'all' || (p.linea === 'GRATING' ? 'GRATING' : 'TELECOM') === line) && matchesSearch(`${p.nombre} ${p.codigo_trabajador || ''}`, search))
  function rememberFocus() { returnFocus.current = document.activeElement as HTMLElement }
  function openPhoto(photo: InboxPhoto) {
    if (busy || syncing || loading || editing) return
    if (peopleDirty) return
    rememberFocus(); setFocused(photo.id)
    if (selected.length < 2 && !peopleDirty) {
      const editable = canManage && photo.almacenada && !photo.foto_publicada_id && photo.estado !== 'RETIRADA'
      setSelected(editable ? [photo.id] : []); setPeople(editable ? photo.personal.map(p => p.id) : [])
      loadDestination(photo); setSearch('')
    }
    if (desktop) setInspecting(true)
    else setPreviewOpen(true)
  }
  function selectPhoto(photo: InboxPhoto, checked: boolean, range = false) {
    if (peopleDirty || editing) { setNotice('Guarda o descarta los cambios antes de cambiar la selección.'); return }
    const anchor = selectable.findIndex(p => p.id === selectionAnchor.current)
    const current = selectable.findIndex(p => p.id === photo.id)
    const batch = range && anchor >= 0 ? selectable.slice(Math.min(anchor, current), Math.max(anchor, current) + 1).map(p => p.id) : [photo.id]
    const ids = checked ? [...new Set([...selected, ...batch])] : selected.filter(id => !batch.includes(id))
    const single = ids.length === 1 ? photos.find(p => p.id === ids[0]) : null
    selectionAnchor.current = photo.id
    setSelected(ids); setFocused(single?.id || photo.id); setPeople(single?.personal.map(p => p.id) || []); setPeopleDirty(false); setMaterial(!!single?.es_material); setMaterialOrder(String(single?.ot_material_id || ''))
    loadDestination(single)
  }
  function clearSelection() { setSelected([]); setFocused(null); setPeople([]); loadDestination(); setPeopleDirty(false) }
  function discardDraft() {
    const photo = editing || (selectedPhotos.length === 1 ? selectedPhotos[0] : null)
    setPeople(photo?.personal.map(p => p.id) || []); setMaterial(!!photo?.es_material); setMaterialOrder(String(photo?.ot_material_id || '')); setPeopleDirty(false); setSearch('')
    loadDestination(photo)
  }
  function closePeople() {
    if (busy) return
    if (editing) { setEditing(null); setPeople(identifyDraft.current); setMaterial(materialDraft.current.material); setMaterialOrder(materialDraft.current.order); setPeopleDirty(materialDraft.current.dirty); operation.current = null }
    if (editing) { setManual(manualDraft.current.manual); setManualOrder(manualDraft.current.order); setManualProcess(manualDraft.current.process) }
    setIdentifyOpen(false)
  }
  const blocked = busy || syncing
  const dateLocked = blocked || peopleDirty || !!editing || uploads.length > 0
  const selectedFolder = drive?.folders.find(folder => folder.fecha === date)
  function choosePage(target: number) {
    if (blocked || loading || peopleDirty || editing) return
    pageChanged.current = true
    clearSelection(); selectionAnchor.current = null; operation.current = null
    setInspecting(false); setOffset(target)
  }
  const activePhoto = editing || photos.find(p => p.id === focused) || selectedPhotos[0] || null
  const assignmentPhoto = editing || (selectedPhotos.length === 1 ? selectedPhotos[0] : null)
  const manualAvailable = (assignmentPhoto ? [assignmentPhoto] : selectedPhotos).every(photo => photo.supports_manual_destination === true)
  const assignmentValid = material ? !!materialOrder && !!assignmentPhoto : (manual ? !!manualOrder && !!manualProcess : people.length > 0 || (!!editing && editing.personal.length === 0 && !!capture)) && people.length <= 12 && !(selectedPhotos.length > 1 && selectedPhotos.some(p => p.es_material))
  const modalError = error && <p className="photo-inbox__error" role="alert">{error}</p>
  const picker = <PhotoPeoplePicker directory={directory} workers={workers} people={people} search={search} line={line} disabled={blocked} lastTeam={lastTeam} onSearch={setSearch} onLine={setLine} onPeople={value => { setPeople(value); setPeopleDirty(true) }} onReuse={() => { setPeople([...lastTeam]); setPeopleDirty(true); setSearch(''); setLine('all') }} />
  const assignment = <div className="photo-inbox__assignment">
    {!assignmentPhoto && selectedPhotos.some(p => p.es_material) && <p>Las fotos de material se asignan individualmente. Puedes enviar juntas las que ya tienen OT.</p>}
    {assignmentPhoto && <label className="photo-inbox__material"><input type="checkbox" checked={material} disabled={blocked || (!assignmentPhoto.supports_material && !material)} onChange={e => { setMaterial(e.target.checked); setPeopleDirty(true) }} /><span>Fotografía de material<small>Asignar una OT sin tareo.</small></span></label>}
    {assignmentPhoto && assignmentPhoto.supports_material === false && <small>Disponible al actualizar la base de datos y usar fotos de la carpeta diaria.</small>}
    {material && assignmentPhoto ? <SearchablePicker id="photo-material-order" label="Orden de trabajo" placeholder="Elegir OT del material" searchLabel="Buscar OT o cliente" emptyLabel="No hay OT que coincidan." value={materialOrder} options={(roster?.ots || []).map(ot => ({ value: String(ot.id), label: ot.ot, hint: ot.cliente, search: ot.descripcion || '', group: 'Órdenes de trabajo' }))} onChange={value => { setMaterialOrder(value); setPeopleDirty(true) }} disabled={blocked} compact persistent={!desktop} closeOnSelect /> : <>
      <fieldset className="photo-inbox__destination-mode" disabled={blocked}>
        <legend>Destino de las fotografías</legend>
        <label><input type="radio" name="photo-destination-mode" checked={!manual} onChange={() => { setManual(false); setPeopleDirty(true) }} /><span>Cruzar con tareo<small>Según las personas y la hora de captura.</small></span></label>
        <label><input type="radio" name="photo-destination-mode" checked={manual} disabled={!manualAvailable} onChange={() => { setManual(true); setPeopleDirty(true) }} /><span>Ingresar OT y proceso<small>Disponible aunque aún no hayas cargado el tareo.</small></span></label>
      </fieldset>
      {!manualAvailable && <p>Para asignar OT y proceso manualmente, actualiza la aplicación y su base de datos.</p>}
      {manual && <div className="photo-inbox__manual-destination">
        <SearchablePicker id="photo-manual-order" label="Orden de trabajo" placeholder="Elegir OT" searchLabel="Buscar OT o cliente" emptyLabel="No hay OT que coincidan." value={manualOrder} options={(roster?.ots || []).map(ot => ({ value: String(ot.id), label: ot.ot, hint: ot.cliente, search: ot.descripcion || '', group: 'Órdenes de trabajo' }))} onChange={value => { setManualOrder(value); setPeopleDirty(true) }} disabled={blocked} closeOnSelect />
        <SearchablePicker id="photo-manual-process" label="Proceso" placeholder="Elegir proceso" searchLabel="Buscar proceso" emptyLabel="No hay procesos que coincidan." value={manualProcess} options={(roster?.procesos || []).map(process => ({ value: String(process.id), label: process.nombre, search: process.codigo, group: 'Procesos' }))} onChange={value => { setManualProcess(value); setPeopleDirty(true) }} disabled={blocked} closeOnSelect />
        <p>Este destino se conserva cuando cargues el tareo. Para validarlo con el tareo, elige «Cruzar con tareo» y guarda.</p>
        <p>Personas de la foto (opcional)</p>
      </div>}
      {picker}
    </>}
  </div>
  const captureControl = editing && <div className="photo-inbox__capture-control">
    <label className="photo-inbox__capture">Fecha y hora de la foto<input aria-label="Fecha y hora de la foto" type="datetime-local" step="1" value={capture} disabled={blocked} onChange={e => setCapture(e.target.value)} /><small>Hora de Perú. {captureLabel(editing)}. Comprueba el sello de la foto si el archivo fue renombrado.</small></label>
    <button type="button" className="button button--secondary" disabled={blocked || !editing.almacenada} onClick={recoverCapture}><Icon name="clock" size={16} />Leer hora del original</button>
    {captureMessage && <p className="photo-inbox__capture-message" role="status">{captureMessage}</p>}
  </div>
  const navigation = <nav className="photo-inbox__nav" aria-label="Secciones de fotografías"><div role="group" aria-label="Estado de las fotos">{filters.map(f => <button type="button" key={f.id} aria-pressed={section === 'photos' && filter === f.id} disabled={blocked || !!editing || peopleDirty} onClick={() => { setSection('photos'); setFilter(f.id); setInspecting(false); setArchiveOpen(false) }}><Icon name={f.id === 'all' ? 'image' : f.id === 'pending' ? 'warning' : 'check'} size={18} /><span><strong>{f.id === 'all' ? 'Archivo diario' : f.label}</strong><small>{f.id === 'all' ? 'Todas las fotografías' : f.id === 'IDENTIFICAR' ? 'Personas por completar' : f.id === 'LISTA' ? 'Destino validado' : f.id === 'pending' ? 'Hora, tareo o envío' : f.id === 'PUBLICADA' ? 'Enviadas a las OT' : 'Fuera de publicación'}</small></span><span className="photo-inbox__nav-count">{photos.filter(p => f.id === 'all' || f.states.includes(p.estado)).length}</span></button>)}</div><button type="button" aria-pressed={section === 'labor'} disabled={blocked || !!editing || peopleDirty} onClick={() => { setSection('labor'); setInspecting(false); setArchiveOpen(false) }}><Icon name="clock" size={18} /><span><strong>Tareo del día</strong><small>OT, procesos y personas</small></span><Icon name="chevron" size={14} /></button></nav>
  const detailOpen = desktop && section === 'photos' && (inspecting || !!editing) && !!activePhoto
  const sequence = selectedPhotos.length > 1 && selected.includes(activePhoto?.id || 0) ? selectedPhotos : visible
  const photoPosition = sequence.findIndex(p => p.id === activePhoto?.id)
  function openIdentification() { rememberFocus(); setError(null); if (desktop) { setFocused(selectedPhotos[0]?.id || null); setInspecting(true) } else setIdentifyOpen(true) }
  return <div className={`photo-inbox photo-inbox--workbench ${desktop ? 'is-desktop' : ''} ${selected.length ? 'has-selection' : ''} ${detailOpen ? 'is-detail' : ''}`}>
    <header className="page-header module-header photo-inbox__header">
      <div className="module-header__identity"><h1 className="page-title">Evidencia fotográfica</h1><p className="page-subtitle">Evidencia de planta vinculada a las personas y al tareo del día.</p></div>
      {canManage && <Link className="button button--secondary photo-inbox__labor-action" to={`/labor?date=${date}`} aria-disabled={blocked || peopleDirty || !!editing || uploads.length > 0} onClick={event => { if (blocked || peopleDirty || editing || uploads.length > 0) { event.preventDefault(); setNotice('Finaliza la operación pendiente antes de abrir el tareo. Si hay cambios, guárdalos o descártalos.') } }}><Icon name="document" size={16} />Registrar tareo</Link>}
      <details className="photo-inbox__file-actions" open={desktop || uploads.length > 0}>
        <summary>Acciones<Icon name="chevronDown" size={16} /></summary>
        <div className="photo-inbox__header-actions">
          <button className="button button--secondary" disabled={blocked || loading || peopleDirty || !!editing || !drive?.enabled} onClick={synchronize}><Icon name="refresh" size={16} />{syncing ? 'Sincronizando…' : 'Sincronizar Drive'}</button>
          {canManage && <button className="button button--primary" disabled={blocked || !roster || !!loadError} onClick={() => { rememberFocus(); setError(null); setUploadOpen(true) }}><Icon name="add" size={16} />{uploads.length ? 'Continuar carga' : 'Subir fotos'}</button>}
        </div>
      </details>
    </header>
    {roster && !loadError && <ModuleKpis label="Estados de las fotos de esta página" busy={loading} total={photos.length}
      disabled={blocked || !!editing || peopleDirty}
      selected={section === 'photos' ? filter : undefined}
      onSelect={id => { setSection('photos'); setFilter(id); setInspecting(false); setArchiveOpen(false) }}
      items={filters.map(f => {
        const value = photos.filter(p => f.id === 'all' || f.states.includes(p.estado)).length
        return { id: f.id, label: f.label, value, tone: PHOTO_TONE[f.id],
          note: f.id === 'all' ? `${photoCount(total)} en el día` : undefined }
      })} />}
    {notice && <p className="photo-inbox__notice" role="status">{notice}</p>}
    {error && !uploadOpen && (!identifyOpen || desktop) && (!editing || desktop) && !review && <p className="photo-inbox__error" role="alert">{error}</p>}
    {loadError && <ErrorState message={loadError.message} retry={() => setReload(n => n + 1)} />}
    {drive && !drive.enabled && <p className="photo-inbox__connection" role="status">{drive.reason}</p>}
    {syncResult && (syncResult.has_more || syncResult.errors.length > 0) && <details className="photo-inbox__sync-result"><summary>{syncResult.has_more ? 'Quedan fotos por importar: sincroniza nuevamente' : `${syncResult.errors.length} avisos de sincronización`}</summary><ul>{syncResult.errors.map((row, i) => <li key={i}><strong>{row.name}</strong>: {row.reason}</li>)}</ul></details>}
    <div className="photo-inbox__workbench">
      <aside className={`photo-inbox__folders ${archiveOpen ? 'is-open' : ''}`} aria-label="Carpetas diarias">
      <div className="photo-inbox__date-area">
        <PhotoDatePicker date={date} days={days} drive={drive} loading={loading} disabled={dateLocked} onChange={chooseDate} folderAction={selectedFolder
          ? <a href={selectedFolder.url} target="_blank" rel="noreferrer" aria-label="Abrir carpeta del día">Abrir carpeta del día<Icon name="external" size={14} /></a>
          : drive?.enabled && canManage ? <button type="button" disabled={dateLocked || driveLoading} onClick={createFolder}>Crear carpeta del día</button> : null} />
      </div>
      {!desktop && <button type="button" className="photo-inbox__nav-toggle" aria-label="Archivo y filtros" aria-expanded={archiveOpen} aria-controls="photo-navigation-body" onClick={() => setArchiveOpen(open => !open)}><Icon name="image" size={18} /><span><strong>{section === 'labor' ? 'Tareo del día' : filter === 'all' ? 'Archivo diario' : activeFilter.label}</strong><small>{readable.format(new Date(date + 'T12:00:00Z'))} · {photoCount(total)}</small></span><Icon name="chevronDown" size={16} /></button>}
      <div id="photo-navigation-body" className="photo-inbox__navigation-body">
        <div className="photo-inbox__sidebar-heading"><h2>Estados de esta página</h2></div>
        {navigation}
        {drive?.root_url && <a className="photo-inbox__drive-link" href={drive.root_url} target="_blank" rel="noreferrer"><Icon name="folder" size={16} /><span>Bandeja de fotografías</span><Icon name="external" size={14} /></a>}
      </div>
      </aside>
    {loading && !roster ? <LoadingState /> : <section ref={gallery} tabIndex={-1} hidden={section !== 'photos' || detailOpen} className="photo-inbox__list" aria-label="Galería del día" aria-busy={loading}>
      <header>
        <div><h2>{activeFilter.label} <span className="photo-inbox__photo-count">{photoCount(visible.length)}</span></h2><small>{readable.format(new Date(date + 'T12:00:00Z'))} · {photoCount(total)} en el día</small></div>
        <label className="photo-inbox__photo-search"><span className="photo-inbox__search-label">Buscar en las fotos</span><Icon name="search" size={16} /><input type="search" placeholder="Persona, OT o archivo" value={photoSearch} disabled={blocked || !!editing} onChange={e => setPhotoSearch(e.target.value)} /></label>
        {canManage && <button className="button button--secondary" disabled={blocked || loading || peopleDirty || !!editing || !selectable.length} onClick={() => { setSelected(selectable.every(p => selected.includes(p.id)) ? [] : selectable.map(p => p.id)); setPeople([]); setPeopleDirty(false); loadDestination() }}>{selectable.length > 0 && selectable.every(p => selected.includes(p.id)) ? 'Quitar selección' : 'Seleccionar esta página'}</button>}
      </header>
      <p className="photo-inbox__rule">{canManage ? 'Marca las fotos del mismo equipo. En escritorio, Mayús + clic selecciona un rango.' : 'Fotos del día y su destino según el tareo.'}{(offset > 0 || next !== null) && ' Los filtros y la selección se aplican a esta página.'}</p>
      {canManage && desktop && selectedPhotos.length > 0 && <div className="photo-inbox__batchbar" role="group" aria-label="Selección de fotografías"><strong>{photoCount(selectedPhotos.length)} {selectedPhotos.length === 1 ? 'seleccionada' : 'seleccionadas'}</strong><span>{ready.length} listas para enviar</span><button className="button button--primary" disabled={blocked || loading} onClick={openIdentification}>Identificar personas</button><button className="button button--secondary" disabled={blocked || loading || peopleDirty || !ready.length} onClick={() => { rememberFocus(); setReview(ready) }}>Revisar envío · {ready.length}</button>{peopleDirty && <button className="button button--secondary" disabled={blocked} onClick={discardDraft}>Descartar cambios</button>}<button className="button button--secondary" disabled={blocked || peopleDirty || !!editing} onClick={clearSelection}>Limpiar selección</button></div>}
      {repeatedFilenameClock(photos) && <p className="photo-inbox__clock-warning" role="status"><Icon name="warning" size={18} />Varias fotos tienen la misma hora en el nombre del archivo. Revisa la hora de la cámara o el sello visible antes de enviarlas.</p>}
      {!visible.length && !loading && !syncing && !loadError && <div className="photo-inbox__empty">
        <Icon name={photos.length ? 'search' : 'image'} size={28} />
        <h3>{photos.length ? 'No encontramos fotografías' : 'Aún no hay fotografías de este día'}</h3>
        <p>{photos.length ? 'Prueba otro estado o cambia la búsqueda.' : 'Sube las fotos de planta o importa las que ya están en la carpeta de Drive.'}</p>
        {canManage && !photos.length && <button className="button button--primary" disabled={blocked || !roster} onClick={() => { rememberFocus(); setError(null); setUploadOpen(true) }}><Icon name="add" size={16} />Subir fotos del día</button>}
      </div>}
      <div className="photo-inbox__gallery">{visible.map(photo => <article className={`photo-inbox__tile ${selected.includes(photo.id) ? 'is-selected' : ''}`} key={photo.id}>
        <div className="photo-inbox__image"><button className="photo-inbox__open-photo" aria-label={`Ver fotografía ${photo.nombre}`} disabled={blocked || loading || peopleDirty || !!editing} onClick={() => openPhoto(photo)} >{photo.miniatura_url ? <img src={thumbnail(photo, 640)} alt={`Vista previa de ${photo.nombre}`} loading="lazy" /> : <span>Sin imagen</span>}</button></div><div className="photo-inbox__tile-select">{canManage && photo.almacenada && photo.estado !== 'RETIRADA' && !photo.foto_publicada_id && <label className="photo-inbox__select"><input type="checkbox" aria-label={`Seleccionar ${photo.nombre}`} checked={selected.includes(photo.id)} disabled={blocked || loading || peopleDirty || !!editing} onChange={e => selectPhoto(photo, e.target.checked, (e.nativeEvent as MouseEvent).shiftKey)} /><span>{selected.includes(photo.id) ? 'Seleccionada' : 'Seleccionar'}</span></label>}<span className={`photo-inbox__state is-${photo.estado.toLowerCase()}`}>{states[photo.estado] || photo.estado}</span></div>
        <div className="photo-inbox__tile-body">
        <div className="photo-inbox__tile-head"><h3 title={photo.nombre}>{photo.nombre}</h3></div>
        <p className="photo-inbox__tile-clock"><Icon name="clock" size={14} />{photo.captura ? `${clock.format(new Date(photo.captura))} · ${captureLabel(photo)}` : 'Hora sin confirmar'}</p>
        <div className="photo-inbox__tile-people"><span>{photo.es_material ? 'Material' : 'Personas'}</span><p>{photo.es_material ? 'Material · OT asignada directamente' : photo.personal.map(p => p.nombre).join(', ') || 'Personas sin identificar'}</p></div>
        {photo.ot && <p className="photo-inbox__destination">{destination(photo)}</p>}{photo.motivo && <details className="photo-inbox__reason"><summary>Detalle del estado</summary><p>{photo.motivo}</p></details>}
        {photo.destino_manual && <p className="photo-inbox__manual-label">OT y proceso manuales · Sin cruce con tareo</p>}{photo.ot && !photo.es_material && !photo.destino_manual && <details className="photo-inbox__scope-details"><summary>Ver estructura y lote</summary>{photo.estructuras?.map(row => <p key={row.id}>{row.codigo} · {row.site || 'Site pendiente'} · Sub-OT: {row.sub_ot || 'Sin Sub-OT'} · Tipo: {row.tipo || 'Pendiente'}</p>)}<p>{photo.packing_list_nombre ? `Lote: ${photo.packing_list_nombre}` : photo.estructuras?.length ? 'Alcance identificado; PL pendiente' : 'Estructura y lote sin identificar en el tareo'}</p></details>}
        </div>
        {canManage && photo.almacenada && photo.estado !== 'RETIRADA' && <div className="photo-inbox__actions"><button className="button button--secondary" disabled={blocked || loading || peopleDirty || !!editing} onClick={() => { rememberFocus(); identifyDraft.current = people; materialDraft.current = { material, order: materialOrder, dirty: peopleDirty }; manualDraft.current = { manual, order: manualOrder, process: manualProcess }; setInspecting(true); setEditing(photo); loadDestination(photo); setPeople(photo.personal.map(p => p.id)); setLine('TELECOM'); setSearch(''); setCapture(localCapture(photo.captura)); setError(null); operation.current = null }}><Icon name="edit" size={14} />Corregir datos</button>{photo.estado !== 'PUBLICADA' && <button className="button button--secondary" disabled={blocked || loading} onClick={() => retry(photo)}><Icon name="refresh" size={14} />Revisar cruce</button>}</div>}
      </article>)}</div>
      {(total > 0 || offset > 0) && <nav className="photo-inbox__pagination" aria-label="Páginas de fotografías"><span role="status">Página {Math.floor(offset / PHOTO_PAGE_SIZE) + 1} de {Math.max(1, Math.ceil(total / PHOTO_PAGE_SIZE))}</span><div><button className="button button--secondary" disabled={blocked || loading || peopleDirty || !!editing || offset === 0} onClick={() => choosePage(Math.max(0, offset - PHOTO_PAGE_SIZE))}><Icon name="chevronLeft" size={16} />Anterior</button><button className="button button--secondary" disabled={blocked || loading || peopleDirty || !!editing || next === null} onClick={() => choosePage(next!)}>Siguiente<Icon name="chevron" size={16} /></button></div></nav>}
    </section>}
    {detailOpen && activePhoto && <section className="photo-inbox__detail" aria-label="Revisión de fotografías">
      <header className="photo-inbox__detail-heading"><button className="button button--secondary" disabled={blocked} onClick={() => { if (editing) closePeople(); setInspecting(false) }}><Icon name="chevronLeft" size={18} />Volver a la galería</button><span>{selectedPhotos.length > 1 ? `${photoCount(selectedPhotos.length)} del mismo equipo` : 'Revisa la foto y completa su identificación'}</span>{selectedPhotos.length > 0 && !editing && <button className="button button--secondary" disabled={blocked || loading || peopleDirty || !ready.length} onClick={() => { rememberFocus(); setReview(ready) }}>Realizar envíos · {ready.length}</button>}</header>
      <div className="photo-inbox__detail-grid">
        <PhotoStage photo={activePhoto} source={thumbnail(activePhoto, 1024)} capture={activePhoto.captura ? `${clock.format(new Date(activePhoto.captura))} · ${captureLabel(activePhoto)}` : 'Hora sin confirmar'} destination={destination(activePhoto)} position={`${Math.max(1, photoPosition + 1)} / ${sequence.length}`} blocked={blocked} previous={!peopleDirty && !editing && photoPosition > 0} next={!peopleDirty && !editing && photoPosition >= 0 && photoPosition < sequence.length - 1} onPrevious={() => openPhoto(sequence[photoPosition - 1])} onNext={() => openPhoto(sequence[photoPosition + 1])} onExpand={() => { rememberFocus(); setPreviewOpen(true) }} />
        <aside className="photo-inbox__inspector" aria-label="Identificación y envío"><header><h2>{editing ? 'Corregir fotografía' : selectedPhotos.length ? `Identificar ${photoCount(selectedPhotos.length)}` : 'Datos de la fotografía'}</h2>{editing && <button className="button button--secondary" disabled={blocked} onClick={closePeople}>Cancelar</button>}</header>
          {selectedPhotos.length > 1 && !selected.includes(activePhoto.id) && <p className="photo-inbox__notice">Esta vista previa está fuera de la selección. Las personas se asignarán solo a las {selectedPhotos.length} fotos seleccionadas.</p>}
          <div className="photo-inbox__inspector-body">{canManage && (editing || selectedPhotos.length > 0) ? <>{captureControl}{assignment}</> : <dl className="photo-inbox__facts"><div><dt>Personas</dt><dd>{activePhoto.personal.map(p => p.nombre).join(', ') || 'Sin identificar'}</dd></div><div><dt>Destino</dt><dd>{activePhoto.ot ? destination(activePhoto) : 'Pendiente'}</dd></div></dl>}
            <details className="photo-inbox__photo-facts"><summary>Datos del cruce y estado</summary><p>{activePhoto.motivo || states[activePhoto.estado]}</p>{activePhoto.tramos_detalle?.map((row, i) => <p key={i}>{clock.format(new Date(row.inicio))}–{clock.format(new Date(row.fin))} · {Number(row.horas)} h</p>)}{activePhoto.estructuras?.map(row => <p key={row.id}>{row.codigo} · {row.site || 'Site pendiente'} · {row.sub_ot || 'Sin Sub-OT'}</p>)}</details>
          </div>
          {canManage && (editing || selectedPhotos.length > 0) && <footer className="photo-inbox__savebar">{peopleDirty && <div className="photo-inbox__draft-status"><span>Hay cambios sin guardar</span><button type="button" disabled={blocked} onClick={discardDraft}>Descartar cambios</button></div>}<button className="button button--primary" disabled={blocked || loading || !assignmentValid || (editing ? !material && !manual && !capture : !selectedPhotos.length)} onClick={() => editing ? saveCorrection() : identify()}>{busy ? 'Guardando…' : editing ? 'Guardar corrección' : material ? 'Guardar OT del material' : manual ? 'Guardar OT y proceso' : 'Asignar personas'}</button>{!editing && !material && <button className="button button--secondary" disabled={blocked || loading || !assignmentValid} onClick={() => identify(true)}>Guardar y siguiente</button>}</footer>}
        </aside>
      </div>
    </section>}
    {section === 'labor' && roster && <section className="photo-inbox__context" aria-label="Tareo del día"><header><h2>Tareo del día y cruce automático</h2><button className="button button--secondary" onClick={() => setSection('photos')}>Volver a las fotos</button></header><PhotoDayContext date={date} roster={roster} reload={reload} /></section>}
    </div>
    {canManage && !desktop && !detailOpen && selectedPhotos.length > 0 && <aside className="photo-inbox__selection" aria-label="Acciones de las fotos seleccionadas"><div><strong>{photoCount(selectedPhotos.length)} {selectedPhotos.length === 1 ? 'seleccionada' : 'seleccionadas'}</strong><button disabled={blocked || peopleDirty} onClick={clearSelection}>Quitar selección</button></div><div><button className="button button--secondary" disabled={blocked || loading} onClick={() => { rememberFocus(); setIdentifyOpen(true); setError(null) }}>{selectedPhotos.length === 1 && selectedPhotos[0].es_material ? 'Cambiar OT del material' : 'Identificar personas'}</button><button className="button button--primary" disabled={blocked || loading || peopleDirty || !ready.length} onClick={() => { rememberFocus(); setReview(ready); setError(null); operation.current = null }}>Revisar envío · {ready.length} {ready.length === 1 ? 'lista' : 'listas'}</button></div></aside>}
    {previewOpen && activePhoto && <Modal labelledBy="preview-title" dialogClassName="photo-inbox__dialog photo-inbox__lightbox" busy={blocked} returnFocus={returnFocus.current} onClose={() => setPreviewOpen(false)}><header className="workspace-modal__header"><div><h2 id="preview-title">Fotografía del día</h2><p>{activePhoto.nombre}</p></div><button className="button button--secondary" aria-label="Cerrar fotografía" onClick={() => setPreviewOpen(false)}><Icon name="close" size={20} /></button></header><div className="workspace-modal__body">{activePhoto.miniatura_url && <img className="photo-inbox__preview-photo" src={thumbnail(activePhoto, 1024)} alt={activePhoto.nombre} />}<p>{activePhoto.captura ? `Captura: ${clock.format(new Date(activePhoto.captura))}` : 'Hora sin confirmar'}</p><p>{activePhoto.personal.map(p => p.nombre).join(', ') || 'Personas sin identificar'}</p><p>{activePhoto.ot ? destination(activePhoto) : 'Destino pendiente'}</p>{activePhoto.original_url && <a href={activePhoto.original_url} target="_blank" rel="noreferrer">Abrir original</a>}</div><footer className="workspace-modal__footer"><button className="button button--secondary" onClick={() => setPreviewOpen(false)}>Volver a las fotos</button>{canManage && !desktop && selectedPhotos.length > 0 && <button className="button button--primary" disabled={blocked} onClick={() => { setPreviewOpen(false); setIdentifyOpen(true) }}>{selectedPhotos.length === 1 && selectedPhotos[0].es_material ? 'Cambiar OT del material' : 'Identificar personas'}</button>}</footer></Modal>}
    {uploadOpen && <Modal labelledBy="upload-title" dialogClassName="photo-inbox__dialog" busy={blocked} returnFocus={returnFocus.current} onClose={() => setUploadOpen(false)}><header className="workspace-modal__header"><div><h2 id="upload-title">Subir fotos del día</h2><p>Carpeta del {date.split('-').reverse().join('/')}</p></div><button className="button button--secondary" aria-label="Cerrar carga" disabled={blocked} onClick={() => setUploadOpen(false)}><Icon name="close" size={20} /></button></header><div className="workspace-modal__body">{modalError}<p>Sube juntas las fotos de todas las OT, aunque aún no tengan tareo. Después podrás identificar a las personas.</p><small>JPG, PNG o WEBP · Hasta 12 MB y 13 megapíxeles por foto · 50 archivos por carga.</small><label htmlFor="photo-files">Fotografías del día</label><input ref={fileInput} id="photo-files" type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={blocked || peopleDirty || !!editing || uploads.length > 0} onChange={e => { const files = Array.from(e.target.files || []); if (files.length > 50) { setError('Selecciona hasta 50 fotos por carga.'); e.target.value = ''; return }; setUploads(files.map(file => ({ file, key: crypto.randomUUID(), done: false }))); setError(null) }} />{uploads.length > 0 && <ul className="photo-inbox__queue">{uploads.map(p => <li key={p.key}><strong>{p.file.name}</strong><span>{p.done ? 'Almacenada' : p.error || 'Pendiente de subir'}</span></li>)}</ul>}<p role="status">{progress}</p></div><footer className="workspace-modal__footer"><button className="button button--secondary" disabled={blocked} onClick={() => { setUploads([]); setError(null); if (fileInput.current) fileInput.current.value = ''; setUploadOpen(false) }}>Cancelar carga</button><button className="button button--primary" disabled={blocked || !uploads.length} onClick={uploadAll}>{busy ? progress || 'Subiendo…' : uploads.some(p => p.done || p.error) ? 'Reintentar pendientes' : `Subir ${photoCount(uploads.length)}`}</button></footer></Modal>}
    {!desktop && (identifyOpen || editing) && <Modal labelledBy="identify-title" dialogClassName="photo-inbox__dialog" busy={blocked} returnFocus={returnFocus.current} onClose={closePeople}><header className="workspace-modal__header"><div><h2 id="identify-title">{editing ? 'Corregir fotografía' : material ? 'Asignar OT del material' : 'Identificar personas'}</h2><p>{editing ? editing.nombre : `${photoCount(selectedPhotos.length)} ${selectedPhotos.length === 1 ? 'seleccionada' : 'seleccionadas'}`}</p></div><button className="button button--secondary" aria-label="Cerrar identificación" disabled={blocked} onClick={closePeople}><Icon name="close" size={20} /></button></header><div className="workspace-modal__body">{modalError}<p>{material ? 'Elige la OT a la que pertenece el material.' : editing ? 'Confirma las personas y la hora real de captura.' : 'Elige a las personas que aparecen en todas las fotos seleccionadas.'}</p>{captureControl}{assignment}</div><footer className="workspace-modal__footer"><small>{material ? 'Guardar deja la foto lista; Realizar envíos mueve el archivo a su OT.' : manual ? 'Guardar deja el destino listo para revisar y enviar.' : editing ? 'El destino se volverá a cruzar con el tareo.' : 'Tu selección se conserva al cerrar. Asignar no publica las fotos.'}</small>{peopleDirty && !editing && <button className="button button--secondary" disabled={blocked} onClick={discardDraft}>Descartar cambios</button>}<button className="button button--secondary" disabled={blocked} onClick={closePeople}>{editing ? 'Cancelar corrección' : 'Volver a las fotos'}</button><button className="button button--primary" disabled={blocked || !assignmentValid || loading || (editing ? !material && !manual && !capture : !selectedPhotos.length)} onClick={() => editing ? saveCorrection() : identify()}>{busy ? 'Guardando…' : editing ? 'Guardar corrección' : material ? 'Guardar OT del material' : manual ? 'Guardar OT y proceso' : 'Asignar a las fotos'}</button>{!editing && !material && <button className="button button--secondary" disabled={blocked || loading || !assignmentValid} onClick={() => identify(true)}>Guardar y siguiente</button>}</footer></Modal>}
    {review && <Modal labelledBy="review-title" dialogClassName="photo-inbox__dialog photo-inbox__review" busy={blocked} returnFocus={returnFocus.current} onClose={() => setReview(null)}><header className="workspace-modal__header"><div><h2 id="review-title">Revisar envío a las OT</h2><p>{photoCount(review.length)} {review.length === 1 ? 'lista' : 'listas'} para enviar</p></div><button className="button button--secondary" aria-label="Cerrar revisión" disabled={blocked} onClick={() => setReview(null)}><Icon name="close" size={20} /></button></header><div className="workspace-modal__body">{modalError}<p>{Math.max(0, selectedPhotos.length - review.length)} seleccionadas quedarán pendientes. Se moverán los archivos a Fotografías de cada OT y saldrán de la carpeta del día. Después puedes subir el respaldo directamente a Drive.</p><table><thead><tr><th>Foto</th><th>Personas</th><th>OT</th><th>Proceso</th></tr></thead><tbody>{review.map(photo => <tr key={photo.id}><td data-label="Foto">{photo.nombre}</td><td data-label="Personas">{photo.es_material ? 'Material' : photo.personal.map(p => p.nombre).join(', ')}</td><td data-label="OT">{photo.ot}</td><td data-label="Proceso">{photo.es_material ? 'No aplica' : photo.proceso}{photo.destino_manual && <small>Asignación manual · Sin cruce con tareo</small>}</td></tr>)}</tbody></table></div><footer className="workspace-modal__footer"><button className="button button--secondary" disabled={blocked} onClick={() => setReview(null)}>Volver a la selección</button><button className="button button--primary" disabled={blocked} onClick={() => send()}>{busy ? 'Enviando…' : `Enviar ${photoCount(review.length)} a las OT`}</button></footer></Modal>}
  </div>
}
