import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { useCan } from '../../shared/session'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorNotice, ApiErrorState, EmptyState, ErrorState, LoadingState, SkeletonObjectHeader } from '../../shared/ui/PageState'
import { ProgressBar } from '../../shared/ui/ProgressBar'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { PhotoReportDialog } from '../reports'
import {
  getOrderWorkspace,
  unpublishTrackingDocument,
  unpublishTrackingPhoto,
  uploadAndPublishTrackingDocument,
  uploadAndPublishTrackingPhoto,
} from './api'
import type {
  OrderWorkspace,
  WorkspaceDocument,
  WorkspacePerson,
  WorkspaceSectionError,
} from './types'

type Tab = 'lots' | 'personnel' | 'photos' | 'plans' | 'other' | 'activity'
type DocumentCategory = 'planos' | 'otros'

const TABS: { id: Exclude<Tab, 'activity'>; label: string }[] = [
  { id: 'lots', label: 'Avance por lote' },
  { id: 'personnel', label: 'Personal' },
  { id: 'photos', label: 'Fotografías' },
  { id: 'plans', label: 'Planos' },
  { id: 'other', label: 'Otros documentos' },
]

const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
const DOCUMENT_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.dwg,.dxf,.txt,.csv,.zip,.rar'

const SECTION_ALIASES: Record<Tab, string[]> = {
  lots: ['lots', 'avance_por_lote'],
  personnel: ['personnel', 'personal'],
  photos: ['photos', 'fotografias'],
  plans: ['planos', 'plans'],
  other: ['otros', 'other_documents'],
  activity: ['activity', 'actividad'],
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
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function positionName(person: WorkspacePerson) {
  if (typeof person.principal_position === 'string') return person.principal_position
  if (person.principal_position && typeof person.principal_position === 'object') {
    return person.principal_position.name || person.principal_position.nombre || null
  }
  return person.position_name || person.position || null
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
      {busy ? 'Subiendo…' : labels.upload}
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

export function OrderWorkspacePage() {
  const { orderId } = useParams()
  const numericOrderId = Number(orderId)
  const canManageTracking = useCan('production.edit')
  const [data, setData] = useState<OrderWorkspace | null>(null)
  const [tab, setTab] = useState<Tab>('lots')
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
  const [photoReportOpen, setPhotoReportOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getOrderWorkspace(numericOrderId, controller.signal)
      .then(setData)
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
          setError(asError(reason, 'No se pudo cargar el workspace de la OT.'))
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [numericOrderId, reloadKey])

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
    void mutate('photo-upload', 'Fotografía publicada y seguimiento actualizado.', async () => {
      await uploadAndPublishTrackingPhoto(numericOrderId, photoFile, data.tracking.photos)
      setPhotoFile(null)
    })
  }

  function uploadDocument(category: DocumentCategory) {
    const file = category === 'planos' ? planFile : otherFile
    if (!file) return
    const validationError = validateFile(file, 'document')
    if (validationError) { setMutationError(validationError); return }
    void mutate(`${category}-upload`, `${category === 'planos' ? 'Plano' : 'Documento'} publicado y seguimiento actualizado.`, async () => {
      await uploadAndPublishTrackingDocument(numericOrderId, category, file)
      if (category === 'planos') setPlanFile(null)
      else setOtherFile(null)
    })
  }

  function retrySection() {
    void refreshWorkspace().catch((reason: unknown) => {
      setMutationError(asError(reason, 'No se pudo actualizar el seguimiento de la OT.'))
    })
  }

  if (loading) return <article className="page-stack order-workspace-page"><SkeletonObjectHeader /></article>
  if (error) return <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />
  if (!data) return <ErrorState message="OT no encontrada." retry={() => setReloadKey((key) => key + 1)} />

  const workspace = data
  const { order, tracking, capabilities } = workspace
  const plans = documentRows(workspace.documents.planos)
  const otherDocuments = documentRows(workspace.documents.otros)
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
            <small>{lot.site || 'Sin site registrado'} · {lot.component_count} elementos · {lot.unit_count} unidades</small>
          </div>
          <StatusBadge status={lot.status} />
          <div className="workspace-lot__progress">
            <strong>{lot.progress.toFixed(1)}%</strong>
            <ProgressBar value={lot.progress} label={`Avance ${lot.name}`} />
          </div>
          <small>{lot.completed_count} completados · {lot.in_progress_count} en proceso · {lot.pending_count} pendientes</small>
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

  function renderPhotos() {
    return <SectionBoundary error={photosError} refreshing={refreshing} retry={retrySection}>
      <div className="workspace-section-stack">
        {(capabilities.generate_photo_report || canManageTracking) && <div className="workspace-section-toolbar">
          {capabilities.generate_photo_report && <button type="button" className="button button--secondary" onClick={() => setPhotoReportOpen(true)}>
            <Icon name="reports" /> Reporte fotográfico
          </button>}
          {canManageTracking && <UploadControl kind="photo" selected={photoFile} busy={busyAction === 'photo-upload'} onSelect={(file) => { setPhotoFile(file); setMutationError(null); setNotice('') }} onUpload={uploadPhoto} />}
        </div>}
        {mutationError && <ApiErrorNotice error={mutationError} />}
        {notice && <p className="workspace-success" role="status"><Icon name="success" /> {notice}</p>}
        {tracking.photos.length === 0 ? (
          <EmptyState title="Sin fotografías publicadas" message="Esta OT todavía no tiene evidencia fotográfica publicada." />
        ) : <div className="workspace-photo-grid">
          {tracking.photos.map((photo) => <article className="workspace-photo-card" key={photo.id}>
            <a href={photo.image_url} target="_blank" rel="noreferrer">
              <img src={photo.image_url} alt={photo.name} loading="lazy" />
              <strong>{photo.name}</strong>
            </a>
            {(photo.process || photo.context || photo.description) && <small>{photo.process || photo.context || photo.description}</small>}
            {(photo.updated_at || photo.uploaded_by) && <small>{photo.uploaded_by || 'Usuario no informado'}{photo.updated_at ? ` · ${formatDate(photo.updated_at)}` : ''}</small>}
            {canManageTracking && photo.drive_file_id && <button type="button" className="workspace-remove" disabled={Boolean(busyAction)} onClick={() => {
              const key = `photo-${photo.id}`
              if (removeArmed !== key) { setRemoveArmed(key); return }
              void mutate(key, 'Fotografía retirada del seguimiento.', () => unpublishTrackingPhoto(numericOrderId, photo.id, tracking.photos))
            }}>{removeArmed === `photo-${photo.id}` ? 'Confirmar retiro' : 'Retirar del seguimiento'}</button>}
          </article>)}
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
          <UploadControl kind={isPlans ? 'plan' : 'document'} selected={currentFile} busy={busyAction === `${category}-upload`} onSelect={(file) => {
            if (isPlans) setPlanFile(file)
            else setOtherFile(file)
            setMutationError(null); setNotice('')
          }} onUpload={() => uploadDocument(category)} />
        </div>}
        {mutationError && <ApiErrorNotice error={mutationError} />}
        {notice && <p className="workspace-success" role="status"><Icon name="success" /> {notice}</p>}
        {rows.length === 0 ? (
          <EmptyState title={isPlans ? 'Sin planos publicados' : 'Sin otros documentos'} message={isPlans ? 'Esta OT todavía no tiene planos publicados.' : 'Esta OT todavía no tiene documentos generales publicados.'} />
        ) : <div className="workspace-list">
          {rows.map((document) => {
            const name = documentName(document)
            const updatedAt = formatDate(document.updated_at || document.fecha_actualizacion)
            const previewUrl = document.preview_url || (document.previewable ? `/api/seguimiento/documentos/${document.id}/contenido` : null)
            const downloadUrl = document.download_url || `/api/seguimiento/documentos/${document.id}/descargar`
            return <article className="workspace-row workspace-document" key={document.id}>
              <Icon name="document" />
              <div>
                <strong>{name}</strong>
                <small>{isPlans ? 'Planos' : 'Otros documentos'} · {document.mime_type}</small>
                {(updatedAt || document.uploaded_by || document.folder_name) && <small>{document.uploaded_by || document.folder_name || 'Usuario no informado'}{updatedAt ? ` · ${updatedAt}` : ''}</small>}
              </div>
              <div className="workspace-document__actions">
                {previewUrl && <a className="button button--secondary" href={previewUrl} target="_blank" rel="noreferrer"><Icon name="view" /> Abrir</a>}
                <a className="button button--secondary" href={downloadUrl}><Icon name="download" /> Descargar</a>
                {canManageTracking && <button type="button" className="workspace-remove" disabled={Boolean(busyAction)} onClick={() => {
                  const key = `document-${category}-${document.id}`
                  if (removeArmed !== key) { setRemoveArmed(key); return }
                  void mutate(key, `${isPlans ? 'Plano' : 'Documento'} retirado del seguimiento.`, () => unpublishTrackingDocument(numericOrderId, category))
                }}>{removeArmed === `document-${category}-${document.id}` ? 'Confirmar retiro' : 'Retirar'}</button>}
              </div>
            </article>
          })}
        </div>}
      </div>
    </SectionBoundary>
  }

  function renderActivity() {
    const events = [
      ...tracking.manual_messages.map((event) => ({ ...event, source: 'manual' })),
      ...tracking.audit_events.map((event) => ({ ...event, source: 'audit' })),
    ]
    return <SectionBoundary error={sectionError(workspace, 'activity')} refreshing={refreshing} retry={retrySection}>
      {events.length === 0 ? <EmptyState title="Sin actividad registrada" message="Aún no hay movimientos en la bitácora de esta OT." /> : <div className="workspace-list">
        {events.map((event) => <article className="workspace-row" key={`${event.source}-${event.id}`}>
          <Icon name="activity" />
          <div><strong>{event.mensaje}</strong><small>{event.fecha || event.fecha_creacion || 'Fecha no informada'}</small></div>
        </article>)}
      </div>}
    </SectionBoundary>
  }

  function content() {
    if (tab === 'lots') return renderLots()
    if (tab === 'personnel') return renderPersonnel()
    if (tab === 'photos') return renderPhotos()
    if (tab === 'plans') return renderDocuments('planos')
    if (tab === 'other') return renderDocuments('otros')
    return renderActivity()
  }

  return <article className="page-stack order-workspace-page" aria-labelledby="order-title">
    <header className="object-header">
      <div className="object-header__nav"><Link className="back-link" to="/orders"><Icon name="back" /> Volver al catálogo</Link><StatusBadge status={order.status || 'Sin estado'} /></div>
      <div className="object-header__title"><h1 id="order-title">{order.number}</h1><p>{order.client || 'Sin cliente'} · {order.description || 'Sin descripción registrada'}</p></div>
      <div className="page-header__actions">
        <button type="button" className="button button--secondary" onClick={() => { setTab('activity'); setMutationError(null); setNotice('') }}><Icon name="activity" /> Actividad</button>
        {capabilities.edit_ot && <Link className="button button--secondary" to={`/orders/${order.id}/edit`}><Icon name="edit" /> Editar OT</Link>}
        {capabilities.open_production && <Link className="button button--primary" to={`/production/orders/${order.id}`}><Icon name="production" /> Abrir producción</Link>}
      </div>
    </header>

    <section className="summary-strip" aria-label="Indicadores de OT">
      <div className="summary-cell summary-cell--primary"><span>Avance general</span><strong>{tracking.overall_progress.toFixed(1)}%</strong><ProgressBar value={tracking.overall_progress} label="Avance general" /></div>
      <div className="summary-cell"><span>Elementos</span><strong>{tracking.completed_count}<i>/{tracking.component_count}</i></strong><small>Completados / total</small></div>
      <div className="summary-cell"><span>Lotes</span><strong>{lotsError ? '—' : tracking.lot_count}</strong><small>{lotsError ? 'Datos no disponibles' : 'Registrados'}</small></div>
      <div className="summary-cell"><span>Personal</span><strong>{personnelError ? '—' : tracking.personnel.length}</strong><small>{personnelError ? 'Datos no disponibles' : 'Relacionado a la OT'}</small></div>
      <div className="summary-cell"><span>Fotografías</span><strong>{photosError ? '—' : tracking.photos.length}</strong><small>{photosError ? 'Datos no disponibles' : 'Publicadas'}</small></div>
    </section>

    <section className="surface">
      <header className="section-heading"><div><h2>Avance por proceso</h2><p>Resumen de consulta; la matriz editable está en Producción.</p></div></header>
      {tracking.processes.length > 0 ? <div className="workspace-process-grid">{tracking.processes.map((process) => <article key={process.key} className="workspace-process"><div><strong>{process.name}</strong><StatusBadge status={process.status} /></div><b>{process.progress.toFixed(1)}%</b><ProgressBar value={process.progress} label={process.name} /></article>)}</div> : <EmptyState title="Sin avance por proceso" message="No hay procesos aplicables o datos de avance para esta OT." />}
    </section>

    <section className="surface">
      <div className="object-header__tabs" role="tablist">{TABS.map((entry) => <button type="button" role="tab" aria-selected={tab === entry.id} onClick={() => { setTab(entry.id); setMutationError(null); setNotice(''); setRemoveArmed(null) }} className={`object-tab ${tab === entry.id ? 'is-active' : ''}`} key={entry.id}>{entry.label}</button>)}</div>
      <div className="object-workspace" role="tabpanel">{content()}</div>
    </section>

    {photoReportOpen && capabilities.generate_photo_report && <PhotoReportDialog order={{ id: order.id, number: order.number, client: order.client, description: order.description }} onClose={() => setPhotoReportOpen(false)} />}
  </article>
}
