import { useEffect, useId, useRef, useState } from 'react'
import { MAX_REPORT_IMAGES, type OtPhoto } from '../api'
import { MAX_LOCAL_PHOTOS, NO_EDIT } from '../photoEditing'
import type { PhotoReportDraft } from '../usePhotoReportDraft'
import { PhotoEditor } from './PhotoEditor'
import { Icon } from '../../../shared/ui/Icon'
import { useTablistKeys } from '../../../shared/ui/useTablistKeys'
import { ApiErrorNotice, ApiErrorState, EmptyState, LoadingState } from '../../../shared/ui/PageState'

const FOCUSABLE = [
  'button:not([disabled])',
  'input:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/**
 * Las fotografías de la OT para el proceso que se está documentando.
 *
 * Una fotografía pertenece a un solo proceso y su número dice en qué orden
 * saldrá en el reporte. Las pestañas permiten pasar de un proceso a otro sin
 * volver a la hoja. Sólo se leen miniaturas: los originales los pide el
 * servidor, y sólo de las fotografías elegidas.
 */
export function PhotoPicker({
  draft,
  orderNumber,
  returnFocus,
  onClose,
}: {
  draft: PhotoReportDraft
  orderNumber: string
  returnFocus?: HTMLElement | null
  onClose: () => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const tablistKeys = useTablistKeys()
  const [renaming, setRenaming] = useState<string | null>(null)
  // El foco se fija al abrir y se devuelve al cerrar, no en cada redibujo de
  // la hoja: si no, escribir en ella o marcar una foto le quitaba el foco.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const returnFocusRef = useRef(returnFocus)
  const {
    active, processes, gallery, ownerByPhoto, atLimit, derivatives, brokenThumbnails, selectedCount,
    loading, error, formError, notice, reloading, localPhotos, editorTarget,
  } = draft

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.focus()

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !dialog.current) return
      const items = Array.from(dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (!dialog.current.contains(document.activeElement)) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = previousOverflow
      returnFocusRef.current?.focus({ preventScroll: true })
    }
  }, [])

  function photoCard(photo: OtPhoto) {
    const owner = ownerByPhoto.get(photo.id)
    const mine = owner?.key === active.key
    const position = mine ? active.photos.indexOf(photo.id) + 1 : 0
    const takenElsewhere = Boolean(owner) && !mine
    const thumbnailFailed = brokenThumbnails.includes(photo.id)
    const source = draft.displayOf(photo)
    const isLocal = photo.id.startsWith('local_')
    const edited = Boolean(derivatives[photo.id])
    return <li key={photo.id} className="report-photo-cell">
      <button
        type="button"
        className={`report-photo ${mine ? 'is-selected' : ''} ${takenElsewhere ? 'is-taken' : ''}`}
        onClick={() => draft.toggle(photo.id)}
        aria-pressed={mine}
        disabled={takenElsewhere || (!owner && atLimit)}
        title={takenElsewhere ? `${photo.nombre} · ya asignada a ${owner?.name}` : photo.nombre}
      >
        {source && !thumbnailFailed
          ? <img
              src={source}
              alt={photo.nombre}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => draft.setBrokenThumbnails((previous) => (
                previous.includes(photo.id) ? previous : [...previous, photo.id]
              ))}
            />
          : <span className="report-photo__placeholder" data-testid={`report-thumb-placeholder-${photo.id}`}>
              <Icon name="image" />
            </span>}
        {mine && <span className="report-photo__badge" aria-hidden="true">{position}</span>}
        {!mine && !takenElsewhere && <span className="report-photo__pick" aria-hidden="true"><Icon name="add" /></span>}
        {takenElsewhere && <span className="report-photo__owner">{owner?.name}</span>}
      </button>
      {(isLocal || edited) && (
        <span className="report-photo__tag">
          {isLocal ? (edited ? 'Del equipo · editada' : 'Del equipo') : 'Editada'}
        </span>
      )}
      {/* Editar no altera la selección ni el proceso abierto. */}
      <button
        type="button"
        className="icon-button report-photo__edit"
        onClick={() => draft.setEditing(photo.id)}
        aria-label={`Editar ${photo.nombre}`}
        title={`Editar ${photo.nombre}`}
      ><Icon name="edit" /></button>
    </li>
  }

  const activeCount = active.photos.length

  return <div className="workspace-modal" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose()
  }}>
    <div
      ref={dialog}
      className="workspace-modal__dialog photo-report-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="workspace-modal__header picker-head">
        <div className="picker-head__title">
          <p className="page-eyebrow">Fotos por proceso · OT {orderNumber}</p>
          <h2 id={titleId}>{active.name}</h2>
        </div>
        <div className="picker-head__actions">
          <span className="picker-head__count" role="status" aria-live="polite"><span>{selectedCount} / {MAX_REPORT_IMAGES}</span> fotos</span>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
            <Icon name="close" />
          </button>
        </div>
      </header>

      <div className="report-process-strip" role="tablist" aria-label="Procesos del reporte" onKeyDown={tablistKeys}>
        {processes.map((process) => (renaming === process.key
          ? <input
              type="text"
              key={process.key}
              className="report-process__input"
              defaultValue={process.name}
              autoFocus
              aria-label={`Nombre del proceso ${process.name}`}
              onBlur={(event) => { draft.renameProcess(process.key, event.target.value); setRenaming(null) }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
                if (event.key === 'Escape') { event.stopPropagation(); setRenaming(null) }
              }}
            />
          : <span key={process.key} className={`report-process ${process.key === active.key ? 'is-active' : ''}`}>
              <button
                type="button"
                role="tab"
                aria-selected={process.key === active.key}
                onClick={() => draft.setActiveKey(process.key)}
                onDoubleClick={() => setRenaming(process.key)}
              >
                {process.name}
                {process.photos.length > 0 && <em>{process.photos.length}</em>}
              </button>
              {processes.length > 1 && <button
                type="button"
                className="report-process__remove"
                aria-label={`Quitar ${process.name}`}
                onClick={() => draft.removeProcess(process.key)}
              ><Icon name="close" /></button>}
            </span>))}
        <button
          type="button"
          className="report-process__add"
          onClick={() => setRenaming(draft.addProcess())}
          aria-label="Añadir proceso"
        >
          <Icon name="add" /> Añadir proceso
        </button>
      </div>

      <div className="picker-toolbar">
        <p className="picker-toolbar__hint">
          Toca una foto para añadirla a <strong>{active.name}</strong>. El número es su orden en el reporte.
        </p>
        <div className="picker-toolbar__actions">
          <button type="button" className="button button--secondary" onClick={draft.reloadDrive} disabled={reloading}>
            <Icon name="refresh" /> {reloading ? 'Recargando…' : 'Recargar Drive'}
          </button>
          <button
            type="button"
            className="button button--secondary report-add-photo"
            onClick={() => fileInput.current?.click()}
            disabled={localPhotos.length >= MAX_LOCAL_PHOTOS}
            title={localPhotos.length >= MAX_LOCAL_PHOTOS ? `Máximo ${MAX_LOCAL_PHOTOS} fotografías del equipo` : undefined}
          >
            <Icon name="documentAdd" /> Agregar foto
          </button>
          <input
            ref={fileInput}
            type="file"
            className="sr-only"
            accept="image/jpeg,image/png,image/webp"
            multiple
            aria-label="Agregar fotografía del equipo"
            onChange={(event) => {
              void draft.addLocalPhotos(event.target.files)
              event.target.value = ''
            }}
          />
        </div>
      </div>

      <div className="workspace-modal__body report-body">
        {formError && <ApiErrorNotice error={formError} />}
        {notice && <p className="report-notice" role="status">{notice}</p>}
        {loading && <LoadingState label="Consultando fotografías de la OT" />}
        {!loading && error && <ApiErrorState error={error} retry={draft.reloadDrive} />}
        {!loading && !error && gallery.length === 0 && (
          <EmptyState title="Sin fotografías disponibles" message="La carpeta de Drive de esta OT no tiene fotografías. Puedes agregar fotos del equipo." />
        )}
        {!loading && !error && gallery.length > 0 && <ul className="report-photo-grid">{gallery.map(photoCard)}</ul>}
      </div>

      {editorTarget && (
        <PhotoEditor
          key={editorTarget.id}
          photo={editorTarget}
          edit={derivatives[editorTarget.id]?.edit || NO_EDIT}
          onCancel={() => draft.setEditing(null)}
          onApply={(edit, dataUri) => draft.applyEdit(editorTarget.id, edit, dataUri)}
        />
      )}

      <footer className="workspace-modal__footer picker-foot">
        <p className="picker-foot__summary">
          {activeCount === 0
            ? <>Sin fotos en {active.name}: no sale en el reporte.</>
            : <><strong>{activeCount === 1 ? '1 foto' : `${activeCount} fotos`}</strong> en {active.name}</>}
        </p>
        {activeCount > 0 && (
          <button type="button" className="button button--secondary" onClick={() => draft.clearProcess(active.key)}>Quitar las de {active.name}</button>
        )}
        <button type="button" className="button button--primary" onClick={onClose}>
          <Icon name="check" /> Listo · ver el reporte
        </button>
      </footer>
    </div>
  </div>
}
