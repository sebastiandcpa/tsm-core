import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { useCan, useSession } from '../../shared/session'
import { Icon, type IconName } from '../../shared/ui/Icon'
import { ApiErrorNotice, ApiErrorState, EmptyState, ErrorState, LoadingState, SkeletonObjectHeader } from '../../shared/ui/PageState'
import { ProgressBar } from '../../shared/ui/ProgressBar'
import { SectionHeading } from '../../shared/ui/SectionHeading'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { EditorialHeader, DEFAULT_HEADER_COVER, type HeaderCover } from './components/OrderEditorialHeader'
import { saveOrderHeaderPhoto } from './api'
import { OrderHistoryList } from './components/OrderHistoryList'
import { OrderIncidentList } from './components/OrderIncidentList'
import { OrderMessageList } from './components/OrderMessageList'
import { OrderNotificationMenu } from './components/OrderNotificationMenu'
import {
  EMPTY_IMPORTANT_DRAFT, ImportantMessageFields, newIdempotencyKey, useRecordImportantReads, type ImportantDraft,
} from './components/ImportantMessage'
import { PersonActivityRow } from './components/PersonActivityRow'
import { useDialogChrome } from '../../shared/ui/Modal'
import { useTablistKeys, tabStop } from '../../shared/ui/useTablistKeys'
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
import { orderEditPath, orderPath, photoReportPath, productionOrderPath, useOrderRef } from './orderRef'
import { DrivePicker, groupByDay } from './components/DrivePicker'
import { DocumentPreviewModal } from './components/DocumentPreviewModal'
import { OrderOriginSection } from './components/OrderOriginSection'
import { OrderScopeTab } from './scope/OrderScopeTab'
import { OrderLaborCard } from './components/OrderLaborCard'
import { OrderLaborTab } from '../labor/OrderLaborTab'
import { OrderSummaryPanel } from './components/OrderSummaryPanel'
import { OrderChapter, OrderReader } from './components/OrderReader'
import { OrderLotReader } from './components/OrderLotReader'
import './orderDetail.css'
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

type Tab = 'summary' | 'scope' | 'production' | 'lots' | 'personnel' | 'labor' | 'photos' | 'plans' | 'other' | 'messages' | 'history' | 'incidents'
type DocumentCategory = 'planos' | 'otros'

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'summary', label: 'Resumen', icon: 'info' },
  // Qué se fabrica y a dónde va: estructuras, sites y aclaraciones frente al
  // documento. Va junto al resumen porque se prepara antes de producir.
  { id: 'scope', label: 'Alcance', icon: 'box' },
  { id: 'production', label: 'Avance de producción', icon: 'activity' },
  { id: 'photos', label: 'Fotografías', icon: 'image' },
  { id: 'personnel', label: 'Personal asignado', icon: 'people' },
  // Quién está asignado y cuántas horas costó son preguntas distintas: la
  // asignación es responsabilidad, el tareo es esfuerzo pagado.
  { id: 'labor', label: 'Horas hombre', icon: 'timer' },
  { id: 'plans', label: 'Planos', icon: 'ruler' },
  { id: 'other', label: 'Otros documentos', icon: 'folder' },
  { id: 'incidents', label: 'Incidencias', icon: 'warning' },
  { id: 'history', label: 'Historial de cambios', icon: 'history' },
]

/**
 * Qué muestra cada pestaña, en una línea. Título e ícono son los de la propia
 * pestaña: el encabezado repite su nombre para que el bloque se lea solo.
 */
const TAB_DESCRIPTIONS: Partial<Record<Tab, string>> = {
  photos: 'Evidencia publicada de la OT, agrupada por el día en que se tomó.',
  personnel: 'Asignaciones de producción: rol, estado y sesión vigente de cada persona.',
  labor: 'Horas del tareo diario de la OT, por proceso y por persona.',
  plans: 'Planos publicados desde la carpeta de la OT en Drive.',
  other: 'Documentos generales publicados desde la carpeta de la OT en Drive.',
  incidents: 'Incidencias de producción de la OT, más reciente primero. Solo consulta.',
  history: 'Actividad esencial, más reciente primero. Las publicaciones repetidas se agrupan.',
}

function tabHeading(tab: Tab) {
  const entry = TABS.find((item) => item.id === tab)
  if (!entry) return null
  return <SectionHeading
    variant="inset"
    icon={entry.icon}
    id={`order-section-${tab}`}
    title={entry.label}
    description={TAB_DESCRIPTIONS[tab]}
  />
}

/** Debe coincidir con la animación de salida de la ventana de chat. */
const CHAT_EXIT_MS = 150

const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
const DOCUMENT_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.dwg,.dxf,.txt,.csv,.zip,.rar'

const SECTION_ALIASES: Record<Tab, string[]> = {
  summary: ['summary', 'resumen'],
  scope: ['scope', 'alcance'],
  production: ['lots', 'avance_por_lote'],
  lots: ['lots', 'avance_por_lote'],
  personnel: ['personnel', 'personal'],
  labor: ['labor', 'tareo', 'horas'],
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

interface ContentAccess { messages: boolean; photos: boolean; documents: boolean; scope: boolean }

/**
 * Qué contenido publicado puede leer la sesión. El servidor manda `null` en
 * lo que no puede leer y lo repite en `capabilities.view_*`; basta cualquiera
 * de las dos señales para esconderlo.
 */
function contentAccess(workspace: OrderWorkspace, canViewMessages: boolean, canPrepareScope: boolean): ContentAccess {
  const { tracking, capabilities } = workspace
  return {
    messages: canViewMessages && tracking.manual_messages !== null && capabilities.view_messages !== false,
    photos: tracking.photos !== null && capabilities.view_photos !== false,
    documents: workspace.documents !== null && capabilities.view_documents !== false,
    scope: canPrepareScope && capabilities.view_scope !== false,
  }
}

function tabAllowed(tab: Tab, access: ContentAccess) {
  if (tab === 'scope') return access.scope
  if (tab === 'photos') return access.photos
  if (tab === 'plans' || tab === 'other') return access.documents
  return true
}

/**
 * `?section=` de un aviso de la campana (docs/NOTIFICATIONS_CONTRACT.md §2.2):
 * la pestaña que abre. `messages` no es pestaña: abre la mensajería.
 */
function sectionTab(section: string | null, category: string | null): Tab | null {
  if (section === 'dates') return 'summary'
  if (section === 'photos') return 'photos'
  if (section === 'documents') return category === 'otros' ? 'other' : 'plans'
  if (section === 'incidents') return 'incidents'
  return null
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
      {labels.choose}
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
/** Optional presentation slot for the isolated design preview. Permissions and
 * callbacks remain owned by this page; the normal application uses its header. */
export type OrderHeaderPresentation = {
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
  const numericOrderId = orderId
  const session = useSession()
  const canManageTracking = useCan('production.edit')
  const canViewMessages = useCan('messages.view')
  const canPrepareScope = useCan('ot.scope.edit')
  const canViewDailyLabor = useCan('production.labor.view')
  const canViewLaborCost = useCan('production.labor_cost.view')
  const canViewLabor = canViewDailyLabor || canViewLaborCost
  // La pestaña de horas no se muestra deshabilitada a quien no puede verla:
  // simplemente no existe para él, igual que el resto de su contenido.
  const visibleTabs = TABS.filter((entry) => entry.id !== 'labor' || canViewLabor)
  const canWriteMessages = useCan('messages.write')
  const [data, setData] = useState<OrderWorkspace | null>(null)
  const [tab, setTab] = useState<Tab>('summary')
  const [searchParams] = useSearchParams()
  const appliedSection = useRef<string | null>(null)
  const [activityOpen, setActivityOpen] = useState(false)
  // La ventana sigue montada mientras se retira, para que el cierre tenga la
  // misma animación que la apertura en lugar de desaparecer de golpe.
  const [activityClosing, setActivityClosing] = useState(false)
  const [activityTrigger, setActivityTrigger] = useState<HTMLElement | null>(null)
  const [deletingMessageId, setDeletingMessageId] = useState<number | null>(null)
  const activityDialogRef = useRef<HTMLElement>(null)
  const tablistKeys = useTablistKeys()
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [mutationError, setMutationError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const [coverNotice, setCoverNotice] = useState('')
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [planFile, setPlanFile] = useState<File | null>(null)
  const [otherFile, setOtherFile] = useState<File | null>(null)
  const [removeArmed, setRemoveArmed] = useState<string | null>(null)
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
  const [important, setImportant] = useState<ImportantDraft>(EMPTY_IMPORTANT_DRAFT)
  // Una clave por borrador: reenviar tras un fallo no crea un segundo aviso.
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
    // Las incidencias pertenecen a su pestaña y se cargan solo al consultarla.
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
    const photos = data.tracking.photos ?? []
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
        const result = await publishTrackingPhotos(numericOrderId, driveFileIds, data?.tracking.photos ?? [])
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

  const closeActivity = useCallback(() => setActivityClosing(true), [])

  useEffect(() => {
    if (!activityClosing) return undefined
    const timer = window.setTimeout(() => {
      setActivityClosing(false)
      setActivityOpen(false)
    }, CHAT_EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [activityClosing])

  // Como un chat: al abrir o al llegar un mensaje, se ve lo más reciente abajo.
  useEffect(() => {
    if (!activityOpen) return
    const frame = window.requestAnimationFrame(() => {
      const list = activityDialogRef.current?.querySelector<HTMLElement>('.activity-drawer__body')
      if (list) list.scrollTop = list.scrollHeight
    })
    return () => window.cancelAnimationFrame(frame)
  }, [activityOpen, data])

  // La ventana de chat toma el foco al abrirse y lo devuelve al cerrarse, pero
  // no se declara modal: la OT sigue disponible detrás mientras se escribe.
  useDialogChrome(activityDialogRef, {
    onClose: closeActivity,
    returnFocus: activityTrigger,
    active: activityOpen && !activityClosing,
    // Ventana de chat: la OT sigue usable detrás, así que no se congela el
    // scroll —eso desplazaba la página entera al abrirla— ni se atrapa Tab.
    modal: false,
  })

  useRecordImportantReads(numericOrderId, messages, activityOpen && !activityClosing, session?.id)

  // Un aviso de la campana llega con `?section=`: se aplica una vez por
  // enlace, cuando la OT ya cargó y se sabe qué puede ver la sesión.
  useEffect(() => {
    const key = searchParams.toString()
    if (!data || !searchParams.get('section') || appliedSection.current === key) return
    appliedSection.current = key
    const section = searchParams.get('section')
    if (section === 'messages') {
      if (contentAccess(data, canViewMessages, canPrepareScope).messages) {
        setActivityClosing(false)
        setActivityOpen(true)
      }
      return
    }
    const next = sectionTab(section, searchParams.get('category'))
    if (next) setTab(next)
  }, [data, searchParams, canViewMessages, canPrepareScope])

  if (loading) return <article className="page-stack order-workspace-page"><SkeletonObjectHeader /></article>
  if (error) return <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />
  if (!data) return <ErrorState message="OT no encontrada." retry={() => setReloadKey((key) => key + 1)} />

  const workspace = data
  const { order, tracking, capabilities } = workspace
  // `null` es «sin permiso», no «vacío»: esas pestañas no existen para quien
  // no puede leerlas, en vez de decirle que no hay nada publicado.
  const access = contentAccess(workspace, canViewMessages, canPrepareScope)
  const photos = tracking.photos ?? []
  const plans = access.documents ? documentRows(workspace.documents?.planos ?? null) : []
  const otherDocuments = access.documents ? documentRows(workspace.documents?.otros ?? null) : []
  const shownTabs = visibleTabs.filter((entry) => tabAllowed(entry.id, access))
  const activeTab: Tab = tabAllowed(tab, access) ? tab : 'summary'
  const publishedDriveIds: Record<DrivePickerMode, string[]> = {
    photos: photos.map((photo) => photo.drive_file_id).filter((id): id is string => Boolean(id)),
    drawings: plans.map((document) => document.drive_file_id).filter((id): id is string => Boolean(id)),
    documents: otherDocuments.map((document) => document.drive_file_id).filter((id): id is string => Boolean(id)),
  }
  const personnelError = sectionError(workspace, 'personnel')
  const personnelPositionError = namedSectionError(workspace, 'personnel_positions')
  const photosError = sectionError(workspace, 'photos')
  const lotsError = sectionError(workspace, 'lots')

  function renderPersonnel() {
    return <SectionBoundary error={personnelError} refreshing={refreshing} retry={retrySection}>
      <div className="workspace-section-stack">
      {personnelPositionError && <ApiErrorNotice error={personnelPositionError} />}
      {tracking.personnel.length === 0 ? (
        <EmptyState icon={null} title="Sin personal relacionado" message="No hay asignaciones de producción asociadas a esta OT." />
      ) : <div className="workspace-list">
        {/* Resumen operativo por persona: rol, estado, sesión vigente y
            elementos, con los datos que producción ya registra. */}
        {tracking.personnel.map((person, index) => (
          <PersonActivityRow key={person.id || `${person.name}-${index}`} person={person} animated />
        ))}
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
        void mutatePhotos(key, 'Fotografía retirada del seguimiento.', () => unpublishTrackingPhoto(numericOrderId, photo.id, photos))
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
    const photoDays = groupByDay(photos, photoDate)
    return <SectionBoundary error={photosError} refreshing={refreshing} retry={retrySection}>
      <div className="workspace-section-stack">
        {(capabilities.generate_photo_report || canManageTracking) && <div className="workspace-section-toolbar">
          {capabilities.generate_photo_report && <Link className="button button--secondary" to={photoReportPath(order.number)}>
            <Icon name="reports" /> Reporte fotográfico
          </Link>}
          {canManageTracking && <div className="workspace-source-actions">
            <DriveSelectControl kind="photo" busy={Boolean(busyAction)} onOpen={(trigger) => { setDrivePicker({ mode: 'photos', trigger }); setMutationError(null); setNotice('') }} />
            <UploadControl kind="photo" selected={photoFile} busy={busyAction === 'photo-upload'} onSelect={(file) => { setPhotoFile(file); setMutationError(null); setNotice('') }} onUpload={uploadPhoto} />
          </div>}
        </div>}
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
          <EmptyState icon={null} title={isPlans ? 'Sin planos publicados' : 'Sin otros documentos'} message={isPlans ? 'Esta OT todavía no tiene planos publicados.' : 'Esta OT todavía no tiene documentos generales publicados.'} />
        ) : <div className="workspace-list">
          {rows.map((document, index) => {
            const name = documentName(document)
            const updatedAt = formatDate(document.updated_at || document.fecha_actualizacion)
            const downloadUrl = document.download_url || `/api/seguimiento/documentos/${document.id}/descargar`
            const entry = <article className="workspace-row workspace-document" key={document.id}>
              <span className="ot-file-index">{String(index + 1).padStart(2, '0')}</span>
              <span className="ot-file-format"><Icon name="document" /><small>{name.includes('.') ? name.split('.').at(-1)?.toUpperCase() : 'Archivo'}</small></span>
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
            return isPlans ? entry : <OrderChapter key={document.id} defaultOpen={index === 0} title={name} meta={updatedAt || 'Fecha no informada'}>{entry}</OrderChapter>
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
    return <div className="ot-detail__stack">
      <section className="surface workspace-tracking-surface" aria-labelledby="order-section-lots">
        <SectionHeading variant="inset" icon="table" id="order-section-lots" title="Packing Lists"
          description="Selecciona un lote para consultar sus elementos, situación y avance por proceso."
          actions={capabilities.open_production && <Link className="button button--primary" to={productionOrderPath(order.number)}><Icon name="production" /> Abrir producción</Link>} />
        <SectionBoundary error={lotsError} refreshing={refreshing} retry={retrySection}><OrderLotReader lots={tracking.lots} /></SectionBoundary>
      </section>
      <OrderChapter title="Avance general por proceso">
      <section className="surface" aria-labelledby="order-section-processes">
        <SectionHeading
          variant="inset"
          icon="activity"
          id="order-section-processes"
          title="Avance por proceso"
          description="Resumen de consulta; la matriz editable está en Producción por OT."
        />
        {tracking.processes.length > 0 ? <div className="workspace-process-grid">{tracking.processes.map((process) => <article key={process.key} className="workspace-process"><div><strong>{process.name}</strong><StatusBadge status={process.status} /></div><b>{process.progress.toFixed(1)}%</b><ProgressBar value={process.progress} label={process.name} showLabel={false} /></article>)}</div> : <EmptyState icon={null} title="Sin avance por proceso" message="No hay procesos aplicables o datos de avance para esta OT." />}
      </section>
      </OrderChapter>
    </div>
  }

  function content() {
    const tab = activeTab
    if (tab === 'summary') {
      return <OrderReader label="Consultar expediente de la OT" className="ot-summary-reader" items={[
        { id: 'information', label: 'Suministro y entrega', meta: 'Suministro, entrega y seguimiento', icon: 'info', content: <OrderSummaryPanel order={order} section="information" metrics={{ completed: tracking.completed_count, total: tracking.component_count, lots: lotsError ? null : tracking.lot_count, personnel: personnelError ? null : tracking.personnel.length }} /> },
        { id: 'dates', label: 'Fechas', meta: 'Documento, fabricación y despacho', icon: 'calendar', content: <OrderSummaryPanel order={order} section="dates" /> },
        { id: 'origin', label: 'Documento de origen', meta: 'Referencia, Sub-OT y características', icon: 'document', content: <OrderOriginSection origin={order.origin} orderClient={order.client} inOverview editPath={capabilities.edit_ot ? orderEditPath(order.number) : null} /> },
        ...(canViewLabor ? [{ id: 'hours', label: 'Horas registradas', meta: 'Tareo y esfuerzo de la OT', icon: 'timer' as IconName, content: <OrderLaborCard orderId={order.id} /> }] : []),
      ]} />
    }
    if (tab === 'scope') {
      // Se carga aparte: el alcance no viaja en el recurso del workspace.
      return <div className="ot-detail__summary"><OrderScopeTab orderId={order.id} presentation="reader" /></div>
    }
    if (tab === 'production' || tab === 'lots') return renderProduction()
    // El permiso se vuelve a consultar aquí: la pestaña puede alcanzarse por
    // un enlace directo sin haber pasado por la lista que la esconde.
    if (tab === 'labor' && canViewLabor) {
      return <section className="surface workspace-tracking-surface" aria-labelledby="order-section-labor">
        {tabHeading('labor')}
        <div className="object-workspace"><OrderLaborTab orderId={order.id} presentation="processes" /></div>
      </section>
    }
    const body = tab === 'personnel' ? renderPersonnel()
      : tab === 'photos' ? renderPhotos()
        : tab === 'plans' ? renderDocuments('planos')
          : tab === 'incidents' ? renderIncidents()
            : tab === 'history' ? renderHistory()
              : renderDocuments('otros')
    return <section className="surface workspace-tracking-surface" aria-labelledby={`order-section-${tab}`}>
      {tabHeading(tab)}
      <div className="object-workspace">{body}</div>
    </section>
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
    <OrderNotificationMenu orderId={order.id} orderNumber={order.number} editPath={capabilities.edit_ot ? orderEditPath(order.number) : null} />
    {capabilities.edit_ot && <Link className="button button--secondary" to={orderEditPath(order.number)}><Icon name="edit" /> Editar OT</Link>}
    {access.messages && <button type="button"
      className={`button button--primary object-header__activity ${activityOpen ? 'is-active' : ''}`}
      aria-haspopup="dialog" aria-expanded={activityOpen}
      onClick={(event) => { setActivityTrigger(event.currentTarget); setActivityClosing(false); setActivityOpen(true) }}
    ><Icon name="message" /> Mensajería</button>}
    <Link className="button button--secondary" to="/orders"><Icon name="back" /> Volver al catálogo</Link>
  </>

  const headerData: OrderHeaderPresentation = {
    number: order.number, status: order.status || 'Sin estado', client: order.client || 'Sin cliente',
    description: order.description || 'Sin descripción registrada', progress: tracking.overall_progress,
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
    // Refresh the audit without replacing newer cover state with a stale response.
    getOrderWorkspace(numericOrderId).then(workspace => setData(current => current ? { ...current, tracking: { ...current.tracking, audit_events: workspace.tracking.audit_events } } : current)).catch(() => {})
  }

  return <article className="page-stack order-workspace-page ot-detail" aria-labelledby="order-title">
    <nav className="ot-detail__crumbs" aria-label="Ruta">
      <Link to="/orders">Órdenes de trabajo</Link><span aria-hidden="true">›</span>
      <span aria-current="page">{order.number}</span>
    </nav>

    {renderHeader ? renderHeader(headerData) : <EditorialHeader data={headerData}
      orderId={numericOrderId}
      canEditPhoto={Boolean(capabilities.edit_header_photo)}
      cover={{ photo: coverPhoto, notice: coverNotice, save: saveCover }} />}

    <div className="ot-detail__tabs" role="tablist" aria-label="Contenido de la OT" onKeyDown={tablistKeys}>{shownTabs.map((entry) => <button id={`order-tab-${entry.id}`} type="button" role="tab" tabIndex={tabStop(activeTab === entry.id)} aria-controls="order-workspace-panel" aria-selected={activeTab === entry.id} onClick={() => selectTab(entry.id)} className={`ot-detail__tab ${activeTab === entry.id ? 'is-active' : ''}`} key={entry.id}><Icon name={entry.icon} />{entry.label}</button>)}</div>
    <label className="ot-detail__section-picker">Consultar sección<select aria-label="Sección de la OT" value={activeTab} onChange={(event) => selectTab(event.target.value as Tab)}>{shownTabs.map((entry) => <option value={entry.id} key={entry.id}>{entry.label}</option>)}</select></label>

    <div id="order-workspace-panel" className={`ot-detail__panel ot-detail__panel--${activeTab}`} role="tabpanel" aria-labelledby={`order-tab-${activeTab}`}>
      <div key={activeTab} className="ot-detail__section">{content()}</div>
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
