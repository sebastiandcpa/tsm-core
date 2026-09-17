import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  MAX_DATE_LENGTH,
  MAX_REPORT_IMAGES,
  MAX_STRUCTURE_LENGTH,
  generatePhotoReport,
  getOrderPhotos,
  getOrderProcessScope,
  type OrderScopeProcess,
  type OtPhoto,
} from '../api'
import {
  MAX_LOCAL_PHOTOS,
  NO_EDIT,
  type PhotoEdit,
  isEdited,
  nextLocalPhotoId,
  readLocalPhoto,
} from '../photoEditing'
import { PhotoEditor, type PhotoEditorTarget } from './PhotoEditor'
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

/**
 * Fotografía añadida desde el equipo.
 *
 * Existe sólo mientras este diálogo está montado: no se sube a Drive, no se
 * registra como documento de la OT y no llega a la base de datos. Al cerrar el
 * reporte desaparece con el estado que la contiene.
 */
interface LocalPhoto {
  id: string
  nombre: string
  dataUri: string
}

/** Derivado temporal de una fotografía: la instrucción y su resultado. */
interface PhotoDerivative {
  edit: PhotoEdit
  dataUri: string
}

function seedProcesses(): ReportProcess[] {
  return PROCESS_SEED.map((name, index) => ({ key: `seed-${index}`, name, photos: [] }))
}

/**
 * Pestañas a partir del alcance real de la OT.
 *
 * La lista fija de diez procesos obligaba a cerrar a mano los que la OT no
 * recorre: una que sólo pasa por habilitado, armado, soldadura, limpieza y
 * galvanizado mostraba cinco pestañas de más. El alcance sale del Packing List
 * confirmado, en el orden de la ruta.
 *
 * MATERIA PRIMA encabeza siempre: no es un proceso de la ruta sino el material
 * con el que la OT empieza, y todo reporte lo documenta.
 */
function scopedProcesses(scope: OrderScopeProcess[]): ReportProcess[] {
  const ordered = scope
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((item) => ({
      key: `scope-${item.process_id}`,
      name: item.name.toLocaleUpperCase('es'),
      photos: [] as string[],
    }))
  return [{ key: 'seed-0', name: 'MATERIA PRIMA', photos: [] }, ...ordered]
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
  const [localPhotos, setLocalPhotos] = useState<LocalPhoto[]>([])
  const [derivatives, setDerivatives] = useState<Record<string, PhotoDerivative>>({})
  const [editing, setEditing] = useState<string | null>(null)
  const [reloading, setReloading] = useState(false)
  // Cabecera del documento. Se envían tal cual al generar: el backend los
  // usa para la descripción y la fecha impresas, sin tocar la OT.
  const [structure, setStructure] = useState((order.description || '').slice(0, MAX_STRUCTURE_LENGTH))
  const [reportDate, setReportDate] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  // La recarga compara contra lo que hay ahora mismo, no contra lo que había
  // cuando se creó el callback.
  const photosRef = useRef<OtPhoto[]>([])
  photosRef.current = photos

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

  /**
   * Vuelve a preguntar a Drive por las fotografías de esta OT.
   *
   * Refresca únicamente la fuente del reporte: las fotografías añadidas desde
   * el equipo, las ediciones temporales y las selecciones siguen donde
   * estaban. Una fotografía que ya no existe en Drive se retira también de la
   * selección, porque el reporte no podría incluirla.
   */
  const reloadDrive = useCallback(() => {
    if (reloading) return
    setReloading(true)
    setNotice(null)
    setFormError(null)
    getOrderPhotos(order.id, undefined, { sync: true })
      .then((fresh) => {
        setError(null)
        const current = photosRef.current
        const known = new Set(current.map((photo) => photo.id))
        const live = new Set(fresh.map((photo) => photo.id))
        const survivors = current.filter((photo) => live.has(photo.id))
        const newcomers = fresh.filter((photo) => !known.has(photo.id))
        const added = newcomers.length
        const removed = current.length - survivors.length

        if (added > 0 || removed > 0) {
          // Las nuevas se muestran primero: son el motivo de haber recargado.
          setPhotos([...newcomers, ...survivors])
        }
        if (removed > 0) {
          setProcesses((state) => state.map((process) => ({
            ...process,
            photos: process.photos.filter((id) => live.has(id) || id.startsWith('local_')),
          })))
        }
        setNotice(added > 0
          ? `${added} ${added === 1 ? 'fotografía nueva' : 'fotografías nuevas'} desde Drive.`
          : 'La galería ya está al día con Drive.')
      })
      .catch((reason: unknown) => {
        setFormError(reason instanceof Error
          ? reason
          : new Error('No se pudo consultar Google Drive.'))
      })
      .finally(() => setReloading(false))
  }, [order.id, reloading])

  useEffect(() => {
    const controller = new AbortController()
    getOrderProcessScope(order.id, controller.signal)
      .then((scope) => {
        if (controller.signal.aborted || scope.length === 0) return
        // Sólo mientras nadie haya tocado las pestañas: el alcance llega al
        // abrir, antes de que se asigne ninguna fotografía.
        setProcesses((current) => (
          current.every((process) => process.photos.length === 0 && process.key.startsWith('seed-'))
            ? scopedProcesses(scope)
            : current
        ))
      })
      .catch(() => {
        // Sin alcance disponible se mantiene la lista completa.
      })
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

  // Las fotografías del equipo se muestran junto a las de Drive y se comportan
  // igual; lo único que cambia es de dónde salen sus píxeles.
  const gallery = useMemo<OtPhoto[]>(() => [
    ...localPhotos.map((photo) => ({
      id: photo.id, nombre: photo.nombre, thumbnail: photo.dataUri, imagen: photo.dataUri,
    })),
    ...photos,
  ], [localPhotos, photos])

  /** Fuente para editar: la fotografía en grande, no la miniatura. */
  function sourceOf(photoId: string): string | null {
    const local = localPhotos.find((photo) => photo.id === photoId)
    if (local) return local.dataUri
    const photo = photos.find((item) => item.id === photoId)
    return photo?.imagen || photo?.thumbnail || null
  }

  /** Lo que se ve en la galería: el derivado si lo hay, si no el original. */
  function displayOf(photo: OtPhoto): string | null {
    return derivatives[photo.id]?.dataUri || photo.thumbnail
  }

  async function addLocalPhotos(files: FileList | null) {
    if (!files || files.length === 0) return
    setFormError(null)
    setNotice(null)
    const room = MAX_LOCAL_PHOTOS - localPhotos.length
    if (room <= 0) {
      setFormError(new Error(`Sólo se permiten ${MAX_LOCAL_PHOTOS} fotografías del equipo por reporte.`))
      return
    }

    const accepted: LocalPhoto[] = []
    const rejected: string[] = []
    for (const file of Array.from(files).slice(0, room)) {
      try {
        const draft = await readLocalPhoto(file)
        accepted.push({ id: nextLocalPhotoId(), nombre: file.name.slice(0, 100), dataUri: draft.dataUri })
      } catch (reason) {
        rejected.push(reason instanceof Error ? reason.message : `«${file.name}» no se pudo usar.`)
      }
    }

    if (accepted.length > 0) {
      setLocalPhotos((current) => [...accepted, ...current])
      // Quedan dentro del proceso que está abierto, que es el que el usuario
      // está documentando. Se pueden deseleccionar como cualquier otra.
      setProcesses((current) => current.map((process) => {
        if (process.key !== active.key) return process
        const room2 = MAX_REPORT_IMAGES - (selectedCount + accepted.length)
        const take = room2 >= 0 ? accepted : accepted.slice(0, Math.max(0, MAX_REPORT_IMAGES - selectedCount))
        return { ...process, photos: [...process.photos, ...take.map((photo) => photo.id)] }
      }))
      setNotice(`${accepted.length} ${accepted.length === 1 ? 'fotografía añadida' : 'fotografías añadidas'} a ${active.name}.`)
    }
    if (files.length > room) {
      rejected.push(`Sólo caben ${MAX_LOCAL_PHOTOS} fotografías del equipo por reporte.`)
    }
    if (rejected.length > 0) setFormError(new Error(rejected.join(' ')))
  }

  function applyEdit(photoId: string, edit: PhotoEdit, dataUri: string) {
    setDerivatives((current) => {
      const next = { ...current }
      // Sin cambios no hay derivado: la fotografía vuelve a ser la original.
      if (!isEdited(edit) || !dataUri) delete next[photoId]
      else next[photoId] = { edit, dataUri }
      return next
    })
    setEditing(null)
  }

  const editorTarget = useMemo<PhotoEditorTarget | null>(() => {
    if (!editing) return null
    const source = sourceOf(editing)
    if (!source) return null
    const photo = gallery.find((item) => item.id === editing)
    return {
      id: editing,
      name: photo?.nombre || editing,
      source,
      remote: !editing.startsWith('local_'),
    }
    // `gallery` cubre a `photos` y `localPhotos`; `derivatives` no participa
    // porque el editor siempre parte del original.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, gallery])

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
      const photo = gallery.find((item) => item.id === photoId)
      const local = localPhotos.find((item) => item.id === photoId)
      // El derivado manda sobre el original; una foto del equipo sin editar
      // viaja tal cual se preparó al añadirla.
      const dataUri = derivatives[photoId]?.dataUri || local?.dataUri
      return {
        process_name: process.name,
        image_id: photoId,
        image_label: (photo?.nombre || `Fotografía ${photoId}`).slice(0, 100),
        ...(dataUri ? { data_uri: dataUri } : {}),
      }
    }))
    generatePhotoReport(order.id, {
      selected_images,
      structure_custom: structure.trim().slice(0, MAX_STRUCTURE_LENGTH),
      // Vacío significa «la fecha que ya tiene la OT»: no se inventa ninguna.
      ...(reportDate.trim() ? { date_custom: reportDate.trim().slice(0, MAX_DATE_LENGTH) } : {}),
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
    const source = displayOf(photo)
    const isLocal = photo.id.startsWith('local_')
    const edited = Boolean(derivatives[photo.id])
    return <li key={photo.id} className="report-photo-cell">
      <button
        type="button"
        className={`report-photo ${mine ? 'is-selected' : ''} ${takenElsewhere ? 'is-taken' : ''}`}
        onClick={() => toggle(photo.id)}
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
      {(isLocal || edited) && (
        <span className="report-photo__tag">
          {isLocal ? (edited ? 'Del equipo · editada' : 'Del equipo') : 'Editada'}
        </span>
      )}
      {/* Editar no altera la selección ni el proceso abierto: sólo abre el
          editor sobre esta fotografía. */}
      <button
        type="button"
        className="icon-button report-photo__edit"
        onClick={() => setEditing(photo.id)}
        aria-label={`Editar ${photo.nombre}`}
        title={`Editar ${photo.nombre}`}
      ><Icon name="edit" /></button>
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
          <button
            type="button"
            className="toolbar-tab"
            onClick={reloadDrive}
            disabled={reloading}
          >
            <Icon name="refresh" /> {reloading ? 'Recargando…' : 'Recargar Drive'}
          </button>
          <button
            type="button"
            className="toolbar-tab report-add-photo"
            onClick={() => fileInput.current?.click()}
            disabled={localPhotos.length >= MAX_LOCAL_PHOTOS}
            title={localPhotos.length >= MAX_LOCAL_PHOTOS
              ? `Máximo ${MAX_LOCAL_PHOTOS} fotografías del equipo`
              : undefined}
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
              void addLocalPhotos(event.target.files)
              event.target.value = ''
            }}
          />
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
        {/* Cabecera del documento. La OT no se modifica: esto es lo que se
            imprime en este reporte. */}
        <div className="report-meta">
          <label className="field">
            <span>Estructura</span>
            <input
              type="text"
              value={structure}
              maxLength={MAX_STRUCTURE_LENGTH}
              placeholder="Descripción impresa en el reporte"
              onChange={(event) => setStructure(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Fecha de inicio</span>
            <input
              type="text"
              value={reportDate}
              maxLength={MAX_DATE_LENGTH}
              onChange={(event) => setReportDate(event.target.value)}
            />
          </label>
        </div>
        {formError && <ApiErrorNotice error={formError} />}
        {notice && <p className="report-notice" role="status">{notice}</p>}
        {reportUrl && (
          <p className="photo-report-ready">
            <Icon name="reports" /> Reporte generado.{' '}
            <a href={reportUrl} target="_blank" rel="noopener noreferrer">Abrir en una pestaña nueva</a>
          </p>
        )}
        {loading && <LoadingState label="Consultando fotografías de la OT" />}
        {!loading && error && <ApiErrorState error={error} />}
        {!loading && !error && gallery.length === 0 && (
          <EmptyState
            title="Sin fotografías disponibles"
            message="Esta OT no tiene fotografías publicadas en su seguimiento."
          />
        )}
        {!loading && !error && gallery.length > 0 && (
          <ul className="report-photo-grid">{gallery.map(photoCard)}</ul>
        )}
      </div>

      {editorTarget && (
        <PhotoEditor
          key={editorTarget.id}
          photo={editorTarget}
          edit={derivatives[editorTarget.id]?.edit || NO_EDIT}
          onCancel={() => setEditing(null)}
          onApply={(edit, dataUri) => applyEdit(editorTarget.id, edit, dataUri)}
        />
      )}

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
