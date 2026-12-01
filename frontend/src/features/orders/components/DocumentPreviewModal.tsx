import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import type { WorkspaceDocument } from '../types'
import { MediaWave } from '../../../shared/ui/MediaWave'

const FOCUSABLE = [
  'button:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const SAFE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])

function documentName(document: WorkspaceDocument) {
  return document.name || document.nombre || `Documento ${document.id}`
}

function formatSize(size?: number | null) {
  if (size === null || size === undefined) return 'Tamaño no informado'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

export function documentPreviewKind(document: WorkspaceDocument): 'pdf' | 'image' | 'unsupported' {
  const mime = String(document.mime_type || '').toLowerCase()
  const name = documentName(document).toLowerCase()
  if (SAFE_IMAGE_TYPES.has(mime) || /\.(jpe?g|png|webp|gif)$/.test(name)) return 'image'
  if (mime === 'application/pdf' || name.endsWith('.pdf') || document.previewable) return 'pdf'
  return 'unsupported'
}

export function DocumentPreviewModal({
  document: file,
  returnFocus,
  onClose,
}: {
  document: WorkspaceDocument
  returnFocus?: HTMLElement | null
  onClose: () => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const kind = documentPreviewKind(file)
  const name = documentName(file)
  const previewUrl = file.preview_url || `/api/seguimiento/documentos/${file.id}/contenido`
  const downloadUrl = file.download_url || `/api/seguimiento/documentos/${file.id}/descargar`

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
  }, [onClose, returnFocus])

  return <div className="workspace-modal document-preview" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose()
  }}>
    <div
      ref={dialog}
      className="workspace-modal__dialog document-preview__dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="workspace-modal__header document-preview__header">
        <div className="document-preview__identity">
          <span className="media-viewer__kind">{file.category === 'reportes' ? 'Reporte' : 'Documento'}</span>
          <h2 id={titleId}>{name}</h2>
          <small>{file.mime_type || 'Tipo no informado'} · {formatSize(file.size)}</small>
        </div>
        <div className="media-viewer__actions">
          <a className="media-viewer__download" href={downloadUrl} download>
            <Icon name="download" /> Descargar
          </a>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar vista previa">
            <Icon name="close" />
          </button>
        </div>
      </header>

      <div className={`document-preview__stage document-preview__stage--${kind}`}>
        {kind !== 'unsupported' && !loaded && !failed && (
          <MediaWave label={`Cargando vista previa de ${name}`} className="document-preview__wave" />
        )}
        {kind === 'pdf' && !failed && <iframe
          className={loaded ? 'is-ready' : ''}
          src={previewUrl}
          title={`Vista previa de ${name}`}
          onLoad={() => setLoaded(true)}
        />}
        {kind === 'image' && !failed && <img
          className={loaded ? 'is-ready' : ''}
          src={previewUrl}
          alt={name}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />}
        {failed && <div className="document-preview__message" role="alert">
          <Icon name="warning" />
          <strong>No fue posible mostrar la vista previa.</strong>
          <p>El archivo sigue disponible para descarga.</p>
        </div>}
        {kind === 'unsupported' && <div className="document-preview__message">
          <Icon name="document" />
          <strong>Vista previa no disponible para este formato.</strong>
          <p>Puedes revisar sus datos aquí y descargar el archivo sin salir de TSM Core.</p>
          <dl>
            <div><dt>Archivo</dt><dd>{name}</dd></div>
            <div><dt>Tipo</dt><dd>{file.mime_type || 'No informado'}</dd></div>
            <div><dt>Tamaño</dt><dd>{formatSize(file.size)}</dd></div>
          </dl>
        </div>}
      </div>

      <footer className="workspace-modal__footer document-preview__footer">
        <button type="button" className="button button--secondary" onClick={onClose}>Cerrar</button>
      </footer>
    </div>
  </div>
}
