import { useEffect, useRef, useState } from 'react'
import { businessDayKey } from '../../shared/businessTime'
import { useCan } from '../../shared/session'
import { ErrorState, LoadingState } from '../../shared/ui/PageState'
import { getLaborRoster, LABOR_MANAGE_PERMISSION, type LaborRoster } from './api'
import { editPhoto, identifyPhotos, listPhotos, photoCalendar, retryPhoto, sendPhotos, uploadPhoto, type InboxPhoto, type PhotoDay } from './photoApi'
import './photoInbox.css'
import { PhotoDayContext } from './PhotoDayContext'
import { moduleDescription } from '../../app/layouts/AppSidebar'

const clock = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false })
const readable = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', day: 'numeric', month: 'long' })
const states: Record<string, string> = { IDENTIFICAR: 'Sin identificar', LISTA: 'Lista para enviar', PUBLICADA: 'Publicada', PENDIENTE: 'Espera tareo', REVISAR: 'Revisar datos', REINTENTAR: 'Envío pendiente', ALMACENAMIENTO: 'Archivo pendiente', RETIRADA: 'Retirada' }
function localCapture(value: string | null) {
  return value ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(value)).replace(' ', 'T') : ''
}
const photoCount = (count: number) => `${count} ${count === 1 ? 'foto' : 'fotos'}`
function errorText(error: unknown) { return error instanceof Error ? error.message : 'No se completó la operación. Reintenta.' }
interface UploadItem { file: File; key: string; done: boolean; error?: string }

export function PhotoInboxPage() {
  const canManage = useCan(LABOR_MANAGE_PERMISSION)
  const [date, setDate] = useState(businessDayKey(new Date()) || '')
  const [days, setDays] = useState<PhotoDay[]>([])
  const [roster, setRoster] = useState<LaborRoster | null>(null)
  const [photos, setPhotos] = useState<InboxPhoto[]>([])
  const [selected, setSelected] = useState<number[]>([])
  const [filter, setFilter] = useState('all')
  const [people, setPeople] = useState<number[]>([])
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
  const operation = useRef<{ signature: string; key: string } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const reviewRef = useRef<HTMLElement>(null)
  const identifyRef = useRef<HTMLElement>(null)
  const month = date.slice(0, 7)
  useEffect(() => { if (review) reviewRef.current?.scrollIntoView({ block: 'nearest' }) }, [review])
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
    const refresh = () => { if (document.visibilityState === 'visible' && !busy && !review && !editing) setReload(n => n + 1) }
    window.addEventListener('focus', refresh)
    const timer = window.setInterval(refresh, 30000)
    return () => { window.removeEventListener('focus', refresh); window.clearInterval(timer) }
  }, [busy, review, editing])
  function chooseDate(value: string) {
    if (!value) return
    setDate(value); setOffset(0); setSelected([]); setReview(null); setEditing(null); operation.current = null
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
    if (complete === queue.length) { setUploads([]); if (fileInput.current) fileInput.current.value = '' }
    setProgress(''); setBusy(false); setReload(n => n + 1)
  }
  const selectedPhotos = photos.filter(p => selected.includes(p.id))
  async function identify() {
    if (busy || !people.length || !selectedPhotos.length) return
    setBusy(true); setError(null)
    try {
      const key = keyFor(JSON.stringify(['identify', selectedPhotos.map(p => [p.id, p.version]), [...people].sort()]))
      await identifyPhotos(selectedPhotos, people, key)
      setNotice(`Personas asignadas a ${selectedPhotos.length} fotos. Revisa los destinos antes de enviar.`)
      setSelected([]); setPeople([]); operation.current = null; setReload(n => n + 1)
    } catch (e) { setError(errorText(e)) }
    finally { setBusy(false) }
  }
  async function send() {
    if (busy || !review?.length) return
    setBusy(true); setError(null)
    try {
      const key = keyFor(JSON.stringify(['send', review.map(p => [p.id, p.version, p.tramos])]))
      const results = await sendPhotos(review, key)
      const published = results.filter(p => p.estado === 'PUBLICADA').length
      setNotice(`${published} de ${results.length} fotos publicadas en sus OT.${published < results.length ? ' Las restantes conservan el envío autorizado para reintentar.' : ''}`)
      setSelected([]); setReview(null); operation.current = null; setReload(n => n + 1)
    } catch (e) { setError(errorText(e)) }
    finally { setBusy(false) }
  }
  async function saveCorrection() {
    if (!editing || busy || !people.length || !capture) return
    setBusy(true); setError(null)
    try {
      await editPhoto(editing, people, capture, keyFor(JSON.stringify(['edit', editing.id, editing.version, people, capture])))
      setNotice('Identificación corregida. Se revisó el cruce con el tareo.')
      setEditing(null); setPeople([]); setCapture(''); operation.current = null; setReload(n => n + 1)
    } catch (e) { setError(errorText(e)) }
    finally { setBusy(false) }
  }
  async function retry(photo: InboxPhoto) {
    setBusy(true); setError(null)
    try { await retryPhoto(photo.id); setReload(n => n + 1) }
    catch (e) { setError(errorText(e)) }
    finally { setBusy(false) }
  }
  const visible = photos.filter(p => filter === 'all' || p.estado === filter)
  const selectable = visible.filter(p => p.almacenada && p.estado !== 'RETIRADA' && !p.foto_publicada_id)
  const ready = selectedPhotos.filter(p => p.estado === 'LISTA' && !p.revisar_pendiente)
  const directory = [...(roster?.personal || [])]
  for (const person of editing?.personal || []) if (!directory.some(p => p.id === person.id)) directory.push({ ...person, codigo_trabajador: null, linea: null, puesto_principal: null, puestos_secundarios: [] })
  const workers = directory.filter(p => `${p.nombre} ${p.codigo_trabajador || ''}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
  return <div className="photo-inbox">
    <header className="photo-inbox__header"><div><h1 className="page-title">Fotografías de planta</h1><p>{moduleDescription('/labor/photos')}</p></div>
      <label className="photo-inbox__date">Mes<input type="month" value={month} disabled={busy || uploads.length > 0} onInput={e => chooseDate(e.currentTarget.value + '-01')} onChange={e => chooseDate(e.target.value + '-01')} /></label></header>
    {notice && <p className="photo-inbox__notice" role="status">{notice}</p>}
    {error && <p className="photo-inbox__error" role="alert">{error}</p>}
    {loadError && <ErrorState message={loadError.message} retry={() => setReload(n => n + 1)} />}
    <nav className="photo-inbox__days" aria-label="Días del mes"><label className="photo-inbox__date">Día de la carpeta<input type="date" value={date} disabled={busy || uploads.length > 0} onInput={e => chooseDate(e.currentTarget.value)} onChange={e => chooseDate(e.target.value)} /></label>
      <div className="photo-inbox__day-links">{days.map(day => <button className="photo-inbox__day" key={day.fecha} aria-pressed={date === day.fecha} disabled={busy || uploads.length > 0} onClick={() => chooseDate(day.fecha)}><strong>{readable.format(new Date(day.fecha + 'T12:00:00Z'))}</strong><span>{photoCount(day.total)} · {day.publicadas} publicadas</span></button>)}</div></nav>
    {roster && <PhotoDayContext date={date} roster={roster} reload={reload} />}
    {canManage && <section className="photo-inbox__upload" aria-labelledby="upload-title"><div><h2 id="upload-title">Subir fotos del día</h2><p>Carpeta del {date.split('-').reverse().join('/')}. Sube juntas las fotos de todas las OT, aunque aún no tengan tareo.</p><small>JPG, PNG o WEBP · Hasta 12 MB y 13 megapíxeles por foto · 50 archivos por carga.</small></div>
      <div><label className="sr-only" htmlFor="photo-files">Fotografías del día</label><input ref={fileInput} id="photo-files" type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => { const files = Array.from(e.target.files || []); if (files.length > 50) { setError('Selecciona hasta 50 fotos por carga.'); e.target.value = ''; return }; setUploads(files.map(file => ({ file, key: crypto.randomUUID(), done: false }))); setError(null) }} />
        {uploads.length > 0 && <div className="photo-inbox__upload-actions"><button className="button button--primary" disabled={busy} onClick={uploadAll}>{busy ? progress : uploads.some(p => p.done || p.error) ? 'Reintentar pendientes' : `Subir ${photoCount(uploads.length)}`}</button><button className="button button--secondary" disabled={busy} onClick={() => { setUploads([]); if (fileInput.current) fileInput.current.value = '' }}>Cancelar carga</button></div>}
        {uploads.some(p => p.error) && <ul className="photo-inbox__upload-errors">{uploads.filter(p => p.error).map(p => <li key={p.key}>{p.file.name}: {p.error}</li>)}</ul>}</div></section>}
    {loading && !roster ? <LoadingState /> : <div className={`photo-inbox__layout ${!canManage ? 'is-readonly' : ''}`}>
      <section className="photo-inbox__list" aria-label="Galería del día" aria-busy={loading}><header><h2>{readable.format(new Date(date + 'T12:00:00Z'))} · {photoCount(total)}</h2><button className="button button--secondary" disabled={busy || loading} onClick={() => setReload(n => n + 1)}>Actualizar</button></header>
        <div className="photo-inbox__toolbar"><label>Mostrar<select value={filter} disabled={busy} onChange={e => { setFilter(e.target.value); setReview(null) }}><option value="all">Todas las fotos</option>{['IDENTIFICAR','LISTA','PENDIENTE','REVISAR','PUBLICADA','REINTENTAR','ALMACENAMIENTO','RETIRADA'].map(state => <option key={state} value={state}>{states[state]}</option>)}</select></label>
          {canManage && <button className="button button--secondary" disabled={busy || !selectable.length} onClick={() => { setSelected(selectable.every(p => selected.includes(p.id)) ? [] : selectable.map(p => p.id)); setReview(null); setEditing(null) }}>{selectable.length > 0 && selectable.every(p => selected.includes(p.id)) ? 'Quitar selección' : 'Seleccionar esta página'}</button>}</div>
        {canManage && selectedPhotos.length > 0 && <button className="button button--secondary photo-inbox__selection-jump" disabled={busy} onClick={() => identifyRef.current?.scrollIntoView({ block: 'start' })}>Identificar {photoCount(selectedPhotos.length)} {selectedPhotos.length === 1 ? 'seleccionada' : 'seleccionadas'}</button>}
        <p className="photo-inbox__rule">Selecciona varias fotos de una misma persona o equipo. Sólo se enviarán si todos coinciden en OT y proceso.</p>
        {!visible.length && !loading && !loadError && <p className="photo-inbox__empty">{photos.length ? 'No hay fotos con este estado en esta página.' : 'Todavía no hay fotos en este día. Puedes subirlas todas juntas y después identificar a las personas.'}</p>}
        <div className="photo-inbox__gallery">{visible.map(photo => <article className={`photo-inbox__tile ${selected.includes(photo.id) ? 'is-selected' : ''}`} key={photo.id}>
          <div className="photo-inbox__image">{photo.miniatura_url ? <img src={photo.miniatura_url} alt={`Vista previa de ${photo.nombre}`} loading="lazy" /> : <span>Sin imagen</span>}
            {canManage && photo.almacenada && photo.estado !== 'RETIRADA' && !photo.foto_publicada_id && <label className="photo-inbox__select"><input type="checkbox" aria-label={`Seleccionar ${photo.nombre}`} checked={selected.includes(photo.id)} disabled={busy} onChange={e => { setSelected(prev => e.target.checked ? [...prev, photo.id] : prev.filter(id => id !== photo.id)); setReview(null); setEditing(null) }} /></label>}</div>
          <div className="photo-inbox__tile-head"><h3>{photo.nombre}</h3><span className={`photo-inbox__state is-${photo.estado.toLowerCase()}`}>{states[photo.estado] || photo.estado}</span></div>
          <p>{photo.captura ? `${clock.format(new Date(photo.captura))} · Hora ${photo.origen_captura === 'manual' ? 'confirmada' : 'de captura'}` : 'Hora sin confirmar'}</p><p>{photo.personal.map(p => p.nombre).join(', ') || 'Personas sin identificar'}</p>
          {photo.ot && <p className="photo-inbox__destination">{photo.ot} · {photo.proceso}{photo.estructuras?.map((row) => <span className="photo-inbox__scope" key={row.id}>{row.codigo} · {row.site || 'Site pendiente'} · Sub-OT: {row.sub_ot || 'Sin Sub-OT'} · Tipo: {row.tipo || 'Pendiente'}</span>)}<br />{photo.packing_list_nombre ? `Lote: ${photo.packing_list_nombre}` : photo.estructuras?.length ? 'Alcance identificado; PL pendiente' : 'Estructura y lote sin identificar en el tareo'}</p>}<p className="photo-inbox__reason">{photo.motivo}</p>
          {canManage && photo.almacenada && photo.estado !== 'RETIRADA' && <div className="photo-inbox__actions"><button disabled={busy} onClick={() => { setEditing(photo); setPeople(photo.personal.map(p => p.id)); setCapture(localCapture(photo.captura)); setReview(null); setError(null); operation.current = null; identifyRef.current?.scrollIntoView({ block: 'nearest' }) }}>Corregir datos</button>{photo.estado !== 'PUBLICADA' && <button disabled={busy} onClick={() => retry(photo)}>Revisar cruce</button>}</div>}</article>)}</div>
        {(offset > 0 || next !== null) && <div className="photo-inbox__pagination"><button className="button button--secondary" disabled={busy || offset === 0} onClick={() => { setOffset(Math.max(0, offset - 200)); setSelected([]) }}>Anterior</button><span>{offset + 1}–{offset + photos.length} de {total}</span><button className="button button--secondary" disabled={busy || next === null} onClick={() => { setOffset(next!); setSelected([]) }}>Siguiente</button></div>}
      </section>
      {canManage && <aside className="photo-inbox__identify" ref={identifyRef} aria-label="Identificar selección"><h2>{editing ? 'Corregir fotografía' : 'Identificar personas'}</h2><p>{editing ? editing.nombre : selectedPhotos.length ? `${photoCount(selectedPhotos.length)} ${selectedPhotos.length === 1 ? 'seleccionada. Asigna las personas que aparecen en ella.' : 'seleccionadas. Asigna las personas que aparecen en todas ellas.'}` : 'Selecciona las fotos de una persona o equipo en la galería.'}</p>
        <fieldset disabled={busy}><legend className="sr-only">Personas en las fotografías</legend><label className="sr-only" htmlFor="photo-people-search">Buscar trabajador</label><input id="photo-people-search" type="search" placeholder="Buscar por nombre o código" value={search} onChange={e => setSearch(e.target.value)} /><div className="photo-inbox__people" role="group" aria-label="Personas en las fotos">{workers.map(p => <label key={p.id}><input type="checkbox" checked={people.includes(p.id)} onChange={e => setPeople(prev => e.target.checked ? [...prev, p.id] : prev.filter(id => id !== p.id))} /><span>{p.nombre}<small>{p.codigo_trabajador || 'Sin código'}</small></span></label>)}{!workers.length && <p>No hay trabajadores con ese nombre.</p>}</div><small>{people.length} {people.length === 1 ? 'persona seleccionada' : 'personas seleccionadas'} · La asignación reemplaza la identificación anterior.</small>
          {editing ? <><label>Fecha y hora de la foto<input type="datetime-local" step="1" value={capture} onInput={e => setCapture(e.currentTarget.value)} onChange={e => setCapture(e.target.value)} /></label><small>Hora de Perú. Confirma la hora real de captura; el día de carpeta se conserva.</small><button className="button button--primary" disabled={!people.length || !capture} onClick={saveCorrection}>Guardar corrección</button><button className="button button--secondary" onClick={() => { setEditing(null); setPeople([]); operation.current = null }}>Cancelar corrección</button></> : <><button className="button button--primary" disabled={!people.length || !selectedPhotos.length || loading} onClick={identify}>{busy ? 'Guardando…' : 'Asignar personas a selección'}</button><button className="button button--secondary" disabled={!ready.length || loading} onClick={() => { setReview(ready); operation.current = null; reviewRef.current?.scrollIntoView({ block: 'nearest' }) }}>Revisar envío · {ready.length} {ready.length === 1 ? 'lista' : 'listas'}</button><small>La identificación propone el destino; no publica ni mueve las fotos.</small></>}
        </fieldset></aside>}
    </div>}
    {review && <section className="photo-inbox__review" ref={reviewRef} aria-labelledby="review-title"><h2 id="review-title">Revisar envío a las OT</h2><p>{photoCount(review.length)} {review.length === 1 ? 'lista' : 'listas'}. {selectedPhotos.length - review.length} seleccionadas quedarán pendientes. Se moverá el mismo archivo a Fotografías de su OT; seguirá visible en este día.</p><div className="photo-inbox__review-scroll"><table><thead><tr><th>Foto</th><th>Personas</th><th>OT</th><th>Proceso</th></tr></thead><tbody>{review.map(photo => <tr key={photo.id}><td>{photo.nombre}</td><td>{photo.personal.map(p => p.nombre).join(', ')}</td><td>{photo.ot}</td><td>{photo.proceso}</td></tr>)}</tbody></table></div><div className="photo-inbox__upload-actions"><button className="button button--primary" disabled={busy} onClick={send}>{busy ? 'Enviando…' : `Enviar ${photoCount(review.length)} a las OT`}</button><button className="button button--secondary" disabled={busy} onClick={() => setReview(null)}>Volver a la selección</button></div></section>}
  </div>
}
