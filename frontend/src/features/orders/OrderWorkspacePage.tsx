import './orders.css'
import { SimpleProductionPanel } from '../production/components/SimpleProductionPanel'
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { ordersReturnTo } from './ordersListState'
import { ApiClientError } from '../../shared/api/client'
import { useCan, useSession } from '../../shared/session'
import { Icon, type IconName } from '../../shared/ui/Icon'
import { ApiErrorNotice, ApiErrorState, EmptyState, ErrorState, LoadingState, SkeletonObjectHeader } from '../../shared/ui/PageState'
import { ProgressBar } from '../../shared/ui/ProgressBar'
import { SectionHeading } from '../../shared/ui/SectionHeading'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { CoverEditor, DEFAULT_HEADER_COVER, type HeaderCover } from './components/OrderEditorialHeader'
import { OrderPackingProgress, OrderShareAction } from './components/OrderPackingProgress'
import { OrderMotionIcon } from './components/OrderMotionIcon'
import { OrderDetailHeader, OrderDetailIndicators, OrderDetailPhoto, OrderDetailPhotoViewer, OrderDetailReview, OrderDetailTabs, generalProgress, orderDetailTabs, type OrderDetailSection } from './components/OrderDetailChrome'
import { saveOrderHeaderPhoto } from './api'
import { OrderHistoryList } from './components/OrderHistoryList'
import { OrderIncidentList } from './components/OrderIncidentList'
import { OrderMessageList } from './components/OrderMessageList'
import { OrderNotificationMenu } from './components/OrderNotificationMenu'
import {
  EMPTY_IMPORTANT_DRAFT, ImportantMessageFields, newIdempotencyKey, useRecordImportantReads, type ImportantDraft,
} from './components/ImportantMessage'
import { OrderPersonnelReader } from './components/OrderPersonnelReader'
import { useDialogChrome } from '../../shared/ui/Modal'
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
import { orderEditPath, orderPath, orderReportsPath, productionOrderPath, useOrderRef } from './orderRef'
import { DrivePicker } from './components/DrivePicker'
import { groupByBusinessDay } from '../../shared/businessTime'
import { DocumentPreviewModal } from './components/DocumentPreviewModal'
import { OrderOriginSection } from './components/OrderOriginSection'
import { OrderLaborCard } from './components/OrderLaborCard'
import { OrderLaborTab } from '../labor/OrderLaborTab'
import { OrderSummaryPanel } from './components/OrderSummaryPanel'
import { OrderDispatchForm } from './OrderDispatchForm'
import { OrderChapter, OrderReader } from './components/OrderReader'
import { NO_THUMBNAIL, ReportCards } from './components/ReportCards'
import { OrderLotReader } from './components/OrderLotReader'
import './orderDetail.css'
import '../../styles/order-document-workspace.css'
import './orderWorkspaceRefresh.css'
import { formatBusinessDateTime } from '../../shared/businessTime'
import { MediaWave } from '../../shared/ui/MediaWave'
import { PhotoLightbox } from './components/PhotoLightbox'
import type {
  DrivePickerMode,
  OrderIncident,
  OrderWorkspace,
  WorkspaceDocument,
  WorkspacePhoto,
  WorkspaceSectionError,
  WorkspaceEvent,
} from './types'

type Tab = OrderDetailSection | 'messages'
type DocumentCategory = 'reportes' | 'otros'

const TAB_DESCRIPTIONS: Partial<Record<Tab, string>> = {
  photos: 'Evidencia publicada de la OT, agrupada por el día en que se tomó.',
  personnel: 'Asignaciones de producción: rol, estado y sesión vigente de cada persona.',
  labor: 'Horas del tareo diario de la OT, por proceso y por persona.',
  reports: 'Reportes publicados desde la carpeta REPORTE de la OT en Drive, uno por día.',
  other: 'Cualquier archivo relacionado con la OT, y sus reportes fotográficos.',
  incidents: 'Incidencias de producción de la OT, más reciente primero. Solo consulta.',
}

function tabHeading(tab: Tab, actions?: ReactNode) {
  const entry = orderDetailTabs.find((item) => item.id === tab)
  if (!entry) return null
  return <SectionHeading
    variant="inset"
    icon={entry.icon}
    id={`order-section-${tab}`}
    title={entry.label}
    description={TAB_DESCRIPTIONS[tab]}
    actions={actions}
  />
}

const CHAT_EXIT_MS = 150

const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
const DOCUMENT_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.dwg,.dxf,.txt,.csv,.zip,.rar'
/** Documentos admite cualquier archivo relacionado con la OT (imágenes incluidas). */
const ANY_DOCUMENT_ACCEPT = `${DOCUMENT_ACCEPT},.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.bmp,.tif,.tiff,.7z,.kmz,.kml,.skp,.step,.stp,.ifc,.odt,.ods,.rtf,.xml,.json`

const SECTION_ALIASES: Record<Tab | 'history', string[]> = {
  summary: ['summary', 'resumen'],
  progress: ['lots', 'avance_por_lote'],
  personnel: ['personnel', 'personal'],
  labor: ['labor', 'tareo', 'horas'],
  photos: ['photos', 'fotografias'],
  reports: ['reportes', 'reports', 'planos', 'plans'],
  other: ['otros', 'other_documents'],
  messages: ['messages', 'mensajes', 'activity', 'actividad'],
  history: ['history', 'historial', 'activity', 'actividad'],
  incidents: ['incidents', 'incidencias'],
}

function asError(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason : new Error(fallback)
}

function sectionError(workspace: OrderWorkspace, tab: keyof typeof SECTION_ALIASES): Error | null {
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

interface ContentAccess { messages: boolean; photos: boolean; documents: boolean }

function contentAccess(workspace: OrderWorkspace, canViewMessages: boolean): ContentAccess {
  const { tracking, capabilities } = workspace
  return {
    messages: canViewMessages && tracking.manual_messages !== null && capabilities.view_messages !== false,
    photos: tracking.photos !== null && capabilities.view_photos !== false,
    documents: workspace.documents !== null && capabilities.view_documents !== false,
  }
}

function tabAllowed(tab: Tab, access: ContentAccess) {
  if (tab === 'photos') return access.photos
  if (tab === 'reports' || tab === 'other') return access.documents
  return true
}

function sectionTab(section: string | null, category: string | null): Tab | null {
  if (section === 'scope' || section === 'alcance' || section === 'progress' || section === 'avance') return 'progress'
  if (section === 'dates' || section === 'summary' || section === 'resumen') return 'summary'
  if (section === 'photos') return 'photos'
  if (section === 'documents') return category === 'reportes' ? 'reports' : 'other'
  if (section === 'incidents') return 'incidents'
  return null
}

function documentName(document: WorkspaceDocument) {
  return document.name || document.nombre || `Documento ${document.id}`
}

function formatDate(value?: string | null) {
  if (!value) return null
  return formatBusinessDateTime(value) || value
}

function photoDate(photo: WorkspacePhoto) {
  return photo.effective_date || photo.capture_date || photo.updated_at
}

function photoMoment(photo: WorkspacePhoto) {
  const moment = formatDate(photoDate(photo))
  if (!moment) return null
  return `${photo.date_source === 'capture' ? 'Tomada' : 'Subida'} ${moment}`
}

function DriveSelectControl({
  kind,
  busy,
  onOpen,
}: {
  kind: 'photo' | 'report' | 'document'
  busy: boolean
  onOpen: (trigger: HTMLButtonElement) => void
}) {
  const label = kind === 'photo'
    ? 'Seleccionar fotografías de Drive'
    : kind === 'report' ? 'Seleccionar reporte de Drive' : 'Seleccionar documento de Drive'
  return <button type="button" className="button button--secondary" disabled={busy} onClick={(event) => onOpen(event.currentTarget)} aria-label={label}>
    Seleccionar de Drive
  </button>
}

function UploadControl({
  kind,
  selected,
  busy,
  onSelect,
  onUpload,
}: {
  kind: 'photo' | 'report' | 'document'
  selected: File | null
  busy: boolean
  onSelect: (file: File | null) => void
  onUpload: () => void
}) {
  const labels = kind === 'photo'
    ? { choose: 'Seleccionar fotografía', upload: 'Subir fotografía', accept: PHOTO_ACCEPT }
    : kind === 'report'
      ? { choose: 'Seleccionar reporte', upload: 'Subir reporte', accept: DOCUMENT_ACCEPT }
      : { choose: 'Seleccionar documento', upload: 'Subir documento', accept: ANY_DOCUMENT_ACCEPT }

  function select(event: ChangeEvent<HTMLInputElement>) {
    onSelect(event.target.files?.[0] || null)
  }

  return <div className="workspace-upload" aria-label={labels.upload}>
    <label className={`button button--secondary workspace-upload__picker ${busy ? 'is-disabled' : ''}`}>
      {labels.choose}
      <input type="file" accept={labels.accept} disabled={busy} onChange={select} aria-label={labels.choose} />
    </label>
    {selected && <span className="workspace-upload__filename" title={selected.name}>{selected.name}</span>}
    <button type="button" className="button button--primary" disabled={busy || !selected} onClick={onUpload}>
      {
}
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

export type OrderHeaderPresentation = {
  simpleSummary?: { total: number; done: number } | null
  number: string; status: string; client: string; description: string
  progress: number; completed: number; total: number
  lots: number | null; personnel: number | null; productionStart: string | null
  delivery?: string | null; documentQuantity?: number | string | null
  dates?: { label: string; value: string | null; source: string }[]
  actions: ReactNode
}

export function OrderWorkspacePage({ renderHeader }: { renderHeader?: (data: OrderHeaderPresentation) => ReactNode } = {}) {
  const { id, error, retry } = useOrderRef(orderPath)
  if (error) return <ApiErrorState error={error} retry={retry} />
  if (id === null) return <LoadingState label="Abriendo orden de trabajo" />
  return <OrderWorkspaceView key={id} orderId={id} renderHeader={renderHeader} />
}

function OrderWorkspaceView({ orderId, renderHeader }: { orderId: number; renderHeader?: (data: OrderHeaderPresentation) => ReactNode }) {
  const catalogPath = ordersReturnTo(useLocation().state)
  const numericOrderId = orderId
  const session = useSession()
  const canManageTracking = useCan('production.edit')
  const canShareProgress = Boolean(session?.roles.includes('administrador_sistema') && session.permissions.includes('ot.view'))
  const canReadPackingProgress = useCan('production.order.view')
  const canDispatch = useCan('ot.dispatch')
  const canViewMessages = useCan('messages.view')
  const canViewDailyLabor = useCan('production.labor.view')
  const canViewLaborCost = useCan('production.labor_cost.view')
  const canViewLabor = canViewDailyLabor || canViewLaborCost
  const canWriteMessages = useCan('messages.write')
  const [data, setData] = useState<OrderWorkspace | null>(null)
  const [tab, setTab] = useState<Tab | null>(null)
  const [searchParams] = useSearchParams()
  const appliedSection = useRef<string | null>(null)
  const [activityOpen, setActivityOpen] = useState(false)
  const [activityClosing, setActivityClosing] = useState(false)
  const [activityTrigger, setActivityTrigger] = useState<HTMLElement | null>(null)
  const [deletingMessageId, setDeletingMessageId] = useState<number | null>(null)
  const activityDialogRef = useRef<HTMLElement>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [mutationError, setMutationError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const [coverNotice, setCoverNotice] = useState('')
  const [coverEditorTrigger, setCoverEditorTrigger] = useState<HTMLButtonElement | null>(null)
  const [coverPreviewTrigger, setCoverPreviewTrigger] = useState<HTMLButtonElement | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [planFile, setPlanFile] = useState<File | null>(null)
  const [otherFile, setOtherFile] = useState<File | null>(null)
  const [removeArmed, setRemoveArmed] = useState<string | null>(null)
  const [drivePicker, setDrivePicker] = useState<{ mode: DrivePickerMode; trigger: HTMLButtonElement | null } | null>(null)
  const [brokenPhotos, setBrokenPhotos] = useState<string[]>([])
  const [lightbox, setLightbox] = useState<{ photoId: WorkspacePhoto['id']; trigger: HTMLElement | null } | null>(null)
  const [documentPreview, setDocumentPreview] = useState<{ document: WorkspaceDocument; trigger: HTMLElement | null } | null>(null)
  const [messages, setMessages] = useState<WorkspaceEvent[]>([])
  const [messageDraft, setMessageDraft] = useState('')
  const [messageBusy, setMessageBusy] = useState(false)
  const [messageError, setMessageError] = useState<Error | null>(null)
  const [messageNotice, setMessageNotice] = useState('')
  const [important, setImportant] = useState<ImportantDraft>(EMPTY_IMPORTANT_DRAFT)
  const messageKey = useRef<string | null>(null)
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
        setMessages([...(workspace.tracking.manual_messages ?? [])].sort((left, right) => left.id - right.id))
      })
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
          setError(asError(reason, 'No se pudo cargar la OT.'))
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [numericOrderId, reloadKey])

  useEffect(() => {
    if (tab !== 'incidents' || incidentsAttemptedOrder.current === numericOrderId) return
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
  }, [incidentsReloadKey, numericOrderId, tab])

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const content = messageDraft.trim()
    if (!content || messageBusy || !canWriteMessages) return
    setMessageBusy(true)
    setMessageError(null)
    setMessageNotice('')
    try {
      if (important.enabled && !messageKey.current) messageKey.current = newIdempotencyKey()
      const created = await sendOrderMessage(numericOrderId, content, important.enabled && messageKey.current
        ? { label: important.label, idempotencyKey: messageKey.current }
        : undefined)
      setMessages((current) => (current.some((item) => item.id === created.id) ? current : [...current, created]))
      setMessageDraft('')
      setImportant(EMPTY_IMPORTANT_DRAFT)
      messageKey.current = null
      setMessageNotice(important.enabled ? 'Aviso enviado.' : 'Mensaje enviado.')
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

  function validateFile(file: File, kind: 'photo' | 'document' | 'any') {
    const extension = `.${file.name.split('.').pop()?.toLowerCase() || ''}`
    const allowed = kind === 'photo'
      ? ['.jpg', '.jpeg', '.png', '.webp']
      : (kind === 'any' ? ANY_DOCUMENT_ACCEPT : DOCUMENT_ACCEPT).split(',')
    if (!allowed.includes(extension)) {
      return new ApiClientError(
        'UNSUPPORTED_FILE_TYPE',
        kind === 'photo'
          ? 'Sube una fotografía JPG, PNG o WEBP.'
          : kind === 'any'
            ? 'Sube un PDF, documento de Office, imagen, DWG, DXF, TXT, CSV, ZIP o RAR.'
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
    const photos = data.tracking.photos ?? []
    void mutatePhotos('photo-upload', 'Fotografía publicada y seguimiento actualizado.', async () => {
      const result = await uploadAndPublishTrackingPhoto(numericOrderId, photoFile, photos)
      setPhotoFile(null)
      return result
    })
  }

  function uploadDocument(category: DocumentCategory) {
    const file = category === 'reportes' ? planFile : otherFile
    if (!file) return
    const validationError = validateFile(file, category === 'otros' ? 'any' : 'document')
    if (validationError) { setMutationError(validationError); return }
    void mutate(`${category}-upload`, `${category === 'reportes' ? 'Reporte' : 'Documento'} publicado y seguimiento actualizado.`, async () => {
      await uploadAndPublishTrackingDocument(
        numericOrderId,
        category,
        file,
        Boolean(data?.capabilities.tracking_documents_v2),
      )
      if (category === 'reportes') setPlanFile(null)
      else setOtherFile(null)
    })
  }

  function publishFromDrive(mode: DrivePickerMode, driveFileIds: string[]) {
    if (driveFileIds.length === 0) return
    if (mode === 'photos') {
      void mutatePhotos('photos-drive', 'Fotografías publicadas desde Google Drive.', async () => {
        const result = await publishTrackingPhotos(numericOrderId, driveFileIds, data?.tracking.photos ?? [])
        setBrokenPhotos([])
        setDrivePicker(null)
        return result
      })
      return
    }
    const category: DocumentCategory = mode === 'reports' ? 'reportes' : 'otros'
    const noun = category === 'reportes' ? 'Reportes' : 'Documentos'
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

  const closeActivity = useCallback(() => setActivityClosing(true), [])

  useEffect(() => {
    if (!activityClosing) return undefined
    const timer = window.setTimeout(() => {
      setActivityClosing(false)
      setActivityOpen(false)
    }, CHAT_EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [activityClosing])

  useEffect(() => {
    if (!activityOpen) return
    const frame = window.requestAnimationFrame(() => {
      const list = activityDialogRef.current?.querySelector<HTMLElement>('.activity-drawer__body')
      if (list) list.scrollTop = list.scrollHeight
    })
    return () => window.cancelAnimationFrame(frame)
  }, [activityOpen, data])

  useDialogChrome(activityDialogRef, {
    onClose: closeActivity,
    returnFocus: activityTrigger,
    active: activityOpen && !activityClosing,
    modal: false,
  })

  useRecordImportantReads(numericOrderId, messages, activityOpen && !activityClosing, session?.id)

  useEffect(() => {
    const key = searchParams.toString()
    if (!data || !searchParams.get('section') || appliedSection.current === key) return
    appliedSection.current = key
    const section = searchParams.get('section')
    if (section === 'messages') {
      if (contentAccess(data, canViewMessages).messages) {
        setActivityClosing(false)
        setActivityOpen(true)
      }
      return
    }
    const next = sectionTab(section, searchParams.get('category'))
    if (next) setTab(next)
  }, [data, searchParams, canViewMessages])

  if (loading) return <article className="page-stack order-workspace-page"><SkeletonObjectHeader /></article>
  if (error) return <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />
  if (!data) return <ErrorState message="OT no encontrada." retry={() => setReloadKey((key) => key + 1)} />

  const workspace = data
  const { order, tracking, capabilities } = workspace
  const access = contentAccess(workspace, canViewMessages)
  const photos = tracking.photos ?? []
  const plans = access.documents ? documentRows(workspace.documents?.reportes ?? null) : []
  const otherDocuments = access.documents ? documentRows(workspace.documents?.otros ?? null) : []
  const hasPackingProgress = canReadPackingProgress && order.production_mode !== 'SIMPLE'
  const shownTabs = orderDetailTabs.filter(entry => tabAllowed(entry.id, access) && (entry.id !== 'labor' || canViewLabor))
  const activeTab = shownTabs.find(entry => entry.id === tab)?.id ?? (hasPackingProgress ? 'progress' : 'summary')
  const publishedDriveIds: Record<DrivePickerMode, string[]> = {
    photos: photos.map((photo) => photo.drive_file_id).filter((id): id is string => Boolean(id)),
    reports: plans.map((document) => document.drive_file_id).filter((id): id is string => Boolean(id)),
    documents: otherDocuments.map((document) => document.drive_file_id).filter((id): id is string => Boolean(id)),
  }
  const personnelError = sectionError(workspace, 'personnel')
  const personnelPositionError = namedSectionError(workspace, 'personnel_positions')
  const photosError = sectionError(workspace, 'photos')
  const lotsError = sectionError(workspace, 'progress')

  function renderPersonnel() {
    return <SectionBoundary error={personnelError} refreshing={refreshing} retry={retrySection}>
      <div className="workspace-section-stack">
      {personnelPositionError && <ApiErrorNotice error={personnelPositionError} />}
      <OrderPersonnelReader people={tracking.personnel} />
      </div>
    </SectionBoundary>
  }

  function photoCard(photo: WorkspacePhoto) {
    const imageFailed = brokenPhotos.includes(String(photo.id))
    const pending = busyAction === `photo-${photo.id}`
    return <article className={`workspace-photo-card ${pending ? 'is-pending' : ''}`} key={photo.id} aria-busy={pending || undefined}>
      {
}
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
      {

}
      {(photoMoment(photo) || photo.uploaded_by) && <small>{photo.uploaded_by || 'Usuario no informado'}{photoMoment(photo) ? ` · ${photoMoment(photo)}` : ''}</small>}
      {canManageTracking && photo.drive_file_id && <button type="button" className="workspace-remove" disabled={Boolean(busyAction)} onClick={() => {
        const key = `photo-${photo.id}`
        if (removeArmed !== key) { setRemoveArmed(key); return }
        void mutatePhotos(key, 'Fotografía retirada del seguimiento.', () => unpublishTrackingPhoto(numericOrderId, photo.id, photos))
      }}>{pending
          ? <><MediaWave compact label={`Retirando ${photo.name}`} /> Retirando</>
          : removeArmed === `photo-${photo.id}` ? 'Confirmar retiro' : 'Retirar del seguimiento'}</button>}
    </article>
  }

  function trackingSection(section: 'photos' | 'reports' | 'other' | 'incidents', body: ReactNode, actions?: ReactNode) {
    return <section className="surface workspace-tracking-surface ot-tracking-section" aria-labelledby={`order-section-${section}`}>
      {tabHeading(section, actions)}
      <div className="object-workspace">{body}</div>
    </section>
  }

  function renderPhotos() {
    const photoDays = groupByBusinessDay(photos, photoDate)
    const actions = canManageTracking && <>
      <DriveSelectControl kind="photo" busy={Boolean(busyAction)} onOpen={(trigger) => { setDrivePicker({ mode: 'photos', trigger }); setMutationError(null); setNotice('') }} />
      <UploadControl kind="photo" selected={photoFile} busy={busyAction === 'photo-upload'} onSelect={(file) => { setPhotoFile(file); setMutationError(null); setNotice('') }} onUpload={uploadPhoto} />
    </>
    return trackingSection('photos', <SectionBoundary error={photosError} refreshing={refreshing} retry={retrySection}>
      <div className="workspace-section-stack">
        {mutationError && <ApiErrorNotice error={mutationError} />}
        {notice && <p className="workspace-success" role="status"><Icon name="success" /> {notice}</p>}
        {photos.length === 0 ? (
          <EmptyState icon={null} title="Sin fotografías publicadas" message="Esta OT todavía no tiene evidencia fotográfica publicada." />
        ) : <div className="workspace-photo-days">
          {photoDays.map((day) => {
            const dayId = `photo-day-${day.key}`
            return <OrderChapter key={day.key} className={`workspace-photo-day ${day.dated ? '' : 'is-undated'}`}
              defaultOpen={day.key === photoDays[0].key}
              title={<h3 className="workspace-photo-day__label" id={dayId}>{day.label}</h3>}
              meta={`${day.items.length} ${day.items.length === 1 ? 'fotografía' : 'fotografías'}`}>
              <div className="workspace-photo-grid">{day.items.map(photoCard)}</div>
            </OrderChapter>
          })}
        </div>}
      </div>
    </SectionBoundary>, actions)
  }

  function renderDocuments(category: DocumentCategory) {
    const isPlans = category === 'reportes'
    const canCreateReport = !isPlans && capabilities.generate_photo_report
    const rows = isPlans ? plans : otherDocuments
    const currentFile = isPlans ? planFile : otherFile
    const errorForSection = sectionError(workspace, isPlans ? 'reports' : 'other')
    const actions = (canManageTracking || canCreateReport) && <>
      {canCreateReport && <Link className="button button--secondary" to={orderReportsPath(order.number)}>
        <Icon name="reports" /> Crear informe
      </Link>}
      {canManageTracking && <>
        <DriveSelectControl kind={isPlans ? 'report' : 'document'} busy={Boolean(busyAction)} onOpen={(trigger) => {
          setDrivePicker({ mode: isPlans ? 'reports' : 'documents', trigger }); setMutationError(null); setNotice('')
        }} />
        <UploadControl kind={isPlans ? 'report' : 'document'} selected={currentFile} busy={busyAction === `${category}-upload`} onSelect={(file) => {
          if (isPlans) setPlanFile(file)
          else setOtherFile(file)
          setMutationError(null); setNotice('')
        }} onUpload={() => uploadDocument(category)} />
      </>}
    </>
    return trackingSection(isPlans ? 'reports' : 'other', <SectionBoundary error={errorForSection} refreshing={refreshing} retry={retrySection}>
      <div className="workspace-section-stack">
        {mutationError && <ApiErrorNotice error={mutationError} />}
        {notice && <p className="workspace-success" role="status"><Icon name="success" /> {notice}</p>}
        {rows.length === 0 ? (
          <EmptyState icon={null} title={isPlans ? 'Sin reportes publicados' : 'Sin documentos'} message={isPlans ? 'Sube el reporte del día a la carpeta REPORTE de la OT en Drive y publícalo aquí.' : 'Esta OT todavía no tiene documentos publicados.'} />
        ) : <ReportCards
            label={isPlans ? 'Reportes por día' : 'Documentos de la OT'}
            reports={rows.map(document => {
              const name = documentName(document)
              return { id: document.id, name,
                date: document.updated_at || document.fecha_actualizacion || null, by: document.uploaded_by || document.folder_name,
                // ZIP, RAR y otros sin miniatura: la tarjeta muestra el formato.
                thumbnail: NO_THUMBNAIL.test(name) ? false : document.thumbnail_url ?? `/api/seguimiento/documentos/${document.id}/miniatura` }
            })}
            onOpen={(report, trigger) => {
              const document = rows.find(row => row.id === report.id)
              if (document) setDocumentPreview({ document, trigger })
            }}
            actions={(report) => {
              const key = `document-${category}-${report.id}`
              const document = rows.find(row => row.id === report.id)
              return <>
                <button type="button" className="button button--secondary" onClick={(event) => {
                  if (document) setDocumentPreview({ document, trigger: event.currentTarget })
                }}><Icon name="view" /> Ver</button>
                <a className="button button--secondary" href={document?.download_url || `/api/seguimiento/documentos/${report.id}/descargar`}><Icon name="download" /> Descargar</a>
                {canManageTracking && <button type="button" className="workspace-remove" disabled={Boolean(busyAction)} onClick={() => {
                  if (removeArmed !== key) { setRemoveArmed(key); return }
                  void mutate(key, `${isPlans ? 'Reporte' : 'Documento'} retirado del seguimiento.`, () => unpublishTrackingDocument(numericOrderId, category, report.id))
                }}>{removeArmed === key ? 'Confirmar retiro' : 'Retirar'}</button>}
              </>
            }} />}
      </div>
    </SectionBoundary>, actions)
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
          orderId={numericOrderId}
        />
        {canWriteMessages && <form className="workspace-message-composer" onSubmit={submitMessage}>
          <label htmlFor="order-message">Nuevo mensaje</label>
          <textarea
            id="order-message"
            value={messageDraft}
            maxLength={2000}
            rows={3}
            disabled={messageBusy}
            onChange={(event) => { setMessageDraft(event.target.value); setMessageError(null); setMessageNotice(''); messageKey.current = null }}
            placeholder="Escribe una actualización para esta OT"
          />
          <ImportantMessageFields id="order-message" value={important} disabled={messageBusy} onChange={(value) => { setImportant(value); messageKey.current = null }} />
          <div className="workspace-message-composer__footer">
            <small>{session?.display_name ? `Se publicará como ${session.display_name}` : 'El autor quedará registrado'} · {messageDraft.length}/2000</small>
            <button type="submit" className="button button--primary" disabled={messageBusy || !messageDraft.trim()}>
              {messageBusy ? 'Enviando…' : important.enabled ? 'Enviar aviso' : 'Enviar mensaje'}
            </button>
          </div>
          {messageError && <ApiErrorNotice error={messageError} />}
          {messageNotice && <p className="workspace-success" role="status"><Icon name="success" /> {messageNotice}</p>}
        </form>}
      </div>
    </SectionBoundary>
  }

  function renderHistory() {
    return <SectionBoundary error={sectionError(workspace, 'history')} refreshing={refreshing} retry={retrySection}>
      <OrderHistoryList events={tracking.audit_events} />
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
    return <OrderIncidentList incidents={incidents} presentation="cases" />
  }

  function renderProduction() {
    if (order.production_mode === 'SIMPLE') return <SimpleProductionPanel orderId={order.id} orderNumber={order.number} readOnly />
    return <div className="ot-detail__stack">
      <section className="surface workspace-tracking-surface" aria-labelledby="order-section-lots">
        <SectionHeading variant="inset" icon="table" id="order-section-lots" title="Packing Lists"
          description={capabilities.open_production ? 'Importa el Excel o actualiza la hoja de avance desde Producción.' : undefined}
          actions={capabilities.open_production && <Link className="button button--primary" to={productionOrderPath(order.number)}><Icon name="production" /> Abrir producción</Link>} />
        <SectionBoundary error={lotsError} refreshing={refreshing} retry={retrySection}><OrderLotReader lots={tracking.lots} /></SectionBoundary>
      </section>
      <section className="surface" aria-labelledby="order-section-processes">
        <SectionHeading
          variant="inset"
          icon="activity"
          id="order-section-processes"
          title="Historial de avance por proceso"
        />
        {tracking.processes.length > 0 ? <div className="workspace-process-grid">{tracking.processes.map((process) => <article key={process.key} className="workspace-process"><div><strong>{process.name}</strong><StatusBadge status={process.status} /></div><b>{process.progress.toFixed(1)}%</b><ProgressBar value={process.progress} label={process.name} showLabel={false} /></article>)}</div> : <EmptyState icon={null} title="Sin avance por proceso" message="No hay procesos aplicables o datos de avance para esta OT." />}
      </section>
    </div>
  }

  function content() {
    const tab = activeTab
    if (tab === 'progress' && !hasPackingProgress) return renderProduction()
    if (tab === 'progress') return <SectionBoundary error={lotsError} refreshing={refreshing} retry={retrySection}>
      <OrderPackingProgress orderId={order.id} lots={tracking.lots} review={review}
        productionAction={capabilities.open_production && <Link className="button button--secondary" to={productionOrderPath(order.number)}>
          Abrir producción
        </Link>} />
    </SectionBoundary>
    if (tab === 'summary') {
      return <OrderReader label="Consultar expediente de la OT" className="ot-summary-reader" items={[
        { id: 'information', label: 'Suministro y entrega', meta: 'Suministro, cantidad y destino', icon: 'info', content: <OrderSummaryPanel order={order} section="information" /> },
        { id: 'dates', label: 'Fechas', meta: 'Documento, fabricación y despacho', icon: 'calendar',
          content: <div className="ot-summary-schedule">
            <OrderSummaryPanel order={order} section="dates" />
            {canDispatch && <OrderDispatchForm key={numericOrderId} orderId={numericOrderId}
              onChanged={() => { void refreshWorkspace().catch(() => setMutationError(new Error('El despacho se guardó. Recarga la OT para actualizar sus fechas.'))) }} />}
          </div> },
        { id: 'origin', label: 'Documento de origen', meta: 'Referencia, Sub-OT y características', icon: 'document', content: <OrderOriginSection origin={order.origin} orderClient={order.client} inOverview editPath={capabilities.edit_ot ? orderEditPath(order.number) : null} /> },
        ...(canViewLabor ? [{ id: 'hours', label: 'Horas registradas', meta: 'Tareo y esfuerzo de la OT', icon: 'timer' as IconName, content: <OrderLaborCard orderId={order.id} /> }] : []),
      ]} />
    }
    if (tab === 'labor' && canViewLabor) {
      return <OrderLaborTab orderId={order.id} presentation="reader" />
    }
    if (tab === 'personnel') return renderPersonnel()
    if (tab === 'incidents') return incidentsState === 'success' && incidents.length
      ? renderIncidents()
      : trackingSection('incidents', renderIncidents())
    if (tab === 'photos') return renderPhotos()
    return renderDocuments(tab === 'reports' ? 'reportes' : 'otros')
  }

  function selectTab(nextTab: Tab) {
    setTab(nextTab)
    setMutationError(null)
    setNotice('')
    setRemoveArmed(null)
  }

  const productionStart = order.fechas?.fecha_inicio_fabricacion_configurada
  const kpiDate = (value: string) => new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
  const headerActions = <>
    <div className="ot-workspace__action-group ot-workspace__communication" role="group" aria-label="Comunicación de la OT">
      <OrderNotificationMenu orderId={order.id} orderNumber={order.number} editPath={capabilities.edit_ot ? orderEditPath(order.number) : null} />
      {access.messages && <button type="button" className="button button--secondary"
        aria-label="Mensajería" title="Mensajería" aria-haspopup="dialog"
        onClick={event => {
          setActivityTrigger(event.currentTarget)
          setActivityClosing(false)
          setActivityOpen(true)
        }}>
        <OrderMotionIcon name="message" /> <span className="ot-workspace__action-label">Mensajería</span>
      </button>}
    </div>
    <div className="ot-workspace__action-group" role="group" aria-label="Acciones de la OT">
      {canShareProgress && <OrderShareAction orderId={order.id} />}
      {capabilities.edit_ot && <Link className="button button--primary ot-workspace__management-action"
        aria-label="Editar OT" title="Editar OT" to={orderEditPath(order.number)} state={{ ordersReturnTo: catalogPath }}>
        <OrderMotionIcon name="edit" /> <span>Editar</span>
      </Link>}
      <Link className="button button--secondary ot-workspace__back-action" aria-label="Volver al catálogo"
        title="Volver al catálogo" to={catalogPath}>
        <OrderMotionIcon name="arrow-left-long" />
      </Link>
    </div>
  </>

  const general = generalProgress(tracking.overall_progress, tracking.packing_metrics)
  const headerData: OrderHeaderPresentation = {
    simpleSummary: order.production_mode === 'SIMPLE' ? order.simple_summary : null,
    number: order.number, status: order.status || 'Sin estado', client: order.client || 'Sin cliente',
    description: order.description || 'Sin descripción registrada', progress: general.progress,
    completed: tracking.completed_count, total: tracking.component_count,
    lots: lotsError ? null : tracking.lot_count, personnel: personnelError ? null : tracking.personnel.length,
    productionStart: productionStart ? kpiDate(productionStart) : null, actions: headerActions,
    delivery: order.origin?.lugar_entrega || order.site || null,
    documentQuantity: order.origin?.cantidad ?? null,
    dates: [
      { label: 'Inicio documental', value: order.origin?.doc_fecha_inicio ?? order.dates.doc_start, source: 'Documento de origen' },
      { label: 'Término documental', value: order.fechas?.fecha_termino_documental ?? order.origin?.comp_termino_original ?? null, source: order.fechas?.fecha_termino_documental_incierta ? 'Fecha original incierta' : 'Documento de origen' },
      { label: 'Inicio de fabricación', value: order.fechas?.fecha_inicio_fabricacion_configurada ?? null, source: 'Programación de fabricación' },
      { label: 'Término de fabricación', value: order.fechas?.fecha_fin_fabricacion_configurada ?? null, source: 'Programación de fabricación' },
      { label: 'Despacho planificado', value: order.fechas?.fecha_despacho_planificada ?? null, source: 'Programación de despacho' },
    ],
    }
  const savedCover = data.header_cover
  const coverPhoto: HeaderCover = savedCover
    ? { src: savedCover.kind === 'photo' ? savedCover.image_url : null, name: savedCover.name, x: savedCover.x, y: savedCover.y, zoom: savedCover.zoom, illustrative: false, driveFileId: savedCover.drive_file_id }
    : DEFAULT_HEADER_COVER
  async function saveCover(photo: HeaderCover) {
    const result = await saveOrderHeaderPhoto(numericOrderId, {
      kind: photo.src || photo.driveFileId ? 'photo' : 'none',
      name: photo.name, x: photo.x, y: photo.y, zoom: photo.zoom,
      expected_version: savedCover?.version ?? 0,
      ...(photo.src?.startsWith('data:') ? { image_data: photo.src } : {}),
      ...(photo.driveFileId ? { drive_file_id: photo.driveFileId } : {}),
    })
    setData(current => current ? { ...current, header_cover: result } : current)
    setCoverNotice(result.kind === 'photo' ? 'Foto de referencia publicada para esta OT.' : 'Cabecera sin foto guardada para esta OT.')
    getOrderWorkspace(numericOrderId).then(workspace => setData(current => current ? { ...current, tracking: { ...current.tracking, audit_events: workspace.tracking.audit_events } } : current)).catch(() => {})
  }

  const indicators = { progress: headerData.progress, byWeight: general.byWeight, lots: headerData.lots, personnel: headerData.personnel,
    completed: headerData.simpleSummary?.done ?? headerData.completed, total: headerData.simpleSummary?.total ?? headerData.total,
    simple: order.production_mode === 'SIMPLE' }
  const review = <OrderDetailReview statistics={<OrderDetailIndicators {...indicators} packing={tracking.packing_metrics} />} history={renderHistory()} />

  return <article className="page-stack order-workspace-page ot-detail ot-workspace" aria-labelledby="order-title">
    {renderHeader ? renderHeader(headerData) : <OrderDetailHeader number={order.number} status={order.status}
      description={headerData.description} client={headerData.client} notice={coverNotice}
      actions={headerActions}
      photo={<OrderDetailPhoto photo={coverPhoto.src ? { ...coverPhoto, src: coverPhoto.src } : null}
        onPreview={event => setCoverPreviewTrigger(event.currentTarget)}
        onEdit={capabilities.edit_header_photo ? event => setCoverEditorTrigger(event.currentTarget) : undefined} />}>
      <OrderDetailIndicators {...indicators} />
    </OrderDetailHeader>}

    <div className="ot-detail__workspace">
    <OrderDetailTabs tabs={shownTabs} active={activeTab} onSelect={selectTab}
      actions={(activeTab !== 'progress' || !hasPackingProgress || lotsError) ? review : undefined} />

    <div id="order-workspace-panel" className={`ot-detail__panel ot-detail__panel--${activeTab}`} role="tabpanel" aria-labelledby={`order-tab-${activeTab}`}>
      <div key={activeTab} className="ot-detail__section">{content()}</div>
    </div>

    </div>
    {activityOpen && <div className={`activity-drawer activity-drawer--chat ${activityClosing ? 'is-closing' : ''}`} role="presentation" onClick={(event) => { if (event.target === event.currentTarget) closeActivity() }}>
      <aside ref={activityDialogRef} tabIndex={-1} className="activity-drawer__panel" role="dialog" aria-labelledby="activity-drawer-title">
        <header className="activity-drawer__header">
          <h2 id="activity-drawer-title">Mensajería</h2>
          <button type="button" className="activity-drawer__close" aria-label="Cerrar mensajería" onClick={closeActivity}><Icon name="close" /></button>
        </header>
        <div className="activity-drawer__body">{renderMessages()}</div>
      </aside>
    </div>}

    {coverEditorTrigger && <CoverEditor photo={coverPhoto} number={order.number} orderId={order.id}
      returnFocus={coverEditorTrigger} onClose={() => setCoverEditorTrigger(null)}
      onSave={async (photo) => { await saveCover(photo); setCoverEditorTrigger(null) }} />}
    {coverPreviewTrigger && coverPhoto.src && <OrderDetailPhotoViewer src={coverPhoto.src}
      description={`Foto de cabecera de la OT: ${coverPhoto.name}`} trigger={coverPreviewTrigger} onClose={() => setCoverPreviewTrigger(null)} />}

    {lightbox && <PhotoLightbox
      photos={photos}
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
