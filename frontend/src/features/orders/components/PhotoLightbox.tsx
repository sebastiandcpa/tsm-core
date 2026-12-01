import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import type { WorkspacePhoto } from '../types'
import { MediaWave } from '../../../shared/ui/MediaWave'

const FOCUSABLE = [
  'button:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function formatCaptured(photo: WorkspacePhoto) {
  const value = photo.capture_date || photo.updated_at
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

const previewCache = new Set<string>()
const PREVIEW_CACHE_LIMIT = 24

export function lightboxPreviewUrl(photo: WorkspacePhoto) {
  if (!photo.thumbnail_url) return null
  if (/([?&])s=\d+/.test(photo.thumbnail_url)) {
    return photo.thumbnail_url.replace(/([?&])s=\d+/, '$1s=1024')
  }
  const separator = photo.thumbnail_url.includes('?') ? '&' : '?'
  return `${photo.thumbnail_url}${separator}s=1024`
}

function rememberPreview(url: string | null) {
  if (!url || previewCache.has(url)) return false
  previewCache.add(url)
  if (previewCache.size > PREVIEW_CACHE_LIMIT) {
    previewCache.delete(previewCache.values().next().value as string)
  }
  return true
}

function preloadPreview(url: string | null) {
  if (!rememberPreview(url) || !url || typeof Image === 'undefined') return
  const image = new Image()
  image.decoding = 'async'
  image.src = url
}

export function resetPhotoPreviewCacheForTests() {
  previewCache.clear()
}

export function PhotoLightbox({
  photos,
  startId,
  returnFocus,
  onClose,
  previewOf = lightboxPreviewUrl,
  onShow,
}: {
  photos: WorkspacePhoto[]
  startId: WorkspacePhoto['id']
  returnFocus?: HTMLElement | null
  onClose: () => void
  /** Where the quick preview comes from (the shared link hands over blob URLs). */
  previewOf?: (photo: WorkspacePhoto) => string | null
  /** Told which photograph is on screen, so a caller can fetch its original. */
  onShow?: (photo: WorkspacePhoto) => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const startIndex = Math.max(0, photos.findIndex((photo) => photo.id === startId))
  const [index, setIndex] = useState(startIndex)
  const [fullLoaded, setFullLoaded] = useState(false)
  const [fullFailed, setFullFailed] = useState(false)
  const [previewLoaded, setPreviewLoaded] = useState(false)
  const [previewFailed, setPreviewFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const photo = photos[index]
  const total = photos.length
  const preview = photo ? previewOf(photo) : null

  const go = useCallback((step: number) => {
    if (total < 2) return
    setFullLoaded(false)
    setFullFailed(false)
    setPreviewLoaded(false)
    setPreviewFailed(false)
    setAttempt(0)
    setIndex((current) => (current + step + total) % total)
  }, [total])

  useEffect(() => {
    rememberPreview(preview)
  }, [preview])

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.focus()

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key === 'ArrowRight') { event.preventDefault(); go(1); return }
      if (event.key === 'ArrowLeft') { event.preventDefault(); go(-1); return }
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
      returnFocus?.focus({ preventScroll: true })
    }
  }, [go, onClose, returnFocus])

  useEffect(() => {
    if (total < 2) return
    const previous = photos[(index - 1 + total) % total]
    const next = photos[(index + 1) % total]
    if (previous) preloadPreview(previewOf(previous))
    if (next && previous && next.id !== previous.id) preloadPreview(previewOf(next))
  }, [index, photos, total, previewOf])

  const shownId = photo?.id
  useEffect(() => {
    if (photo && onShow) onShow(photo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownId])

  if (!photo) return null
  const captured = formatCaptured(photo)

  return <div
    className="photo-lightbox"
    // Como Google Drive: un clic fuera de la foto (y de los botones o la cabecera) la cierra.
    onMouseDown={(event) => {
      const target = event.target as HTMLElement
      if (event.button !== 0) return
      if (target.closest('img, button, a, .photo-lightbox__header, .photo-lightbox__failure')) return
      onClose()
    }}
  >
    <div
      ref={dialog}
      className="photo-lightbox__dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="photo-lightbox__header">
        <div className="photo-lightbox__identity">
          <span className="media-viewer__kind">Fotografía</span>
          <strong id={titleId}>{photo.name}</strong>
          <small>
            {captured ? `Capturada ${captured}` : 'Sin fecha de captura registrada'}
            {total > 1 ? ` · ${index + 1} de ${total}` : ''}
          </small>
        </div>
        <div className="media-viewer__actions">
          <a className="media-viewer__download" href={photo.image_url} download>
            <Icon name="download" /> Descargar
          </a>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
            <Icon name="close" />
          </button>
        </div>
      </header>

      <div className="photo-lightbox__stage">
        {total > 1 && <button
          type="button"
          className="photo-lightbox__step photo-lightbox__step--prev"
          onClick={() => go(-1)}
          aria-label="Fotografía anterior"
        ><Icon name="chevronLeft" /></button>}

        <div className="photo-lightbox__frame">
          {!fullLoaded && !previewLoaded && !fullFailed && (
            <div className="photo-lightbox__loading">
              <span aria-hidden="true">Cargando fotografía</span>
              <MediaWave label="Preparando fotografía" className="photo-lightbox__wave" />
            </div>
          )}
          {preview && !fullLoaded && !previewFailed && (
            <img
              className={`photo-lightbox__preview ${previewLoaded ? 'is-ready' : ''}`}
              src={preview}
              alt=""
              aria-hidden="true"
              decoding="async"
              onLoad={() => setPreviewLoaded(true)}
              onError={() => setPreviewFailed(true)}
            />
          )}
          {!fullFailed && photo.image_url && (
            <img
              key={`${photo.id}-${attempt}`}
              className={`photo-lightbox__full ${fullLoaded ? 'is-ready' : ''}`}
              src={photo.image_url}
              alt={photo.name}
              decoding="async"
              onLoad={() => setFullLoaded(true)}
              onError={() => setFullFailed(true)}
            />
          )}
          {fullFailed && (
            <div className="photo-lightbox__failure" role="alert">
              <Icon name="warning" />
              <p>No fue posible cargar la fotografía completa desde Google Drive.</p>
              <button type="button" className="button button--secondary" onClick={() => {
                setFullFailed(false)
                setFullLoaded(false)
                setAttempt((value) => value + 1)
              }}>Reintentar</button>
            </div>
          )}
        </div>

        {total > 1 && <button
          type="button"
          className="photo-lightbox__step photo-lightbox__step--next"
          onClick={() => go(1)}
          aria-label="Fotografía siguiente"
        ><Icon name="chevron" /></button>}
      </div>
    </div>
  </div>
}
