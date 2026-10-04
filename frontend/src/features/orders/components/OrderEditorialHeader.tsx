import { useEffect, useRef, useState, type CSSProperties, type ChangeEvent } from 'react'
import type { OrderHeaderPresentation } from '../OrderWorkspacePage'
import { Icon } from '../../../shared/ui/Icon'
import { Modal } from '../../../shared/ui/Modal'
import { ProgressBar } from '../../../shared/ui/ProgressBar'
import { StatusBadge } from '../../../shared/ui/StatusBadge'
import fabricationPhoto from '../media/editorial-fabricacion.webp'
import '../editorialHeader.css'

export type HeaderCover = { src: string | null; name: string; x: number; y: number; zoom: number; illustrative: boolean }
export const DEFAULT_HEADER_COVER: HeaderCover = { src: fabricationPhoto, name: 'Visual conceptual de fabricación', x: 50, y: 50, zoom: 100, illustrative: true }
export type HeaderCoverController = { photo: HeaderCover; notice: string; save: (photo: HeaderCover) => void | Promise<void>; demo?: boolean }
function photoStyle(photo: HeaderCover): CSSProperties {
  return { objectPosition: `${photo.x}% ${photo.y}%`, transform: `scale(${photo.zoom / 100})`, transformOrigin: `${photo.x}% ${photo.y}%` }
}

function CoverImage({ photo, onError, compact = false }: { photo: HeaderCover; onError?: () => void; compact?: boolean }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => { setFailed(false) }, [photo.src])
  if (!photo.src || failed) return <div className={`editorial-cover__empty ${compact ? 'is-compact' : ''}`} ><Icon name="image" size={32} /><strong>{failed ? 'No se pudo mostrar la foto' : compact ? 'Sin foto de cabecera' : 'Esta OT aún no tiene foto de cabecera'}</strong><span>{failed ? 'El administrador puede elegir otra imagen.' : 'La información de la orden sigue disponible.'}</span></div>
  return <img src={photo.src} alt={photo.illustrative ? 'Visual conceptual de fabricación: piezas de acero en un taller' : `Foto de cabecera de la OT: ${photo.name}`} style={photoStyle(photo)} onError={() => { setFailed(true); onError?.() }} />
}

function day(value: string | null) {
  if (!value) return null
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(parsed.getTime()) ? null : new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(parsed)
}

export function EditorialHeader({ data, cover, canEditPhoto }: { data: OrderHeaderPresentation; cover: HeaderCoverController; canEditPhoto: boolean }) {
  const [editing, setEditing] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [aspect, setAspect] = useState(7 / 4)
  const trigger = useRef<HTMLButtonElement>(null)
  const figure = useRef<HTMLElement>(null)
  return <header className="header-concept header-concept--E">
    <div className="editorial-header__story">
      <div className="editorial-header__copy">
        <p className="editorial-header__identity"><strong id="order-title">OT {data.number}</strong><span title={data.client}>{data.client}</span></p>
        <h1 title={data.description}><span className="editorial-header__sr-only">{`OT ${data.number}. `}</span>{data.description}</h1>
        <div className="editorial-header__context"><StatusBadge status={data.status} /><span className="editorial-header__destination"><Icon name="location" />{data.delivery || 'Lugar de entrega por definir'}</span></div>
        <div className="header-concept__actions">{data.actions}</div>
      </div>
      <figure ref={figure} className="editorial-cover">
        <CoverImage compact photo={cover.photo} />
        {cover.photo.src && <figcaption>{cover.photo.illustrative ? <>Visual conceptual<span className="editorial-cover__caption-detail"> de fabricación</span></> : <>Foto de cabecera<span className="editorial-cover__caption-detail"> de la OT</span></>}</figcaption>}
        {canEditPhoto && <button type="button" ref={trigger} aria-label={cover.photo.src ? 'Cambiar foto' : 'Elegir foto'} className="editorial-cover__change" onClick={() => { const box = figure.current?.getBoundingClientRect(); if (box?.height) setAspect(box.width / box.height); setEditing(true) }}><Icon name="image" /><span>{cover.photo.src ? 'Cambiar foto' : 'Elegir foto'}</span></button>}
      </figure>
    </div>
    <div className="editorial-header__tracking"><div><span>Avance general</span><strong>{data.progress.toFixed(1)}%</strong><ProgressBar value={data.progress} label="Avance general" showLabel={false} /></div><button type="button" className="editorial-header__disclosure" aria-label={detailsOpen ? 'Ocultar datos de la OT' : 'Ver datos de la OT'} aria-expanded={detailsOpen} aria-controls="editorial-order-details" onClick={() => setDetailsOpen(open => !open)}>Datos de la OT<Icon name="chevronDown" /></button></div>
    <div id="editorial-order-details" className={`editorial-header__extra ${detailsOpen ? 'is-open' : ''}`} aria-hidden={!detailsOpen} inert={!detailsOpen}>
      <div className="editorial-header__extra-clip"><section className="editorial-header__details" aria-label="Datos ampliados de la OT">
        <p className="editorial-header__description">{data.description}</p>
        <dl className="editorial-header__counts"><div><dt>Cantidad documental</dt><dd>{data.documentQuantity ?? '—'}</dd></div><div><dt>Lugar de entrega</dt><dd>{data.delivery || 'Por definir'}</dd></div><div><dt>Elementos completados</dt><dd>{data.completed}<span> / {data.total}</span></dd></div><div><dt>Lotes</dt><dd>{data.lots ?? '—'}</dd></div><div><dt>Personal asignado</dt><dd>{data.personnel ?? '—'}</dd></div></dl>
        <dl className="editorial-header__dates" aria-label="Fechas de la OT">{data.dates?.map(entry => <div key={entry.label}><dt title={entry.source}>{entry.label}</dt><dd className={day(entry.value) ? '' : 'is-pending'}>{day(entry.value) || 'Por definir'}</dd></div>)}</dl>
      </section></div>
    </div>
    <p className="editorial-header__notice" role="status">{cover.notice}</p>
    {editing && canEditPhoto && <CoverEditor photo={cover.photo} aspect={aspect} number={data.number} returnFocus={trigger.current} onClose={() => setEditing(false)} demo={cover.demo} onSave={async value => { await cover.save(value); setEditing(false) }} />}
  </header>
}

export function CoverEditor({ photo, number, aspect = 7 / 4, returnFocus, onClose, onSave, demo = false }: { photo: HeaderCover; number: string; aspect?: number; returnFocus?: HTMLElement | null; onClose: () => void; onSave: (photo: HeaderCover) => void | Promise<void>; demo?: boolean }) {
  const [draft, setDraft] = useState({ ...photo })
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const [broken, setBroken] = useState(false)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const alive = useRef(true)
  const readVersion = useRef(0)
  const reader = useRef<FileReader | null>(null)
  useEffect(() => { alive.current = true; return () => { alive.current = false; reader.current?.abort() } }, [])
  function replace(next: HeaderCover) { readVersion.current += 1; reader.current?.abort(); setReading(false); setBroken(false); setError(''); setDraft({ ...next }) }
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Elige una imagen JPG, PNG o WebP.'); return }
    if (file.size > 2 * 1024 * 1024) { setError('La imagen supera 2 MB. Elige una versión más pequeña.'); return }
    readVersion.current += 1
    const version = readVersion.current
    reader.current?.abort()
    const nextReader = new FileReader(); reader.current = nextReader
    setReading(true); setError('')
    nextReader.onerror = () => { if (alive.current && version === readVersion.current) { setReading(false); setError('No se pudo leer la imagen. Vuelve a elegir el archivo.') } }
    nextReader.onload = () => {
      if (!alive.current || version !== readVersion.current) return
      const src = String(nextReader.result)
      const image = new Image()
      image.onerror = () => { if (alive.current && version === readVersion.current) { setReading(false); setError('El archivo no contiene una imagen válida. Elige otra foto.') } }
      image.onload = () => { if (alive.current && version === readVersion.current) { setReading(false); setBroken(false); setDraft({ src, name: file.name, x: 50, y: 50, zoom: 100, illustrative: false }) } }
      image.src = src
    }
    nextReader.readAsDataURL(file)
  }
  async function save() {
    if (savingRef.current || reading || broken) return
    savingRef.current = true; setSaving(true); setError('')
    try { await onSave({ ...draft }) }
    catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : 'No se pudo guardar la foto. Vuelve a intentar.') }
    finally { savingRef.current = false; if (alive.current) setSaving(false) }
  }
  return <Modal busy={saving} onClose={onClose} returnFocus={returnFocus} labelledBy="cover-editor-title" dialogClassName="cover-editor">
    <header className="cover-editor__header"><div><h2 id="cover-editor-title">Foto de cabecera</h2><p>OT {number} · {demo ? 'Propuesta para administradores' : 'Administración de cabecera'}</p></div><button type="button" className="button button--secondary" disabled={saving} aria-label="Cerrar editor de foto" onClick={onClose}><Icon name="close" /></button></header>
    <div className="cover-editor__body">
      <div className="cover-editor__preview" style={{ aspectRatio: aspect, '--cover-aspect': aspect } as CSSProperties}><CoverImage photo={draft} onError={() => setBroken(true)} /><span>Vista previa del encuadre</span></div>
      <div className="cover-editor__settings">
        <label className="cover-editor__file"><Icon name="image" /><span>Elegir imagen de mi equipo<small>JPG, PNG o WebP · Hasta 2 MB</small></span><input type="file" disabled={saving} accept="image/jpeg,image/png,image/webp" aria-label="Elegir imagen de mi equipo" onChange={upload} /></label>
        <p className="cover-editor__filename">{reading ? 'Preparando imagen…' : draft.src ? draft.name : 'Sin fotografía seleccionada'}</p>
        <fieldset disabled={!draft.src || reading || broken || saving}><legend>Ajustar encuadre</legend>{([
          ['x', 'Posición horizontal', 0, 100], ['y', 'Posición vertical', 0, 100], ['zoom', 'Acercamiento', 100, 160],
        ] as const).map(([key, label, min, max]) => <label className="cover-editor__range" key={key}><span>{label}<output>{draft[key]}%</output></span><input aria-label={label} type="range" min={min} max={max} value={draft[key]} onChange={event => setDraft(current => ({ ...current, [key]: Number(event.target.value) }))} /></label>)}</fieldset>
        <div className="cover-editor__tools"><button type="button" className="button button--secondary" disabled={!draft.src || reading || saving} onClick={() => setDraft(current => ({ ...current, x: 50, y: 50, zoom: 100 }))}><Icon name="refresh" />Centrar</button><button type="button" className="button button--secondary" disabled={saving} onClick={() => replace({ src: null, name: '', x: 50, y: 50, zoom: 100, illustrative: false })}>Quitar foto</button><button type="button" className="button button--secondary" disabled={saving} onClick={() => replace(DEFAULT_HEADER_COVER)}>{demo ? 'Usar ejemplo' : 'Usar visual conceptual'}</button></div>
        {error && <p className="cover-editor__error" role="alert">{error}</p>}
        <p className="cover-editor__hint">{demo ? 'La foto identifica esta OT. En la demostración, se guarda solo en este navegador; los demás roles pueden verla.' : 'La foto y el encuadre se guardan para esta OT. Las personas con permiso para ver fotografías podrán consultarla.'}</p>
      </div>
    </div>
    <footer className="cover-editor__footer"><button type="button" className="button button--secondary" disabled={saving} onClick={onClose}>Cancelar</button><button type="button" className="button button--primary" disabled={reading || broken || saving} aria-busy={saving} onClick={save}><Icon name="check" />{saving ? 'Guardando…' : demo ? 'Guardar foto en demo' : 'Guardar foto'}</button></footer>
  </Modal>
}
