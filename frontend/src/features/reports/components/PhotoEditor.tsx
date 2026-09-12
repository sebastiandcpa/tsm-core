import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import {
  type PhotoEdit,
  NO_EDIT,
  clampCrop,
  isEdited,
  loadImage,
  renderEdit,
  rotateEdit,
} from '../photoEditing'

/**
 * Editor de una fotografía del reporte.
 *
 * «Aplicar» no guarda nada: devuelve el derivado temporal que usará *este*
 * reporte. El original de Drive —o el archivo que el usuario eligió— queda
 * intacto, y «Cancelar» deja la fotografía exactamente como estaba.
 *
 * El recorte se dibuja arrastrando sobre la imagen; girar descarta el encuadre
 * porque el área elegida deja de significar lo mismo al rotar.
 */
export interface PhotoEditorTarget {
  id: string
  name: string
  /** Fuente original: miniatura de Drive o data URI de una foto del equipo. */
  source: string
  /** Drive necesita CORS para poder leerse en un lienzo. */
  remote: boolean
}

interface DragState {
  originX: number
  originY: number
  rect: DOMRect
}

export function PhotoEditor({
  photo,
  edit,
  onCancel,
  onApply,
}: {
  photo: PhotoEditorTarget
  edit: PhotoEdit
  onCancel: () => void
  onApply: (edit: PhotoEdit, dataUri: string) => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<DragState | null>(null)
  const [draft, setDraft] = useState<PhotoEdit>(edit)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [applyError, setApplyError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    setImage(null)
    setLoadError(null)
    loadImage(photo.source, photo.remote)
      .then((loaded) => { if (!cancelled) setImage(loaded) })
      .catch(() => {
        if (!cancelled) setLoadError('No se pudo cargar la fotografía para editarla.')
      })
    return () => { cancelled = true }
  }, [photo.source, photo.remote])

  useEffect(() => {
    dialog.current?.focus()
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      // El editor está por encima del diálogo del reporte: se cierra él, no el
      // reporte entero, así que la tecla no sigue viajando.
      event.preventDefault()
      event.stopPropagation()
      onCancel()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onCancel])

  const quarterTurn = draft.rotation === 90 || draft.rotation === 270

  function pointFrom(event: { clientX: number; clientY: number }, rect: DOMRect) {
    return {
      x: Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1),
      y: Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1),
    }
  }

  function startCrop(event: React.PointerEvent<HTMLDivElement>) {
    if (!image || !frame.current) return
    const rect = frame.current.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const origin = pointFrom(event, rect)
    drag.current = { originX: origin.x, originY: origin.y, rect }
    event.currentTarget.setPointerCapture?.(event.pointerId)
    setDraft((current) => ({ ...current, crop: null }))
  }

  function moveCrop(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current
    if (!state) return
    const point = pointFrom(event, state.rect)
    setDraft((current) => ({
      ...current,
      crop: clampCrop({
        x: Math.min(state.originX, point.x),
        y: Math.min(state.originY, point.y),
        width: Math.abs(point.x - state.originX),
        height: Math.abs(point.y - state.originY),
      }),
    }))
  }

  function endCrop() {
    drag.current = null
  }

  function apply() {
    if (!image || busy) return
    setBusy(true)
    setApplyError(null)
    try {
      // Sin cambios no hay derivado: la fotografía vuelve a ser la original.
      if (!isEdited(draft)) {
        onApply(NO_EDIT, '')
        return
      }
      onApply(draft, renderEdit(image, draft))
    } catch (error) {
      setApplyError(error instanceof Error && error.name === 'SecurityError'
        ? 'Google Drive no permitió leer esta fotografía para editarla.'
        : (error instanceof Error ? error.message : 'No se pudo aplicar la edición.'))
    } finally {
      setBusy(false)
    }
  }

  const crop = draft.crop
  const cropStyle = crop
    ? {
      left: `${crop.x * 100}%`,
      top: `${crop.y * 100}%`,
      width: `${crop.width * 100}%`,
      height: `${crop.height * 100}%`,
    }
    : undefined

  return <div className="workspace-modal photo-editor" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onCancel()
  }}>
    <div
      ref={dialog}
      className="workspace-modal__dialog photo-editor__dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="workspace-modal__header">
        <div className="report-identity">
          <p className="page-eyebrow">Editar para este reporte</p>
          <h2 id={titleId}>{photo.name}</h2>
          <small>El original no se modifica.</small>
        </div>
        <button type="button" className="icon-button" onClick={onCancel} aria-label="Cerrar editor">
          <Icon name="close" />
        </button>
      </header>

      <div className="workspace-modal__body photo-editor__body">
        {loadError && <p className="photo-editor__error" role="alert">{loadError}</p>}
        {applyError && <p className="photo-editor__error" role="alert">{applyError}</p>}
        {!image && !loadError && <p className="photo-editor__hint">Cargando fotografía…</p>}
        {image && (
          <div
            ref={frame}
            className={`photo-editor__frame ${quarterTurn ? 'is-turned' : ''}`}
            onPointerDown={startCrop}
            onPointerMove={moveCrop}
            onPointerUp={endCrop}
            onPointerCancel={endCrop}
            data-testid="photo-editor-frame"
          >
            <img
              src={photo.source}
              alt={photo.name}
              draggable={false}
              style={{ transform: `rotate(${draft.rotation}deg)` }}
            />
            {cropStyle && <div className="photo-editor__crop" style={cropStyle} aria-hidden="true" />}
          </div>
        )}
        <p className="photo-editor__hint">
          Arrastra sobre la fotografía para elegir el recorte.
          {crop ? ' Girar descarta el recorte.' : ''}
        </p>
      </div>

      <footer className="workspace-modal__footer photo-editor__actions">
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setDraft((current) => rotateEdit(current, -1))}
          disabled={!image}
        ><Icon name="refresh" /> Girar izquierda</button>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setDraft((current) => rotateEdit(current, 1))}
          disabled={!image}
        ><Icon name="refresh" /> Girar derecha</button>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setDraft((current) => ({ ...current, crop: null }))}
          disabled={!crop}
        >Quitar recorte</button>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setDraft(NO_EDIT)}
          disabled={!isEdited(draft)}
        >Restaurar original</button>
        <span className="photo-editor__spacer" />
        <button type="button" className="button button--secondary" onClick={onCancel}>Cancelar</button>
        <button
          type="button"
          className="button button--primary"
          onClick={apply}
          disabled={!image || busy}
        >Aplicar</button>
      </footer>
    </div>
  </div>
}
