import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import { ApiErrorState, EmptyState } from '../../../shared/ui/PageState'
import { getDriveCandidates } from '../api'
import type { DriveCandidate, DriveCandidateList, DrivePickerMode } from '../types'
import { businessDayKey, formatBusinessDay } from '../../../shared/businessTime'
import { MediaWave } from '../../../shared/ui/MediaWave'

const MODE_COPY: Record<DrivePickerMode, {
  title: string
  intro: string
  empty: string
  confirm: (count: number) => string
}> = {
  photos: {
    title: 'Fotografías en Google Drive',
    intro: 'Elige las fotografías de la OT que quieres publicar en el seguimiento.',
    empty: 'La carpeta de fotografías de esta OT no tiene imágenes compatibles.',
    confirm: (count) => `Publicar ${count} fotografía${count === 1 ? '' : 's'}`,
  },
  drawings: {
    title: 'Planos en Google Drive',
    intro: 'Elige uno o varios planos de la OT para añadirlos al seguimiento.',
    empty: 'La carpeta de planos de esta OT no tiene archivos compatibles.',
    confirm: (count) => `Publicar ${count} plano${count === 1 ? '' : 's'}`,
  },
  documents: {
    title: 'Documentos en Google Drive',
    intro: 'Elige uno o varios documentos de la OT para añadirlos al seguimiento.',
    empty: 'La carpeta de documentos de esta OT no tiene archivos compatibles.',
    confirm: (count) => `Publicar ${count} documento${count === 1 ? '' : 's'}`,
  },
}

const FOCUSABLE = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const GOOGLE_TYPE_LABELS: Record<string, string> = {
  'application/vnd.google-apps.document': 'DOC',
  'application/vnd.google-apps.spreadsheet': 'HOJA',
  'application/vnd.google-apps.presentation': 'PRES',
  'application/vnd.google-apps.drawing': 'DIBUJO',
}

function formatSize(size?: number | null) {
  if (size === null || size === undefined) return null
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

export function fileTypeLabel(file: Pick<DriveCandidate, 'name' | 'mime_type'>) {
  const google = GOOGLE_TYPE_LABELS[file.mime_type || '']
  if (google) return google
  const parts = String(file.name || '').split('.')
  const extension = parts.length > 1 ? parts[parts.length - 1] : ''
  if (extension && extension.length <= 5) return extension.toUpperCase()
  return 'ARCHIVO'
}

export function formatDriveDay(value?: string | Date | null) {
  return formatBusinessDay(value)
}

export function groupByDay<T>(items: T[], dateOf: (item: T) => string | null | undefined) {
  const buckets = new Map<string, { key: string; label: string; dated: boolean; time: number; items: T[] }>()
  for (const item of items) {
    const raw = dateOf(item)
    const parsed = raw ? new Date(raw) : null
    const date = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null
    const key = date ? businessDayKey(date) || '' : ''
    const bucket = buckets.get(key)
    if (bucket) {
      bucket.items.push(item)
      continue
    }
    buckets.set(key, {
      key: key || 'unknown',
      label: date ? formatDriveDay(date) || key : 'Sin fecha registrada',
      dated: Boolean(date),
      time: date ? date.getTime() : Number.NEGATIVE_INFINITY,
      items: [item],
    })
  }
  return [...buckets.values()].sort((left, right) => right.time - left.time)
}

export function DrivePicker({
  orderId,
  orderNumber,
  mode,
  publishedIds,
  busy,
  documentsV2 = true,
  returnFocus,
  onCancel,
  onConfirm,
}: {
  orderId: number
  orderNumber: string
  mode: DrivePickerMode
  publishedIds: string[]
  busy: boolean
  documentsV2?: boolean
  returnFocus?: HTMLElement | null
  onCancel: () => void
  onConfirm: (driveFileIds: string[]) => void
}) {
  const copy = MODE_COPY[mode]
  const supportsMultiple = mode === 'photos' || documentsV2
  const titleId = useId()
  const dayIdPrefix = useId()
  const [listing, setListing] = useState<DriveCandidateList | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [selected, setSelected] = useState<string[]>(mode === 'photos' ? publishedIds : [])
  const [brokenThumbnails, setBrokenThumbnails] = useState<string[]>([])
  const dialog = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getDriveCandidates(orderId, mode, controller.signal)
      .then(setListing)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudieron consultar los archivos de Google Drive.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [orderId, mode, reloadKey])

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.focus()

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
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
  }, [onCancel, returnFocus])

  const files = useMemo(() => listing?.files || [], [listing])
  const maxPhotos = listing?.max_photos
  const atLimit = mode === 'photos' && maxPhotos !== undefined && selected.length >= maxPhotos
  const showSource = Boolean(
    listing && (!listing.category_folder_found || (listing.source_folders || []).length > 1),
  )

  const groups = useMemo(
    () => (mode === 'photos' ? groupByDay(files, (file) => file.capture_date || file.created_time || file.modified_time) : null),
    [files, mode],
  )

  const markBroken = useCallback((fileId: string) => {
    setBrokenThumbnails((previous) => (previous.includes(fileId) ? previous : [...previous, fileId]))
  }, [])

  function toggle(file: DriveCandidate) {
    setSelected((previous) => {
      if (!supportsMultiple) return previous.includes(file.id) ? [] : [file.id]
      if (previous.includes(file.id)) return previous.filter((id) => id !== file.id)
      if (maxPhotos !== undefined && previous.length >= maxPhotos) return previous
      return [...previous, file.id]
    })
  }

  function photoCard(file: DriveCandidate) {
    const order = selected.indexOf(file.id)
    const isSelected = order >= 0
    const thumbnailFailed = brokenThumbnails.includes(file.id)
    return <li key={file.id}>
      <button
        type="button"
        className={`drive-picker__photo ${isSelected ? 'is-selected' : ''}`}
        onClick={() => toggle(file)}
        aria-pressed={isSelected}
        disabled={busy || (!isSelected && atLimit)}
        title={file.name}
      >
        <span className="drive-picker__thumb">
          {file.thumbnail_url && !thumbnailFailed
            ? <img src={file.thumbnail_url} alt="" loading="lazy" onError={() => markBroken(file.id)} />
            : <span className="drive-picker__placeholder" data-testid={`drive-thumb-placeholder-${file.id}`}>
                <Icon name="box" />
                <small>Vista previa no disponible</small>
              </span>}
          {isSelected && <span className="drive-picker__order" aria-hidden="true">{order + 1}</span>}
          {file.published && <span className="drive-picker__badge">Publicada</span>}
        </span>
        <strong>{file.name}</strong>
      </button>
    </li>
  }

  function documentRow(file: DriveCandidate) {
    const isSelected = selected.includes(file.id)
    const size = formatSize(file.size)
    const modified = formatDriveDay(file.modified_time)
    const meta = [size, modified].filter(Boolean).join(' · ')
    return <li key={file.id}>
      <button
        type="button"
        className={`drive-picker__file ${isSelected ? 'is-selected' : ''}`}
        onClick={() => toggle(file)}
        aria-pressed={isSelected}
        disabled={busy || Boolean(file.published)}
        title={file.name}
      >
        <span className="drive-picker__type" aria-hidden="true">{fileTypeLabel(file)}</span>
        <span className="drive-picker__file-identity">
          <strong>{file.name}</strong>
          {meta && <small>{meta}</small>}
          {showSource && <small>{file.location_label || file.folder_name || 'Carpeta de la OT'}</small>}
        </span>
        {file.published && <span className="drive-picker__badge drive-picker__badge--inline">Publicado</span>}
        <span className={`drive-picker__check ${isSelected ? 'is-selected' : ''}`} aria-hidden="true">
          {isSelected && <Icon name="check" />}
        </span>
      </button>
    </li>
  }

  return <div
    className="workspace-modal"
    onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel() }}
  >
    <div
      ref={dialog}
      className="workspace-modal__dialog drive-picker"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="workspace-modal__header">
        <div>
          <p className="page-eyebrow">Google Drive</p>
          <h2 id={titleId}>{copy.title} <small>· OT {orderNumber}</small></h2>
        </div>
        <button type="button" className="icon-button" onClick={onCancel} aria-label="Cerrar">
          <Icon name="close" />
        </button>
      </header>

      <div className="workspace-modal__body">
        <p className="drive-picker__intro">{copy.intro}</p>
        {listing?.ot_folder_found && listing.folder_name && (
          <p className="drive-picker__scope">
            <Icon name="info" /> Solo se listan archivos de <strong>{listing.folder_name}</strong>
            {listing.category_folder_found ? '' : ' (estructura anterior)'}.
          </p>
        )}
        {loading && (
          <div className="drive-picker__loading">
            <span aria-hidden="true">Consultando Google Drive</span>
            <MediaWave label="Consultando Google Drive" />
          </div>
        )}
        {!loading && error && <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />}
        {!loading && !error && listing && !listing.ot_folder_found && (
          <EmptyState
            title="Sin carpeta de Drive"
            message={`No se encontró la carpeta de la OT ${orderNumber} en Google Drive.`}
          />
        )}
        {!loading && !error && listing?.ot_folder_found && files.length === 0 && (
          <EmptyState title="Sin archivos compatibles" message={copy.empty} />
        )}
        {!loading && !error && files.length > 0 && groups && (
          <div className="drive-picker__groups">
            {groups.map((group) => {
              const dayId = `${dayIdPrefix}-${group.key}`
              return <section key={group.key} aria-labelledby={dayId}>
                <header className={`drive-picker__day ${group.dated ? '' : 'is-undated'}`}>
                  <h3 id={dayId}>{group.label}</h3>
                  <span>{group.items.length}</span>
                </header>
                <ul className="drive-picker__gallery">{group.items.map(photoCard)}</ul>
              </section>
            })}
          </div>
        )}
        {!loading && !error && files.length > 0 && !groups && (
          <ul className="drive-picker__list">{files.map(documentRow)}</ul>
        )}
      </div>

      <footer className="workspace-modal__footer">
        {
}
        {mode === 'photos' && (
          <span className={`toolbar-chip ${atLimit ? 'is-warning' : ''}`} role="status" aria-live="polite">
            {maxPhotos === undefined
              ? `${selected.length} ${selected.length === 1 ? 'seleccionada' : 'seleccionadas'}`
              : atLimit
                ? `Máximo alcanzado: ${selected.length} / ${maxPhotos}`
                : `${selected.length} / ${maxPhotos} seleccionadas`}
          </span>
        )}
        <button type="button" className="button button--secondary" onClick={onCancel} disabled={busy}>Cancelar</button>
        {
}
        <button
          type="button"
          className="button button--primary"
          disabled={busy || loading || selected.length === 0}
          onClick={() => onConfirm(selected)}
        >
          {
}
          {busy ? <><MediaWave compact label="Publicando selección" /> Publicando</> : copy.confirm(selected.length)}
        </button>
      </footer>
    </div>
  </div>
}
