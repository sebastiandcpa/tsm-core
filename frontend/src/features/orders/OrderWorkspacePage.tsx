import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { useCan, useSession } from '../../shared/session'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorNotice, ApiErrorState, EmptyState, ErrorState, LoadingState, SkeletonObjectHeader } from '../../shared/ui/PageState'
import { ProgressBar } from '../../shared/ui/ProgressBar'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { OrderMessageList } from './components/OrderMessageList'
import { useDialogChrome } from '../../shared/ui/Modal'
import { useTablistKeys, tabStop } from '../../shared/ui/useTablistKeys'
import { PhotoReportDialog } from '../reports'
import {
  deleteOrderMessage,
  getOrderWorkspace,
  getOrderIncidents,
  publishTrackingDocuments,
  publishTrackingPhotos,
  unpublishTrackingDocument,
  unpublishTrackingPhoto,
  uploadAndPublishTrackingDocument,
  uploadAndPublishTrackingPhoto,
  sendOrderMessage,
} from './api'
import { orderEditPath, orderPath, productionOrderPath, useOrderRef } from './orderRef'
import { DrivePicker, groupByDay } from './components/DrivePicker'
import { DocumentPreviewModal } from './components/DocumentPreviewModal'
import { formatBusinessDateTime } from '../../shared/businessTime'
import { MediaWave } from './components/MediaWave'
import { PhotoLightbox } from './components/PhotoLightbox'
import type {
  DrivePickerMode,
  OrderIncident,
  OrderWorkspace,
  WorkspaceDocument,
  WorkspacePerson,
  WorkspacePhoto,
  WorkspaceSectionError,
  WorkspaceEvent,
} from './types'

type Tab = 'lots' | 'personnel' | 'photos' | 'plans' | 'other' | 'messages' | 'history' | 'incidents'
type DocumentCategory = 'planos' | 'otros'

const TABS: { id: Tab; label: string }[] = [
  { id: 'lots', label: 'Avance por lote' },
  { id: 'personnel', label: 'Personal' },
  { id: 'photos', label: 'Fotografías' },
  { id: 'plans', label: 'Planos' },
  { id: 'other', label: 'Otros documentos' },
]

const COMMUNICATION_TABS: { id: 'messages' | 'history' | 'incidents'; label: string }[] = [
  { id: 'messages', label: 'Mensajes' },
  { id: 'history', label: 'Historial' },
  { id: 'incidents', label: 'Incidencias' },
]

const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
const DOCUMENT_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.dwg,.dxf,.txt,.csv,.zip,.rar'

const SECTION_ALIASES: Record<Tab, string[]> = {
  lots: ['lots', 'avance_por_lote'],
  personnel: ['personnel', 'personal'],
  photos: ['photos', 'fotografias'],
  plans: ['planos', 'plans'],
  other: ['otros', 'other_documents'],
  messages: ['messages', 'mensajes', 'activity', 'actividad'],
  history: ['history', 'historial', 'activity', 'actividad'],
  incidents: ['incidents', 'incidencias'],
}

function asError(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason : new Error(fallback)
}

function sectionError(workspace: OrderWorkspace, tab: Tab): Error | null {
  const sources = [workspace.section_errors, workspace.tracking.section_errors]
  let value: WorkspaceSectionError | string | null | undefined
  for (const source of sources) {
    for (const key of SECTION_ALIASES[tab]) {
      if (source?.[key]) {
        value = source[key]
        break
      }
    }
    if (value) break
  }
  if (!value) return null
  if (typeof value === 'string') return new Error(value)
  return new ApiClientError(value.code || 'WORKSPACE_SECTION_UNAVAILABLE', value.message, value.status || 500)
}

function namedSectionError(workspace: OrderWorkspace, name: string): Error | null {
  const value = workspace.section_errors?.[name] || workspace.tracking.section_errors?.[name]
  if (!value) return null
  if (typeof value === 'string') return new Error(value)
  return new ApiClientError(value.code || 'WORKSPACE_SECTION_UNAVAILABLE', value.message, value.status || 500)
}

function documentRows(value: WorkspaceDocument[] | WorkspaceDocument | null): WorkspaceDocument[] {
  if (!value) return []
  return Array.isArray(value) ? value : [value]
}

function documentName(document: WorkspaceDocument) {
  return document.name || document.nombre || `Documento ${document.id}`
}

function formatDate(value?: string | null) {
  if (!value) return null
  // Operational instants are read against the plant's clock, not the viewer's.
  return formatBusinessDateTime(value) || value
}

/** The instant a photograph is filed under, whatever it turned out to mean. */
function photoDate(photo: WorkspacePhoto) {
  return photo.effective_date || photo.capture_date || photo.updated_at
}

/**
 * "Tomada 17 ago. 2026, 10:29 a. m." or "Subida 8 sep. 2026, 3:26 p. m."
 *
 * The card carries a single timestamp, so it has to say which one it is:
 * without the word, a capture date and a publication date are indistinguishable
 * and the gallery's ordering looks arbitrary.
 */
function photoMoment(photo: WorkspacePhoto) {
  const moment = formatDate(photoDate(photo))
  if (!moment) return null
  return `${photo.date_source === 'capture' ? 'Tomada' : 'Subida'} ${moment}`
}

function positionName(person: WorkspacePerson) {
  if (typeof person.principal_position === 'string') return person.principal_position
  if (person.principal_position && typeof person.principal_position === 'object') {
    return person.principal_position.name || person.principal_position.nombre || null
  }
  return person.position_name || person.position || null
}

function DriveSelectControl({
  kind,
  busy,
  onOpen,
}: {
  kind: 'photo' | 'plan' | 'document'
  busy: boolean
  onOpen: (trigger: HTMLButtonElement) => void
}) {
  // Google Drive stays the file truth: this opens the OT's own Drive folder so
  // an existing file can be published by reference instead of being uploaded
  // again. Nothing is requested until the operator asks for it.
  const label = kind === 'photo'
    ? 'Seleccionar fotografías de Drive'
    : kind === 'plan' ? 'Seleccionar plano de Drive' : 'Seleccionar documento de Drive'
  // The element itself is handed over so the dialog can give focus back to it,
  // the same way the production execution modal returns focus to its trigger.
  return <button type="button" className="button button--secondary" disabled={busy} onClick={(event) => onOpen(event.currentTarget)} aria-label={label}>
    <Icon name="orders" /> Seleccionar de Drive
  </button>
}

function UploadControl({
  kind,
  selected,
  busy,
  onSelect,
  onUpload,
}: {
  kind: 'photo' | 'plan' | 'document'
  selected: File | null
  busy: boolean
  onSelect: (file: File | null) => void
  onUpload: () => void
}) {
  const labels = kind === 'photo'
    ? { choose: 'Seleccionar fotografía', upload: 'Subir fotografía', accept: PHOTO_ACCEPT }
    : kind === 'plan'
      ? { choose: 'Seleccionar plano', upload: 'Subir plano', accept: DOCUMENT_ACCEPT }
      : { choose: 'Seleccionar documento', upload: 'Subir documento', accept: DOCUMENT_ACCEPT }

  function select(event: ChangeEvent<HTMLInputElement>) {
    onSelect(event.target.files?.[0] || null)
  }

  return <div className="workspace-upload" aria-label={labels.upload}>
    <label className={`button button--secondary workspace-upload__picker ${busy ? 'is-disabled' : ''}`}>
      <Icon name="document" /> {labels.choose}
      <input type="file" accept={labels.accept} disabled={busy} onChange={select} aria-label={labels.choose} />
    </label>
    <span className="workspace-upload__filename" title={selected?.name}>
      {selected ? selected.name : 'Ningún archivo seleccionado'}
    </span>
    <button type="button" className="button button--primary" disabled={busy || !selected} onClick={onUpload}>
      {/* One pending signal only: the animated cascade. A trailing ellipsis
          beside it read as a second indicator that never moved. */}
      {busy ? <><MediaWave compact label={`Subiendo ${selected?.name || 'archivo'}`} /> Subiendo</> : labels.upload}
    </button>
  </div>
}

function SectionBoundary({
  error,
  refreshing,
  retry,
  children,
}: {
  error: Error | null
  refreshing: boolean
  retry: () => void
  children: ReactNode
}) {
  if (refreshing) return <LoadingState label="Actualizando datos del seguimiento" />
  if (error) return <ApiErrorState error={error} retry={retry} />
  return <>{children}</>
}

/**
 * La URL de una OT es su número (AAAA-NNNN). Se resuelve aquí, una sola vez,
 * y el resto de la pantalla sigue trabajando con la clave interna.
 */
export function OrderWorkspacePage() {
  const { id, error, retry } = useOrderRef(orderPath)
  if (error) return <ApiErrorState error={error} retry={retry} />
  if (id === null) return <LoadingState label="Abriendo orden de trabajo" />
  return <OrderWorkspaceView key={id} orderId={id} />
}

function OrderWorkspaceView({ orderId }: { orderId: number }) {
  const numericOrderId = orderId
  const session = useSession()
  const canManageTracking = useCan('production.edit')
  const canViewMessages = useCan('messages.view')
  const canWriteMessages = useCan('messages.write')
  const [data, setData] = useState<OrderWorkspace | null>(null)
  const [tab, setTab] = useState<Tab>('lots')
  const [activityOpen, setActivityOpen] = useState(false)
  const [activityTrigger, setActivityTrigger] = useState<HTMLElement | null>(null)
  const [deletingMessageId, setDeletingMessageId] = useState<number | null>(null)
  const activityDialogRef = useRef<HTMLElement>(null)
  const tablistKeys = useTablistKeys()
  const [activityTab, setActivityTab] = useState<'messages' | 'history' | 'incidents'>('history')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [mutationError, setMutationError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [planFile, setPlanFile] = useState<File | null>(null)
  const [otherFile, setOtherFile] = useState<File | null>(null)
  const [removeArmed, setRemoveArmed] = useState<string | null>(null)
  const [photoReportOpen, setPhotoReportOpen] = useState<HTMLElement | null | true>(null)
  const [drivePicker, setDrivePicker] = useState<{ mode: DrivePickerMode; trigger: HTMLButtonElement | null } | null>(null)
  // A published photograph whose bytes Drive can no longer serve keeps its
  // name and its actions behind a neutral placeholder instead of the browser's
  // broken-image glyph.
  const [brokenPhotos, setBrokenPhotos] = useState<string[]>([])
  const [lightbox, setLightbox] = useState<{ photoId: WorkspacePhoto['id']; trigger: HTMLElement | null } | null>(null)
  const [documentPreview, setDocumentPreview] = useState<{ document: WorkspaceDocument; trigger: HTMLElement | null } | null>(null)
  const [messages, setMessages] = useState<WorkspaceEvent[]>([])
  const [messageDraft, setMessageDraft] = useState('')
  const [messageBusy, setMessageBusy] = useState(false)
  const [messageError, setMessageError] = useState<Error | null>(null)
  const [messageNotice, setMessageNotice] = useState('')
  const [incidents, setIncidents] = useState<OrderIncident[]>([])
  const [incidentsState, setIncidentsState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [incidentsError, setIncidentsError] = useState<Error | null>(null)
  const [incidentsReloadKey, setIncidentsReloadKey] = useState(0)
  const incidentsAttemptedOrder = useRef<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getOrderWorkspace(numericOrderId, controller.signal)
      .then((workspace) => {
        setData(workspace)
        setMessages([...workspace.tracking.manual_messages].sort((left, right) => left.id - right.id))
      })
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
          setError(asError(reason, 'No se pudo cargar el workspace de la OT.'))
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [numericOrderId, reloadKey])

  useEffect(() => {
    if (!activityOpen || activityTab !== 'incidents' || incidentsAttemptedOrder.current === numericOrderId) return
    const controller = new AbortController()
    incidentsAttemptedOrder.current = numericOrderId
    setIncidentsState('loading')
    setIncidentsError(null)
    getOrderIncidents(numericOrderId, controller.signal)
      .then((items) => {
        setIncidents(items)
        setIncidentsState('success')
      })
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
          setIncidentsError(asError(reason, 'No se pudieron cargar las incidencias de la OT.'))
          setIncidentsState('error')
        }
      })
    return () => controller.abort()
  }, [activityOpen, activityTab, incidentsReloadKey, numericOrderId])

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const content = messageDraft.trim()
    if (!content || messageBusy || !canWriteMessages) return
    setMessageBusy(true)
    setMessageError(null)
    setMessageNotice('')
    try {
      const created = await sendOrderMessage(numericOrderId, content)
      setMessages((current) => [...current, created])
      setMessageDraft('')
      setMessageNotice('Mensaje enviado.')
    } catch (reason) {
      setMessageError(asError(reason, 'No se pudo enviar el mensaje.'))
    } finally {
      setMessageBusy(false)
    }
  }

  async function refreshWorkspace() {
    setRefreshing(true)
    try {
      setData(await getOrderWorkspace(numericOrderId))
    } finally {
      setRefreshing(false)
    }
  }

  async function mutate(action: string, successMessage: string, operation: () => Promise<unknown>) {
    setBusyAction(action)
    setMutationError(null)
    setNotice('')
    setRemoveArmed(null)
    try {
      await operation()
      await refreshWorkspace()
      setNotice(successMessage)
    } catch (reason) {
      setMutationError(asError(reason, 'No se pudo actualizar el seguimiento de la OT.'))
    } finally {
      setBusyAction(null)
    }
  }

  async function mutatePhotos(
    action: string,
    successMessage: string,
    operation: () => Promise<{ photos: WorkspacePhoto[] }>,
  ) {
    // Publishing and withdrawing both answer with the OT's resulting photo
    // list, so the page applies it directly. Reloading the whole workspace to
    // learn something the response already carried is the round trip that made
    // "Retirar del seguimiento" feel slow.
    setBusyAction(action)
    setMutationError(null)
    setNotice('')
    setRemoveArmed(null)
    try {
      const result = await operation()
      setData((current) => (current
        ? { ...current, tracking: { ...current.tracking, photos: result.photos || [] } }
        : current))
      setNotice(successMessage)
    } catch (reason) {
      setMutationError(asError(reason, 'No se pudo actualizar el seguimiento de la OT.'))
    } finally {
      setBusyAction(null)
    }
  }

  function validateFile(file: File, kind: 'photo' | 'document') {
    const extension = `.${file.name.split('.').pop()?.toLowerCase() || ''}`
    const allowed = kind === 'photo'
      ? ['.jpg', '.jpeg', '.png', '.webp']
      : DOCUMENT_ACCEPT.split(',')
    if (!allowed.includes(extension)) {
      return new ApiClientError(
        'UNSUPPORTED_FILE_TYPE',
        kind === 'photo'
          ? 'Sube una fotografía JPG, PNG o WEBP.'
          : 'Sube un PDF, documento de Office, DWG, DXF, TXT, CSV, ZIP o RAR.',
        415,
      )
    }
    return null
  }

  function uploadPhoto() {
    if (!data || !photoFile) return
    const validationError = validateFile(photoFile, 'photo')
    if (validationError) { setMutationError(validationError); return }
    const photos = data.tracking.photos
    void mutatePhotos('photo-upload', 'Fotografía publicada y seguimiento actualizado.', async () => {
      const result = await uploadAndPublishTrackingPhoto(numericOrderId, photoFile, photos)
      setPhotoFile(null)
      return result
    })
  }

  function uploadDocument(category: DocumentCategory) {
    const file = category === 'planos' ? planFile : otherFile
    if (!file) return
    const validationError = validateFile(file, 'document')
    if (validationError) { setMutationError(validationError); return }
    void mutate(`${category}-upload`, `${category === 'planos' ? 'Plano' : 'Documento'} publicado y seguimiento actualizado.`, async () => {
      await uploadAndPublishTrackingDocument(
        numericOrderId,
        category,
        file,
        Boolean(data?.capabilities.tracking_documents_v2),
      )
      if (category === 'planos') setPlanFile(null)
      else setOtherFile(null)
    })
  }

  function publishFromDrive(mode: DrivePickerMode, driveFileIds: string[]) {
    if (driveFileIds.length === 0) return
    if (mode === 'photos') {
      void mutatePhotos('photos-drive', 'Fotografías publicadas desde Google Drive.', async () => {
        const result = await publishTrackingPhotos(numericOrderId, driveFileIds)
        setBrokenPhotos([])
        setDrivePicker(null)
        return result
      })
      return
    }
    const category: DocumentCategory = mode === 'drawings' ? 'planos' : 'otros'
    const noun = category === 'planos' ? 'Planos' : 'Documentos'
    void mutate(`${category}-drive`, `${noun} publicados desde Google Drive.`, async () => {
      await publishTrackingDocuments(
        numericOrderId,
        category,
        driveFileIds,
        Boolean(data?.capabilities.tracking_documents_v2),
      )
      setDrivePicker(null)
    })
  }

  async function removeMessage(message: WorkspaceEvent) {
    if (deletingMessageId !== null) return
    setDeletingMessageId(message.id)
    setMessageError(null)
    setMessageNotice('')
    try {
      await deleteOrderMessage(message.id)
      await refreshWorkspace()
      setMessageNotice('Mensaje eliminado.')
    } catch (reason) {
      setMessageError(asError(reason, 'No se pudo eliminar el mensaje.'))
    } finally {
      setDeletingMessageId(null)
    }
  }

  function retrySection() {
    void refreshWorkspace().catch((reason: unknown) => {
      setMutationError(asError(reason, 'No se pudo actualizar el seguimiento de la OT.'))
    })
  }

  // El cajón declaraba aria-modal sin atrapar el foco: el lector de pantalla
  // ocultaba el resto de la página mientras el foco seguía en el disparador.
  useDialogChrome(activityDialogRef, {
    onClose: () => setActivityOpen(false),
    returnFocus: activityTrigger,
    active: activityOpen,
  })

  if (loading) return <article className="page-stack order-workspace-page"><SkeletonObjectHeader /></article>
  if (error) return <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />
  if (!data) return <ErrorState message="OT no encontrada." retry={() => setReloadKey((key) => key + 1)} />

  const workspace = data
  const { order, tracking, capabilities } = workspace
  const plans = documentRows(workspace.documents.planos)
  const otherDocuments = documentRows(workspace.documents.otros)
  const publishedDriveIds: Record<DrivePickerMode, string[]> = {
    photos: tracking.photos.map((photo) => photo.drive_file_id).filter((id): id is string => Boolean(id)),
    drawings: plans.map((document) => document.drive_file_id).filter((id): id is string => Boolean(id)),
    documents: otherDocuments.map((document) => document.drive_file_id).filter((id): id is string => Boolean(id)),
  }
  const personnelError = sectionError(workspace, 'personnel')
  const personnelPositionError = namedSectionError(workspace, 'personnel_positions')
  const photosError = sectionError(workspace, 'photos')
  const lotsError = sectionError(workspace, 'lots')

  function renderLots() {
    return <SectionBoundary error={lotsError} refreshing={refreshing} retry={retrySection}>
      {tracking.lots.length === 0 ? (
        <EmptyState title="Sin lotes registrados" message="Esta OT todavía no tiene Packing Lists activos." />
      ) : <div className="workspace-list workspace-lot-list">
        {tracking.lots.map((lot) => <article className="workspace-row workspace-lot" key={lot.id}>
          <div className="workspace-lot__identity">
            <strong>{lot.name}</strong>
            <div className="workspace-lot__meta">
              <small>{lot.site || 'Sin site registrado'}</small>
              <small>{lot.component_count} elementos</small>
              <small>{lot.unit_count} unidades</small>
            </div>
          </div>
          <div className="workspace-lot__state">
            <span>Estado del lote</span>
            <StatusBadge status={lot.status} />
          </div>
          <div className="workspace-lot__progress">
            <div className="workspace-lot__progress-heading">
              <span>Avance {lot.name}</span>
              <strong>{lot.progress.toFixed(1)}%</strong>
            </div>
            <ProgressBar value={lot.progress} label={`Avance ${lot.name}`} showLabel={false} />
          </div>
          <dl className="workspace-lot__summary" aria-label={`Resumen operativo de ${lot.name}`}>
            <div><dt>completados</dt><dd>{lot.completed_count}</dd></div>
            <div><dt>en proceso</dt><dd>{lot.in_progress_count}</dd></div>
            <div><dt>pendientes</dt><dd>{lot.pending_count}</dd></div>
          </dl>
          {lot.processes && lot.processes.length > 0 && <details className="workspace-lot__detail">
            <summary>Ver detalle</summary>
            <div className="workspace-lot__processes">
              {lot.processes.map((process) => <div key={process.key}>
                <span>{process.name}</span><strong>{process.progress.toFixed(1)}%</strong><StatusBadge status={process.status} />
              </div>)}
            </div>
          </details>}
        </article>)}
      </div>}
    </SectionBoundary>
  }

  function renderPersonnel() {
    return <SectionBoundary error={personnelError} refreshing={refreshing} retry={retrySection}>
      <div className="workspace-section-stack">
      {personnelPositionError && <ApiErrorNotice error={personnelPositionError} />}
      {tracking.personnel.length === 0 ? (
        <EmptyState title="Sin personal relacionado" message="No hay asignaciones de producción asociadas a esta OT." />
      ) : <div className="workspace-list">
        {tracking.personnel.map((person, index) => <article className="workspace-row workspace-person" key={person.id || `${person.name}-${index}`}>
          <span className="workspace-person__avatar" aria-hidden="true">
            {person.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
          </span>
          <div>
            <strong>{person.name}</strong>
            <small>{positionName(person) || 'Sin puesto principal informado'}</small>
          </div>
          <span>{person.assignment_context || person.processes || 'Sin proceso asignado'}</span>
          <small>{person.component_count ?? 0} elementos · {person.lot_count ?? 0} lotes</small>
        </article>)}
      </div>}
      </div>
    </SectionBoundary>
  }

  function photoCard(photo: WorkspacePhoto) {
    const imageFailed = brokenPhotos.includes(String(photo.id))
    const pending = busyAction === `photo-${photo.id}`
    return <article className={`workspace-photo-card ${pending ? 'is-pending' : ''}`} key={photo.id} aria-busy={pending || undefined}>
      {/* Opens inside TSM Core. A card shows the Drive-rendered preview; the
          original is only fetched once the operator asks to see it. */}
      <button
        type="button"
        className="workspace-photo-card__open"
        onClick={(event) => setLightbox({ photoId: photo.id, trigger: event.currentTarget })}
        aria-label={`Ver ${photo.name}`}
      >
        {imageFailed
          ? <span className="workspace-photo-card__placeholder" data-testid={`workspace-photo-placeholder-${photo.id}`}>
              <Icon name="box" /><small>Vista previa no disponible</small>
            </span>
          : <img
              src={photo.thumbnail_url || photo.image_url}
              alt={photo.name}
              loading="lazy"
              decoding="async"
              onError={() => setBrokenPhotos((previous) => (
                previous.includes(String(photo.id)) ? previous : [...previous, String(photo.id)]
              ))}
            />}
        <strong>{photo.name}</strong>
      </button>
      {(photo.process || photo.context || photo.description) && <small>{photo.process || photo.context || photo.description}</small>}
      {/* One timestamp, and a word saying what it is: a Timestamp-app
          filename gives the moment of capture, anything else only reports
          when the operator published it. */}
      {(photoMoment(photo) || photo.uploaded_by) && <small>{photo.uploaded_by || 'Usuario no informado'}{photoMoment(photo) ? ` · ${photoMoment(photo)}` : ''}</small>}
      {canManageTracking && photo.drive_file_id && <button type="button" className="workspace-remove" disabled={Boolean(busyAction)} onClick={() => {
        const key = `photo-${photo.id}`
        if (removeArmed !== key) { setRemoveArmed(key); return }
        void mutatePhotos(key, 'Fotografía retirada del seguimiento.', () => unpublishTrackingPhoto(numericOrderId, photo.id, tracking.photos))
      }}>{pending
          ? <><MediaWave compact label={`Retirando ${photo.name}`} /> Retirando</>
          : removeArmed === `photo-${photo.id}` ? 'Confirmar retiro' : 'Retirar del seguimiento'}</button>}
    </article>
  }

  function renderPhotos() {
    // Photographs are the only tab with a chronological reading: they are
    // grouped by the Peru day they belong to, newest first. The server decides
    // what that day is — the instant in a Timestamp-app filename when there is
    // one, the publication date otherwise — so publishing an August photograph
    // in September does not move it to September.
    const photoDays = groupByDay(tracking.photos, photoDate)
    return <SectionBoundary error={photosError} refreshing={refreshing} retry={retrySection}>
      <div className="workspace-section-stack">
        {(capabilities.generate_photo_report || canManageTracking) && <div className="workspace-section-toolbar">
          {capabilities.generate_photo_report && <button type="button" className="button button--secondary" onClick={(event) => setPhotoReportOpen(event.currentTarget)}>
            <Icon name="reports" /> Reporte fotográfico
          </button>}
          {canManageTracking && <div className="workspace-source-actions">
            <DriveSelectControl kind="photo" busy={Boolean(busyAction)} onOpen={(trigger) => { setDrivePicker({ mode: 'photos', trigger }); setMutationError(null); setNotice('') }} />
            <UploadControl kind="photo" selected={photoFile} busy={busyAction === 'photo-upload'} onSelect={(file) => { setPhotoFile(file); setMutationError(null); setNotice('') }} onUpload={uploadPhoto} />
          </div>}
        </div>}
        {mutationError && <ApiErrorNotice error={mutationError} />}
        {notice && <p className="workspace-success" role="status"><Icon name="success" /> {notice}</p>}
        {tracking.photos.length === 0 ? (
          <EmptyState title="Sin fotografías publicadas" message="Esta OT todavía no tiene evidencia fotográfica publicada." />
        ) : <div className="workspace-photo-days">
          {photoDays.map((day) => {
            const dayId = `photo-day-${day.key}`
            return <section key={day.key} className="workspace-photo-day" aria-labelledby={dayId}>
              <header className={`workspace-photo-day__header ${day.dated ? '' : 'is-undated'}`}>
                <h3 className="workspace-photo-day__label" id={dayId}>{day.label}</h3>
                <span className="workspace-photo-day__count">{day.items.length}</span>
              </header>
              <div className="workspace-photo-grid">{day.items.map(photoCard)}</div>
            </section>
          })}
        </div>}
      </div>
    </SectionBoundary>
  }

  function renderDocuments(category: DocumentCategory) {
    const isPlans = category === 'planos'
    const rows = isPlans ? plans : otherDocuments
    const currentFile = isPlans ? planFile : otherFile
    const errorForSection = sectionError(workspace, isPlans ? 'plans' : 'other')
    return <SectionBoundary error={errorForSection} refreshing={refreshing} retry={retrySection}>
      <div className="workspace-section-stack">
        {canManageTracking && <div className="workspace-section-toolbar">
          <div className="workspace-source-actions">
            <DriveSelectControl kind={isPlans ? 'plan' : 'document'} busy={Boolean(busyAction)} onOpen={(trigger) => {
              setDrivePicker({ mode: isPlans ? 'drawings' : 'documents', trigger }); setMutationError(null); setNotice('')
            }} />
            <UploadControl kind={isPlans ? 'plan' : 'document'} selected={currentFile} busy={busyAction === `${category}-upload`} onSelect={(file) => {
              if (isPlans) setPlanFile(file)
              else setOtherFile(file)
              setMutationError(null); setNotice('')
            }} onUpload={() => uploadDocument(category)} />
          </div>
        </div>}
        {mutationError && <ApiErrorNotice error={mutationError} />}
        {notice && <p className="workspace-success" role="status"><Icon name="success" /> {notice}</p>}
        {rows.length === 0 ? (
          <EmptyState title={isPlans ? 'Sin planos publicados' : 'Sin otros documentos'} message={isPlans ? 'Esta OT todavía no tiene planos publicados.' : 'Esta OT todavía no tiene documentos generales publicados.'} />
        ) : <div className="workspace-list">
          {rows.map((document) => {
            const name = documentName(document)
            const updatedAt = formatDate(document.updated_at || document.fecha_actualizacion)
            const downloadUrl = document.download_url || `/api/seguimiento/documentos/${document.id}/descargar`
            return <article className="workspace-row workspace-document" key={document.id}>
              <Icon name="document" />
              <div>
                <strong>{name}</strong>
                <small>{isPlans ? 'Planos' : 'Otros documentos'} · {document.mime_type}</small>
                {(updatedAt || document.uploaded_by || document.folder_name) && <small>{document.uploaded_by || document.folder_name || 'Usuario no informado'}{updatedAt ? ` · ${updatedAt}` : ''}</small>}
              </div>
              <div className="workspace-document__actions">
                <button type="button" className="button button--secondary" onClick={(event) => {
                  setDocumentPreview({ document, trigger: event.currentTarget })
                }}><Icon name="view" /> Ver</button>
                <a className="button button--secondary" href={downloadUrl}><Icon name="download" /> Descargar</a>
                {canManageTracking && <button type="button" className="workspace-remove" disabled={Boolean(busyAction)} onClick={() => {
                  const key = `document-${category}-${document.id}`
                  if (removeArmed !== key) { setRemoveArmed(key); return }
                  void mutate(key, `${isPlans ? 'Plano' : 'Documento'} retirado del seguimiento.`, () => unpublishTrackingDocument(numericOrderId, category, document.id))
                }}>{removeArmed === `document-${category}-${document.id}` ? 'Confirmar retiro' : 'Retirar'}</button>}
              </div>
            </article>
          })}
        </div>}
      </div>
    </SectionBoundary>
  }

  function renderMessages() {
    return <SectionBoundary error={sectionError(workspace, 'messages')} refreshing={refreshing} retry={retrySection}>
      <div className="workspace-communication">
        <header className="workspace-communication__heading">
          <div><h3>Mensajes de la OT</h3><p>Conversación operativa en orden cronológico.</p></div>
        </header>
        <OrderMessageList
          messages={messages}
          currentUserId={session?.id}
          deletingId={deletingMessageId}
          onDelete={canWriteMessages ? removeMessage : undefined}
        />
        {canWriteMessages && <form className="workspace-message-composer" onSubmit={submitMessage}>
          <label htmlFor="order-message">Nuevo mensaje</label>
          <textarea
            id="order-message"
            value={messageDraft}
            maxLength={2000}
            rows={3}
            disabled={messageBusy}
            onChange={(event) => { setMessageDraft(event.target.value); setMessageError(null); setMessageNotice('') }}
            placeholder="Escribe una actualización para esta OT"
          />
          <div className="workspace-message-composer__footer">
            <small>{session?.display_name ? `Se publicará como ${session.display_name}` : 'El autor quedará registrado'} · {messageDraft.length}/2000</small>
            <button type="submit" className="button button--primary" disabled={messageBusy || !messageDraft.trim()}>
              {messageBusy ? 'Enviando…' : 'Enviar mensaje'}
            </button>
          </div>
          {messageError && <ApiErrorNotice error={messageError} />}
          {messageNotice && <p className="workspace-success" role="status"><Icon name="success" /> {messageNotice}</p>}
        </form>}
      </div>
    </SectionBoundary>
  }

  function renderHistory() {
    const events = [...tracking.audit_events].sort((left, right) => right.id - left.id)
    return <SectionBoundary error={sectionError(workspace, 'history')} refreshing={refreshing} retry={retrySection}>
      <div className="workspace-communication">
        <header className="workspace-communication__heading">
          <div><h3>Historial de la OT</h3><p>Registro de auditoría de solo lectura, más reciente primero.</p></div>
        </header>
        {events.length === 0 ? <EmptyState title="Sin historial" message="Aún no hay movimientos de auditoría registrados para esta OT." /> : (
          <ol className="workspace-timeline" aria-label="Historial de auditoría">
            {events.map((event) => <li key={event.id} className="workspace-timeline__item">
              <span className="workspace-timeline__marker" aria-hidden="true"><Icon name="activity" /></span>
              <div>
                <strong>{event.mensaje}</strong>
                <small>{event.usuario_nombre || 'Sistema'} · {event.fecha || formatDate(event.fecha_creacion) || 'Fecha no informada'}</small>
              </div>
            </li>)}
          </ol>
        )}
      </div>
    </SectionBoundary>
  }

  function renderIncidents() {
    if (incidentsState === 'loading' || incidentsState === 'idle') {
      return <div className="workspace-wave-state"><MediaWave label="Cargando incidencias de la OT" /><span aria-hidden="true">Cargando incidencias de la OT</span></div>
    }
    if (incidentsState === 'error' && incidentsError) {
      return <ApiErrorState error={incidentsError} retry={() => {
        incidentsAttemptedOrder.current = null
        setIncidentsState('idle')
        setIncidentsReloadKey((key) => key + 1)
      }} />
    }
    return <div className="workspace-communication">
      <header className="workspace-communication__heading">
        <div><h3>Incidencias de producción</h3><p>Consulta de solo lectura, más reciente primero.</p></div>
      </header>
      {incidents.length === 0 ? <EmptyState title="Sin incidencias" message="No hay incidencias de producción asociadas a esta OT." /> : (
        <ol className="workspace-incident-list" aria-label="Incidencias de producción">
          {incidents.map((incident) => <li className="workspace-incident" key={incident.id}>
            <div className="workspace-incident__topline">
              <strong>{incident.type}</strong>
              <div><span className={`workspace-severity workspace-severity--${incident.severity.toLowerCase()}`}>{incident.severity}</span><StatusBadge status={incident.state} /></div>
            </div>
            <p>{incident.description}</p>
            <dl className="workspace-incident__context">
              {incident.lot_name && <div><dt>Lote</dt><dd>{incident.lot_name}</dd></div>}
              {incident.component_code && <div><dt>Elemento</dt><dd>{incident.component_code}</dd></div>}
              {incident.process_name && <div><dt>Proceso</dt><dd>{incident.process_name}</dd></div>}
              <div><dt>Reportó</dt><dd>{incident.reporter}</dd></div>
              <div><dt>Fecha</dt><dd>{formatDate(incident.reported_at) || 'No informada'}</dd></div>
            </dl>
            {incident.resolution && <p className="workspace-incident__resolution"><strong>Resolución:</strong> {incident.resolution}</p>}
          </li>)}
        </ol>
      )}
    </div>
  }

  function content() {
    if (tab === 'lots') return renderLots()
    if (tab === 'personnel') return renderPersonnel()
    if (tab === 'photos') return renderPhotos()
    if (tab === 'plans') return renderDocuments('planos')
    return renderDocuments('otros')
  }

  function activityContent() {
    if (activityTab === 'messages') return renderMessages()
    if (activityTab === 'history') return renderHistory()
    return renderIncidents()
  }

  function selectActivityTab(nextTab: 'messages' | 'history' | 'incidents') {
    setActivityTab(nextTab)
    setMutationError(null)
    setNotice('')
    setRemoveArmed(null)
  }

  function selectTab(nextTab: Tab) {
    setTab(nextTab)
    setMutationError(null)
    setNotice('')
    setRemoveArmed(null)
  }

  return <article className="page-stack order-workspace-page" aria-labelledby="order-title">
    <header className="object-header object-header--workspace">
      <div className="object-header__main">
        <div className="object-header__title"><div className="object-header__identity"><h1 id="order-title">{order.number}</h1><StatusBadge status={order.status || 'Sin estado'} /></div><p>{order.client || 'Sin cliente'} · {order.description || 'Sin descripción registrada'}</p></div>
        <div className="page-header__actions">
          {capabilities.edit_ot && <Link className="button button--secondary" to={orderEditPath(order.number)}><Icon name="edit" /> Editar OT</Link>}
          {capabilities.open_production && <Link className="button button--primary" to={productionOrderPath(order.number)}><Icon name="production" /> Abrir producción</Link>}
        </div>
      </div>
      <aside className="object-header__aside" aria-label="Navegación de la OT">
        <Link className="back-link object-header__back" to="/orders"><Icon name="back" /> Volver al catálogo</Link>
        <button
          type="button"
          className={`button button--secondary object-header__activity ${activityOpen ? 'is-active' : ''}`}
          aria-haspopup="dialog"
          aria-expanded={activityOpen}
          onClick={(event) => { if (!canViewMessages && activityTab === 'messages') setActivityTab('history'); setActivityTrigger(event.currentTarget); setActivityOpen(true) }}
        ><Icon name="message" /> Centro de actividad</button>
      </aside>
    </header>

    <section className="summary-strip" aria-label="Indicadores de OT">
      {/* The bar carries its own label and value, which repeated the two lines
          above it verbatim. The cell keeps them; the bar shows only the track. */}
      <div className="summary-cell summary-cell--primary"><span>Avance general</span><strong>{tracking.overall_progress.toFixed(1)}%</strong><ProgressBar value={tracking.overall_progress} label="Avance general" showLabel={false} /></div>
      <div className="summary-cell"><span>Elementos</span><strong>{tracking.completed_count}<i>/{tracking.component_count}</i></strong><small>Completados / total</small></div>
      <div className="summary-cell"><span>Lotes</span><strong>{lotsError ? '—' : tracking.lot_count}</strong><small>{lotsError ? 'Datos no disponibles' : 'Registrados'}</small></div>
      <div className="summary-cell"><span>Personal</span><strong>{personnelError ? '—' : tracking.personnel.length}</strong><small>{personnelError ? 'Datos no disponibles' : 'Relacionado a la OT'}</small></div>
      <div className="summary-cell"><span>Fotografías</span><strong>{photosError ? '—' : tracking.photos.length}</strong><small>{photosError ? 'Datos no disponibles' : 'Publicadas'}</small></div>
    </section>

    <section className="surface">
      <header className="section-heading"><div><h2>Avance por proceso</h2><p>Resumen de consulta; la matriz editable está en Producción.</p></div></header>
      {tracking.processes.length > 0 ? <div className="workspace-process-grid">{tracking.processes.map((process) => <article key={process.key} className="workspace-process"><div><strong>{process.name}</strong><StatusBadge status={process.status} /></div><b>{process.progress.toFixed(1)}%</b><ProgressBar value={process.progress} label={process.name} /></article>)}</div> : <EmptyState title="Sin avance por proceso" message="No hay procesos aplicables o datos de avance para esta OT." />}
    </section>

    <section className="surface workspace-tracking-surface">
      <div className="workspace-tabbar">
        <div className="object-header__tabs workspace-tabbar__primary" role="tablist" aria-label="Contenido operativo" onKeyDown={tablistKeys}>{TABS.map((entry) => <button id={`order-tab-${entry.id}`} type="button" role="tab" tabIndex={tabStop(tab === entry.id)} aria-controls="order-workspace-panel" aria-selected={tab === entry.id} onClick={() => selectTab(entry.id)} className={`object-tab ${tab === entry.id ? 'is-active' : ''}`} key={entry.id}>{entry.label}</button>)}</div>
      </div>
      <div id="order-workspace-panel" className="object-workspace" role="tabpanel" aria-labelledby={`order-tab-${tab}`}>{content()}</div>
    </section>

    {activityOpen && <div className="activity-drawer" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setActivityOpen(false) }}>
      <aside ref={activityDialogRef} tabIndex={-1} className="activity-drawer__panel" role="dialog" aria-modal="true" aria-labelledby="activity-drawer-title">
        <header className="activity-drawer__header">
          <h2 id="activity-drawer-title">Centro de actividad</h2>
          <button type="button" className="activity-drawer__close" aria-label="Cerrar centro de actividad" onClick={() => setActivityOpen(false)}><Icon name="close" /></button>
        </header>
        <div className="activity-drawer__tabs" role="tablist" aria-label="Centro de actividad" onKeyDown={tablistKeys}>{COMMUNICATION_TABS.filter((entry) => entry.id !== 'messages' || canViewMessages).map((entry) => <button id={`order-tab-${entry.id}`} type="button" role="tab" tabIndex={tabStop(activityTab === entry.id)} aria-controls="activity-drawer-panel" aria-selected={activityTab === entry.id} onClick={() => selectActivityTab(entry.id)} className={`object-tab ${activityTab === entry.id ? 'is-active' : ''}`} key={entry.id}>{entry.label}</button>)}</div>
        <div id="activity-drawer-panel" className="activity-drawer__body" role="tabpanel" aria-labelledby={`order-tab-${activityTab}`}>{activityContent()}</div>
      </aside>
    </div>}

    {photoReportOpen && capabilities.generate_photo_report && <PhotoReportDialog
      order={{ id: order.id, number: order.number, client: order.client, description: order.description }}
      returnFocus={photoReportOpen === true ? null : photoReportOpen}
      onClose={() => setPhotoReportOpen(null)}
    />}

    {lightbox && <PhotoLightbox
      photos={tracking.photos}
      startId={lightbox.photoId}
      returnFocus={lightbox.trigger}
      onClose={() => setLightbox(null)}
    />}

    {documentPreview && <DocumentPreviewModal
      document={documentPreview.document}
      returnFocus={documentPreview.trigger}
      onClose={() => setDocumentPreview(null)}
    />}

    {drivePicker && canManageTracking && <DrivePicker
      orderId={numericOrderId}
      orderNumber={order.number}
      mode={drivePicker.mode}
      publishedIds={publishedDriveIds[drivePicker.mode]}
      busy={Boolean(busyAction && busyAction.endsWith('-drive'))}
      documentsV2={Boolean(capabilities.tracking_documents_v2)}
      returnFocus={drivePicker.trigger}
      onCancel={() => setDrivePicker(null)}
      onConfirm={(driveFileIds) => publishFromDrive(drivePicker.mode, driveFileIds)}
    />}
  </article>
}
