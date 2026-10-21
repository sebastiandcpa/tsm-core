import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../../shared/ui/Icon'
import type { OtPhoto } from './api'
import type { useWrittenReportDraft } from './useWrittenReportDraft'
import { PhotoEditor } from './components/PhotoEditor'
import { ReportPhotoPreview } from './components/ReportPhotoPreview'
import { NO_EDIT } from './photoEditing'
import './photoReportStudio.css'

type Draft = ReturnType<typeof useWrittenReportDraft>

export function ProgressPhotoEditor({ draft, cropBottom = 0 }: { draft: Draft; cropBottom?: number }) {
  const { report, setReport } = draft
  const [activeId, setActiveId] = useState(report.photos[0]?.id || '')
  const [library, setLibrary] = useState(report.photos.length === 0)
  const [replacingId, setReplacingId] = useState<string | undefined>()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const previewTrigger = useRef<HTMLButtonElement | null>(null)
  const preview = report.photos.find(item => item.id === previewId)
  const editTrigger = useRef<HTMLButtonElement | null>(null)
  const editing = report.photos.find(item => item.id === editingId)
  function closeEditor() { setEditingId(null); editTrigger.current?.focus() }
  const photo = report.photos.find((p) => p.id === activeId) || report.photos[0]
  const index = photo ? report.photos.indexOf(photo) : -1
  const localCount = report.photos.filter((p) => p.id.startsWith('local_')).length
  const replacing = report.photos.find((p) => p.id === replacingId)
  const uploadFull = replacing ? localCount - (replacing.id.startsWith('local_') ? 1 : 0) >= 4 : localCount >= 4 || report.photos.length >= 40

  function choose(item: OtPhoto) {
    if (replacing) {
      draft.replacePhoto(replacing.id, item)
      setActiveId(item.id)
      setReplacingId(undefined)
      setLibrary(false)
    } else {
      if (!report.photos.some((p) => p.id === item.id)) setActiveId(item.id)
      draft.togglePhoto(item)
    }
  }
  function closeLibrary() { setLibrary(false); setReplacingId(undefined) }

  if (library) return <section className="written-section written-photo-library" aria-label="Elegir fotografías">
    <div className="written-section-heading"><h2>{replacing ? 'Cambiar fotografía' : 'Agregar fotografías'}</h2><button type="button" className="button button--secondary" onClick={closeLibrary}>{replacing ? 'Cancelar cambio' : 'Listo'}</button></div>
    <p>{replacing ? 'Elige otra imagen. El título y la explicación se conservarán.' : `Selecciona las fotos de la OT. ${report.photos.length} de 40 seleccionadas.`}</p>
    <div className="written-library-tools"><strong>Fotos de la OT</strong><button type="button" className="studio-link" disabled={draft.loadingPhotos} onClick={draft.reloadPhotos}>{draft.photoError ? 'Reintentar' : 'Actualizar'}</button></div>
    {draft.loadingPhotos && <p role="status">Consultando las fotografías…</p>}
    {draft.photoError && <p className="written-notice" role="alert">{draft.photoError}</p>}
    {!draft.loadingPhotos && !draft.photoError && !draft.gallery.length && <p>Esta OT no tiene fotos disponibles. Puedes agregar fotos de tu equipo.</p>}
    <div className="written-photo-grid">{draft.gallery.map((item) => {
      const selected = report.photos.some((p) => p.id === item.id)
      const unavailable = replacing ? selected && item.id !== replacing.id : !selected && report.photos.length >= 40
      return <button type="button" key={item.id} aria-pressed={selected} aria-label={item.nombre} disabled={unavailable} className={`written-photo-choice ${selected ? 'is-selected' : ''}`} onClick={() => choose(item)}>
        {item.thumbnail ? <img src={item.thumbnail} alt="" loading="lazy" /> : <Icon name="reports" />}
        <span>{selected && <Icon name="check" />}{item.nombre}</span>
      </button>
    })}</div>
    <div className="written-upload"><label className="written-field"><span>{replacing ? 'Reemplazar con una foto del equipo' : 'Agregar fotos del equipo'}</span>
      <input type="file" multiple={!replacing} accept="image/jpeg,image/png,image/webp" disabled={uploadFull} onChange={(event) => {
        const files = event.target.files
        if (!files) return
        const upload = draft.addLocal(files, replacing?.id)
        event.target.value = ''
        void upload.then((id) => { if (id) { setActiveId(id); closeLibrary() } })
      }} />
    </label><p>JPEG, PNG o WEBP · Hasta 4 fotos del equipo · 12 MB por archivo.</p></div>
  </section>

  return <section className="written-section" aria-label="Detalle de las fotos">
    <div className="written-section-heading"><h2>Fotos y explicación <span>{report.photos.length} / 40</span></h2><button type="button" className="button button--secondary" onClick={() => { setReplacingId(undefined); setLibrary(true) }}><Icon name="add" /> Agregar fotos</button></div>
    {!photo ? <p>Agrega fotos de la OT o del equipo para comenzar.</p> : <>
      <label className="written-field"><span>Foto a editar</span><select aria-label="Foto a editar" value={photo.id} onChange={(event) => setActiveId(event.target.value)}>
        {report.photos.map((item, i) => <option key={item.id} value={item.id}>{String(i + 1).padStart(2, '0')} · {item.title || item.name || 'Sin título'}</option>)}
      </select></label>
      <div className="written-photo-detail__top written-photo-current">
        {draft.sourceOf(photo) ? <button type="button" className="written-photo-current__preview" aria-label={`Ampliar ${photo.name || `foto ${index + 1}`}`} onClick={event => { previewTrigger.current = event.currentTarget; setPreviewId(photo.id) }}><img src={draft.sourceOf(photo)} alt="" /></button> : <p>Vista no disponible. Actualiza las fotos de la OT.</p>}
        <div><small>{photo.name}</small><div className="written-photo-current__actions">
          <button type="button" className="studio-link" disabled={!draft.originalSourceOf(photo) && !draft.sourceOf(photo)} onClick={event => { previewTrigger.current = event.currentTarget; setPreviewId(photo.id) }}>Ampliar foto</button>
          <button type="button" className="studio-link" disabled={!draft.originalSourceOf(photo)} onClick={event => { editTrigger.current = event.currentTarget; setEditingId(photo.id) }}>Recortar / girar</button>
          <button type="button" className="studio-link" onClick={() => { setReplacingId(photo.id); setLibrary(true) }}>Cambiar foto</button>
          {photo.editedDataUri && <button type="button" className="studio-link" onClick={() => draft.restorePhoto(photo.id)}>Restaurar foto original</button>}
        </div></div>
      </div>
      <label className="written-field"><span>Título de la foto {index + 1}</span><input maxLength={150} value={photo.title} placeholder="Ej. Bridas para unión de tramos" onChange={(event) => setReport((current) => ({ ...current, photos: current.photos.map((p) => p.id === photo.id ? { ...p, title: event.target.value } : p) }))} /></label>
      <label className="written-field"><span>Descripción de la foto {index + 1}</span><textarea rows={3} maxLength={600} value={photo.description} placeholder="Explica para qué sirve el material o qué trabajo se realiza…" onChange={(event) => setReport((current) => ({ ...current, photos: current.photos.map((p) => p.id === photo.id ? { ...p, description: event.target.value } : p) }))} /></label>
      <div className="written-row-actions"><button type="button" className="button button--secondary" disabled={index === 0} aria-label={`Subir foto ${index + 1}`} onClick={() => draft.movePhoto(photo.id, -1)}>Subir</button><button type="button" className="button button--secondary" disabled={index === report.photos.length - 1} aria-label={`Bajar foto ${index + 1}`} onClick={() => draft.movePhoto(photo.id, 1)}>Bajar</button><button type="button" className="studio-link" aria-label={`Quitar foto ${index + 1}`} onClick={() => setReport((current) => ({ ...current, photos: current.photos.filter((p) => p.id !== photo.id) }))}>Quitar foto</button></div>
    </>}
    {editing && createPortal(<PhotoEditor key={editing.id} photo={{ id: editing.id, name: editing.name || editing.title || 'Fotografía', source: draft.originalSourceOf(editing), remote: !editing.dataUri }} edit={editing.edit || (cropBottom ? { rotation: 0, crop: { x: 0, y: 0, width: 1, height: 1 - cropBottom / 100 } } : NO_EDIT)} onCancel={closeEditor} onApply={(edit, dataUri) => { draft.applyPhotoEdit(editing.id, edit, dataUri); closeEditor() }} />, document.body)}
    {preview && createPortal(<ReportPhotoPreview key={preview.id} source={preview.editedDataUri || draft.originalSourceOf(preview) || draft.sourceOf(preview)} name={preview.title || preview.name || 'Fotografía'} returnFocus={previewTrigger.current} onClose={() => setPreviewId(null)} />, document.body)}
  </section>
}

export function ProductionActivitiesEditor({ draft, labels }: { draft: Draft; labels?: { heading: string; item: string; detail: string; status: string } }) {
  const { report, setReport } = draft
  const [selected, setSelected] = useState(0)
  const index = Math.min(selected, Math.max(0, report.activities.length - 1))
  const row = report.activities[index]
  return <section className="written-section" aria-label={labels?.heading || 'Trabajos realizados'}>
    <div className="written-section-heading"><h2>{labels?.heading || 'Trabajos realizados'} <span>{report.activities.length} / 40</span></h2><button type="button" className="button button--secondary" disabled={report.activities.length >= 40} onClick={() => {
      setSelected(report.activities.length)
      setReport((current) => current.activities.length >= 40 ? current : { ...current, activities: [...current.activities, { item: '', detail: '', status: '' }] })
    }}><Icon name="add" /> {labels ? 'Agregar registro' : 'Agregar trabajo'}</button></div>
    {!row ? <p>{labels ? 'Agrega una referencia para completar el detalle del informe.' : 'Agrega un trabajo para explicar qué se avanzó y en qué estado quedó.'}</p> : <>
      <label className="written-field"><span>{labels ? 'Registro a editar' : 'Trabajo a editar'}</span><select value={index} onChange={(event) => setSelected(Number(event.target.value))}>
        {report.activities.map((item, i) => <option key={i} value={i}>{String(i + 1).padStart(2, '0')} · {item.item || 'Sin nombre'}</option>)}
      </select></label>
      {(['item', 'detail', 'status'] as const).map((key) => {
        const change = (value: string) => setReport((current) => ({ ...current, activities: current.activities.map((item, i) => i === index ? { ...item, [key]: value } : item) }))
        return <label className="written-field" key={key}><span>{labels?.[key] || (key === 'item' ? 'Trabajo / componente' : key === 'detail' ? 'Qué se avanzó' : 'Estado')} {index + 1}</span>
          {key === 'detail' ? <textarea rows={3} value={row[key]} maxLength={1000} onChange={(event) => change(event.target.value)} /> : <input value={row[key]} maxLength={key === 'item' ? 150 : 100} placeholder={key === 'status' ? 'Ej. En proceso' : ''} onChange={(event) => change(event.target.value)} />}
        </label>
      })}
      <button type="button" className="studio-link" onClick={() => {
        setReport((current) => ({ ...current, activities: current.activities.filter((_, i) => i !== index) }))
        setSelected(Math.max(0, index - 1))
      }}>{labels ? 'Quitar registro' : 'Quitar trabajo'} {index + 1}</button>
    </>}
  </section>
}
