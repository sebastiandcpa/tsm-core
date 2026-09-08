import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import type { WorkspacePhoto } from '../types'
import { MediaWave } from './MediaWave'

/**
 * The OT's photographs, opened inside TSM Core.
 *
 * Clicking a card used to leave the application for a new browser tab that then
 * waited on the original bytes all over again. Here the preview the card
 * already loaded is painted immediately and the original replaces it when it
 * arrives, so the viewer is never blank and the page never navigates.
 */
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
}: {
  photos: WorkspacePhoto[]
  startId: WorkspacePhoto['id']
  returnFocus?: HTMLElement | null
  onClose: () => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const startIndex = Math.max(0, photos.findIndex((photo) => photo.id === startId))
  const [index, setIndex] = useState(startIndex)
  // The full photograph is a separate, much heavier resource. A dedicated
  // 1024px preview avoids stretching the small card thumbnail while it decodes.
  const [fullLoaded, setFullLoaded] = useState(false)
  const [fullFailed, setFullFailed] = useState(false)
  const [previewLoaded, setPreviewLoaded] = useState(false)
  const [previewFailed, setPreviewFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const photo = photos[index]
  const total = photos.length
  const preview = photo ? lightboxPreviewUrl(photo) : null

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
    if (previous) preloadPreview(lightboxPreviewUrl(previous))
    if (next && previous && next.id !== previous.id) preloadPreview(lightboxPreviewUrl(next))
  }, [index, photos, total])

  if (!photo) return null
  const captured = formatCaptured(photo)

  return <div
    className="photo-lightbox"
    onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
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
          <strong id={titleId}>{photo.name}</strong>
          <small>
            {captured ? `Capturada ${captured}` : 'Sin fecha de captura registrada'}
            {total > 1 ? ` · ${index + 1} de ${total}` : ''}
          </small>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
          <Icon name="close" />
        </button>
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
            // A caption and the dots, nothing more: no card and no opaque
            // overlay over a stage that is already dark.
            <div className="photo-lightbox__loading">
              <span aria-hidden="true">Cargando fotografía</span>
              <MediaWave label="Preparando fotografía" className="photo-lightbox__wave" />
            </div>
          )}
          {previewLoaded && !fullLoaded && !fullFailed && (
            // The preview is already readable, so the original arriving behind it
            // is a footnote rather than a reason to blank the stage.
            <span className="photo-lightbox__refining">
              <MediaWave compact label="Cargando la fotografía original" />
            </span>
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
          {!fullFailed && (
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
