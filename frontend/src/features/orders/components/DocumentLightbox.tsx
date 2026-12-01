import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { formatBusinessDateTime } from '../../../shared/businessTime'
import { Icon } from '../../../shared/ui/Icon'

export interface LightboxDocument {
  id: number
  name: string
  date?: string | null
  mime_type?: string | null
  previewable?: boolean
}

const FOCUSABLE = 'button:not([disabled]), a[href], iframe, [tabindex]:not([tabindex="-1"])'
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]

function kindOf(document: LightboxDocument) {
  const mime = String(document.mime_type || '').toLowerCase()
  const name = document.name.toLowerCase()
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'pdf'
  if (mime.startsWith('image/') || /\.(jpe?g|png|webp|gif)$/.test(name)) return 'image'
  return 'other'
}

/**
 * Visor de documentos dentro de TSM Core, con el mismo diseño que el de fotos
 * (estilo Google Drive): nada se abre en Drive ni en otra pestaña.
 * El PDF usa el visor del navegador (con su zoom); las imágenes, zoom propio.
 */
export function DocumentLightbox({ documents, startId, load, onDownload, onClose, returnFocus }: {
  documents: LightboxDocument[]
  startId: number
  /** Devuelve una URL local (blob) con el contenido para verlo, o null si no se puede. */
  load: (document: LightboxDocument) => Promise<string | null>
  onDownload: (document: LightboxDocument) => void
  onClose: () => void
  returnFocus?: HTMLElement | null
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(() => Math.max(0, documents.findIndex(item => item.id === startId)))
  const [contents, setContents] = useState<Record<number, string | null>>({})
  const [zoom, setZoom] = useState(1)
  const document_ = documents[index]
  const total = documents.length
  const kind = document_ ? kindOf(document_) : 'other'
  const canPreview = Boolean(document_?.previewable ?? kind !== 'other') && kind !== 'other'
  const content = document_ ? contents[document_.id] : undefined

  const go = useCallback((step: number) => {
    if (total < 2) return
    setZoom(1)
    setIndex(current => (current + step + total) % total)
  }, [total])

  useEffect(() => {
    if (!document_ || !canPreview || document_.id in contents) return
    let alive = true
    load(document_).then(url => { if (alive) setContents(map => ({ ...map, [document_.id]: url })) })
      .catch(() => { if (alive) setContents(map => ({ ...map, [document_.id]: null })) })
    return () => { alive = false }
  }, [document_, canPreview, contents, load])

  useEffect(() => {
    const previousOverflow = window.document.body.style.overflow
    window.document.body.style.overflow = 'hidden'
    dialog.current?.focus()
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
      if (event.key === 'ArrowRight') { event.preventDefault(); go(1); return }
      if (event.key === 'ArrowLeft') { event.preventDefault(); go(-1); return }
      if (event.key !== 'Tab' || !dialog.current) return
      const items = Array.from(dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && window.document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && window.document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    window.document.addEventListener('keydown', handleKey)
    return () => {
      window.document.removeEventListener('keydown', handleKey)
      window.document.body.style.overflow = previousOverflow
      returnFocus?.focus({ preventScroll: true })
    }
  }, [go, onClose, returnFocus])

  if (!document_) return null
  const when = formatBusinessDateTime(document_.date)
  const zoomAt = ZOOM_STEPS.indexOf(zoom)

  return <div
    className="photo-lightbox document-lightbox"
    // Como Google Drive: un clic fuera del documento (y de los botones o la cabecera) lo cierra.
    onMouseDown={(event) => {
      const target = event.target as HTMLElement
      if (event.button !== 0) return
      if (target.closest('img, iframe, button, a, .photo-lightbox__header, .document-lightbox__sheet')) return
      onClose()
    }}
  >
    <div ref={dialog} className="photo-lightbox__dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
      <header className="photo-lightbox__header">
        <div className="photo-lightbox__identity">
          <strong id={titleId}>{document_.name}</strong>
          <small>{when ? `Publicado ${when}` : 'Fecha no informada'}{total > 1 ? ` · ${index + 1} de ${total}` : ''}</small>
        </div>
        {kind === 'image' && canPreview && <div className="document-lightbox__zoom" role="group" aria-label="Zoom">
          <button type="button" onClick={() => setZoom(ZOOM_STEPS[Math.max(0, zoomAt - 1)])} disabled={zoomAt <= 0} aria-label="Alejar"><Icon name="subtract" /></button>
          <button type="button" className="document-lightbox__zoom-value" onClick={() => setZoom(1)} aria-label="Tamaño original">{Math.round(zoom * 100)} %</button>
          <button type="button" onClick={() => setZoom(ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, zoomAt + 1)])} disabled={zoomAt >= ZOOM_STEPS.length - 1} aria-label="Acercar"><Icon name="add" /></button>
        </div>}
        <div className="media-viewer__actions">
          <button type="button" className="media-viewer__download" onClick={() => onDownload(document_)}>
            <Icon name="download" /> Descargar
          </button>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
        </div>
      </header>

      <div className="photo-lightbox__stage">
        {total > 1 && <button type="button" className="photo-lightbox__step photo-lightbox__step--prev" onClick={() => go(-1)} aria-label="Documento anterior"><Icon name="chevronLeft" /></button>}
        <div className={`photo-lightbox__frame document-lightbox__frame document-lightbox__frame--${kind}`}>
          {!canPreview
            ? <div className="document-lightbox__sheet document-lightbox__message">
                <Icon name="document" />
                <strong>Vista previa no disponible para este formato.</strong>
                <span>Descárgalo para abrirlo en tu equipo.</span>
                <button type="button" className="button button--primary" onClick={() => onDownload(document_)}><Icon name="download" /> Descargar</button>
              </div>
            : content === undefined
              ? <div className="document-lightbox__loading" role="status">Cargando {document_.name}…</div>
              : content === null
                ? <div className="document-lightbox__sheet document-lightbox__message" role="alert">
                    <Icon name="warning" />
                    <strong>No se pudo abrir el documento.</strong>
                    <button type="button" className="button button--primary" onClick={() => onDownload(document_)}><Icon name="download" /> Descargar</button>
                  </div>
                : kind === 'pdf'
                  ? <iframe key={document_.id} className="document-lightbox__pdf" src={`${content}#view=FitH`} title={`Vista de ${document_.name}`} />
                  : <div className="document-lightbox__scroll">
                      <img src={content} alt={document_.name} style={{ width: zoom === 1 ? undefined : `${zoom * 100}%` }}
                        className={zoom === 1 ? '' : 'is-zoomed'} onDoubleClick={() => setZoom(zoom === 1 ? 2 : 1)} />
                    </div>}
        </div>
        {total > 1 && <button type="button" className="photo-lightbox__step photo-lightbox__step--next" onClick={() => go(1)} aria-label="Documento siguiente"><Icon name="chevron" /></button>}
      </div>
    </div>
  </div>
}
