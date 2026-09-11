import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  MAX_REPORT_IMAGES,
  generatePhotoReport,
  getOrderPhotos,
  type OtPhoto,
} from '../api'
import { Icon } from '../../../shared/ui/Icon'
import { useTablistKeys } from '../../../shared/ui/useTablistKeys'
import { ApiErrorNotice, ApiErrorState, EmptyState, LoadingState } from '../../../shared/ui/PageState'

export interface PhotoReportTarget {
  id: number
  number: string
  client?: string | null
  description?: string | null
}

/**
 * Choose a process, then the photographs that document it.
 *
 * This is the historical selector: a strip of processes across the top and a
 * dense photo grid underneath. A photograph belongs to exactly one process, and
 * its badge shows its position within that process — which is the order it will
 * appear in the report. The interface says all of that by itself, so it carries
 * no step-by-step instructions.
 *
 * The grid renders Drive-rendered previews. Original bytes are only ever
 * fetched by the backend, for the photographs actually selected.
 */
const PROCESS_SEED = [
  'MATERIA PRIMA', 'HABILITADO', 'ARMADO', 'SOLDADO', 'LIMPIEZA',
  'LIBERACION', 'GALVANIZADO', 'ARENADO', 'PINTADO', 'DESPACHO',
] as const

const FOCUSABLE = [
  'button:not([disabled])',
  'input:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

interface ReportProcess {
  key: string
  name: string
  photos: string[]
}

function seedProcesses(): ReportProcess[] {
  return PROCESS_SEED.map((name, index) => ({ key: `seed-${index}`, name, photos: [] }))
}

export function PhotoReportDialog({
  order,
  returnFocus,
  onClose,
}: {
  order: PhotoReportTarget
  returnFocus?: HTMLElement | null
  onClose: () => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const [photos, setPhotos] = useState<OtPhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [formError, setFormError] = useState<Error | null>(null)
  const [generating, setGenerating] = useState(false)
  const [reportUrl, setReportUrl] = useState<string | null>(null)
  const [processes, setProcesses] = useState<ReportProcess[]>(seedProcesses)
  const [activeKey, setActiveKey] = useState('seed-0')
  const tablistKeys = useTablistKeys()
  const [renaming, setRenaming] = useState<string | null>(null)
  const [brokenThumbnails, setBrokenThumbnails] = useState<string[]>([])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getOrderPhotos(order.id, controller.signal)
      .then(setPhotos)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudieron cargar las fotografías.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [order.id])

  useEffect(() => () => { if (reportUrl) URL.revokeObjectURL(reportUrl) }, [reportUrl])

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

  const ownerByPhoto = useMemo(() => {
    const owners = new Map<string, ReportProcess>()
    for (const process of processes) {
      for (const photoId of process.photos) owners.set(photoId, process)
    }
    return owners
  }, [processes])

  const selectedCount = ownerByPhoto.size
  const atLimit = selectedCount >= MAX_REPORT_IMAGES
  const active = processes.find((process) => process.key === activeKey) || processes[0]

  function toggle(photoId: string) {
    const owner = ownerByPhoto.get(photoId)
    // A photograph documents one process. Claiming it for another one would
    // silently move it, so the card owned elsewhere is simply not selectable.
    if (owner && owner.key !== active.key) return
    if (!owner && atLimit) return
    setFormError(null)
    setProcesses((current) => current.map((process) => {
      if (process.key !== active.key) return process
      const position = process.photos.indexOf(photoId)
      return {
        ...process,
        photos: position === -1
          ? [...process.photos, photoId]
          : process.photos.filter((id) => id !== photoId),
      }
    }))
  }

  function addProcess() {
    const key = `custom-${Date.now()}`
    setProcesses((current) => [...current, { key, name: 'NUEVO PROCESO', photos: [] }])
    setActiveKey(key)
    setRenaming(key)
  }

  function renameProcess(key: string, value: string) {
    const name = value.trim().toUpperCase() || 'NUEVO PROCESO'
    setProcesses((current) => current.map((process) => (
      process.key === key ? { ...process, name } : process
    )))
    setRenaming(null)
  }

  function removeProcess(key: string) {
    setProcesses((current) => {
      if (current.length === 1) return current
      const next = current.filter((process) => process.key !== key)
      if (key === activeKey) setActiveKey(next[0].key)
      return next
    })
  }

  function clearSelection() {
    setProcesses((current) => current.map((process) => ({ ...process, photos: [] })))
  }

  function handleGenerate() {
    if (selectedCount === 0 || generating) return
    setGenerating(true)
    setFormError(null)
    if (reportUrl) {
      URL.revokeObjectURL(reportUrl)
      setReportUrl(null)
    }
    const selected_images = processes.flatMap((process) => process.photos.map((photoId) => {
      const photo = photos.find((item) => item.id === photoId)
      return {
        process_name: process.name,
        image_id: photoId,
        image_label: (photo?.nombre || `Fotografía ${photoId}`).slice(0, 100),
      }
    }))
    generatePhotoReport(order.id, {
      selected_images,
      structure_custom: (order.description || '').slice(0, 500),
    })
      .then((result) => {
        const blob = new Blob([result.html_report], { type: 'text/html;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        setReportUrl(url)
        // The finished report opens in its own window so the browser handles
        // print/PDF. If the popup is blocked the dialog keeps a visible link.
        window.open(url, '_blank', 'noopener')
      })
      .catch((reason: unknown) => {
        setFormError(reason instanceof Error ? reason : new Error('No se pudo generar el reporte.'))
      })
      .finally(() => setGenerating(false))
  }

  function photoCard(photo: OtPhoto) {
    const owner = ownerByPhoto.get(photo.id)
    const mine = owner?.key === active.key
    const position = mine ? active.photos.indexOf(photo.id) + 1 : 0
    const takenElsewhere = Boolean(owner) && !mine
    const thumbnailFailed = brokenThumbnails.includes(photo.id)
    return <li key={photo.id}>
      <button
        type="button"
        className={`report-photo ${mine ? 'is-selected' : ''} ${takenElsewhere ? 'is-taken' : ''}`}
        onClick={() => toggle(photo.id)}
        aria-pressed={mine}
        disabled={takenElsewhere || (!owner && atLimit)}
        title={takenElsewhere ? `${photo.nombre} · ya asignada a ${owner?.name}` : photo.nombre}
      >
        {photo.thumbnail && !thumbnailFailed
          ? <img
              src={photo.thumbnail}
              alt={photo.nombre}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setBrokenThumbnails((previous) => (
                previous.includes(photo.id) ? previous : [...previous, photo.id]
              ))}
            />
          : <span className="report-photo__placeholder" data-testid={`report-thumb-placeholder-${photo.id}`}>
              <Icon name="box" />
            </span>}
        {mine && <span className="report-photo__badge" aria-hidden="true">{position}</span>}
        {takenElsewhere && <span className="report-photo__owner">{owner?.name}</span>}
      </button>
    </li>
  }

  return <div className="workspace-modal" onMouseDown={(event) => {
    if (event.target === event.currentTarget && !generating) onClose()
  }}>
    <div
      ref={dialog}
      className="workspace-modal__dialog photo-report-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="workspace-modal__header">
        <div className="report-identity">
          <p className="page-eyebrow">Reporte fotográfico</p>
          <h2 id={titleId}>OT {order.number}</h2>
          <small>
            {order.client || 'Sin cliente'}
            {order.description ? ` · ${order.description}` : ''}
          </small>
        </div>
        <div className="report-identity__actions">
          <span className="toolbar-chip" role="status" aria-live="polite">
            {selectedCount} / {MAX_REPORT_IMAGES}
          </span>
          {selectedCount > 0 && (
            <button type="button" className="toolbar-tab" onClick={clearSelection}>Limpiar</button>
          )}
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
              onBlur={(event) => renameProcess(process.key, event.target.value)}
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
                onClick={() => setActiveKey(process.key)}
                onDoubleClick={() => setRenaming(process.key)}
              >
                {process.name}
                {process.photos.length > 0 && <em>{process.photos.length}</em>}
              </button>
              {processes.length > 1 && <button
                type="button"
                className="report-process__remove"
                aria-label={`Quitar ${process.name}`}
                onClick={() => removeProcess(process.key)}
              ><Icon name="close" /></button>}
            </span>))}
        <button type="button" className="report-process__add" onClick={addProcess} aria-label="Añadir proceso">
          <Icon name="expand" />
        </button>
      </div>

      <div className="workspace-modal__body report-body">
        {formError && <ApiErrorNotice error={formError} />}
        {reportUrl && (
          <p className="photo-report-ready">
            <Icon name="reports" /> Reporte generado.{' '}
            <a href={reportUrl} target="_blank" rel="noopener noreferrer">Abrir en una pestaña nueva</a>
          </p>
        )}
        {loading && <LoadingState label="Consultando fotografías de la OT" />}
        {!loading && error && <ApiErrorState error={error} />}
        {!loading && !error && photos.length === 0 && (
          <EmptyState
            title="Sin fotografías disponibles"
            message="Esta OT no tiene fotografías publicadas en su seguimiento."
          />
        )}
        {!loading && !error && photos.length > 0 && (
          <ul className="report-photo-grid">{photos.map(photoCard)}</ul>
        )}
      </div>

      <footer className="workspace-modal__footer">
        <button type="button" className="button button--secondary" onClick={onClose} disabled={generating}>Cerrar</button>
        <button
          type="button"
          className="button button--primary"
          onClick={handleGenerate}
          disabled={generating || selectedCount === 0}
        >
          {generating ? 'Generando…' : `Generar reporte (${selectedCount})`}
        </button>
      </footer>
    </div>
  </div>
}
