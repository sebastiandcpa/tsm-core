import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiClientError } from '../../../shared/api/client'
import { Icon } from '../../../shared/ui/Icon'
import { ApiErrorNotice, ApiErrorState } from '../../../shared/ui/PageState'
import { MediaWave } from '../../../shared/ui/MediaWave'
import { useCan, useSession } from '../../../shared/session'
import { useTablistKeys, tabStop } from '../../../shared/ui/useTablistKeys'
import {
  deleteOrderMessage, getOrderIncidents, getOrderWorkspace, sendOrderMessage,
} from '../api'
import { OrderHistoryList } from './OrderHistoryList'
import { OrderIncidentList } from './OrderIncidentList'
import { OrderMessageList } from './OrderMessageList'
import {
  EMPTY_IMPORTANT_DRAFT, ImportantMessageFields, newIdempotencyKey, useRecordImportantReads, type ImportantDraft,
} from './ImportantMessage'
import type { OrderIncident, WorkspaceEvent } from '../types'

/**
 * Señal de espera del Centro de actividad, idéntica a la del espacio de
 * trabajo de la OT: la ola de tres puntos con su rótulo debajo.
 */
function ActivityWave({ label }: { label: string }) {
  return (
    <div className="workspace-wave-state">
      <MediaWave label={label} />
      <span aria-hidden="true">{label}</span>
    </div>
  )
}

type ActivityTab = 'messages' | 'history' | 'incidents'

const TABS: { id: ActivityTab; label: string }[] = [
  { id: 'messages', label: 'Mensajes' },
  { id: 'history', label: 'Historial' },
  { id: 'incidents', label: 'Incidencias' },
]

/**
 * Centro de actividad de una OT: mensajes, historial de auditoría e
 * incidencias.
 *
 * Es autónomo —pide sus propios datos— para poder montarse en cualquier
 * espacio de trabajo de la OT sin que la página anfitriona tenga que cargar el
 * seguimiento completo.
 *
 * `variant` sólo cambia el envoltorio: `section` es la tarjeta con su título,
 * y `drawer` lo dibuja desnudo dentro del cajón flotante, cuyo encabezado ya
 * nombra la superficie. El contenido, las peticiones y los permisos son los
 * mismos en los dos casos.
 */
export function OrderActivityCenter({ orderId, variant = 'section' }: {
  orderId: number
  variant?: 'section' | 'drawer'
}) {
  const session = useSession()
  const canViewMessages = useCan('messages.view')
  const canWriteMessages = useCan('messages.write')
  const tablistKeys = useTablistKeys()

  const firstTab: ActivityTab = canViewMessages ? 'messages' : 'history'
  const [tab, setTab] = useState<ActivityTab>(firstTab)
  const [messages, setMessages] = useState<WorkspaceEvent[]>([])
  const [auditEvents, setAuditEvents] = useState<WorkspaceEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [actionError, setActionError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const [important, setImportant] = useState<ImportantDraft>(EMPTY_IMPORTANT_DRAFT)
  const messageKey = useRef<string | null>(null)

  const [incidents, setIncidents] = useState<OrderIncident[] | null>(null)
  const [incidentsError, setIncidentsError] = useState<Error | null>(null)
  const incidentsRequested = useRef<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getOrderWorkspace(orderId, controller.signal)
      .then((workspace) => {
        setMessages(workspace.tracking.manual_messages ?? [])
        setAuditEvents(workspace.tracking.audit_events)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudo cargar la actividad de la OT.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [orderId, reloadKey])

  // Las incidencias se piden sólo al abrir su pestaña: son la consulta más
  // cara de las tres y la que menos se mira.
  useEffect(() => {
    if (tab !== 'incidents' || incidentsRequested.current === orderId) return
    incidentsRequested.current = orderId
    const controller = new AbortController()
    setIncidentsError(null)
    getOrderIncidents(orderId, controller.signal)
      .then(setIncidents)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        incidentsRequested.current = null
        setIncidentsError(reason instanceof Error ? reason : new Error('No se pudieron cargar las incidencias.'))
      })
    return () => controller.abort()
  }, [tab, orderId])

  const selectTab = useCallback((next: ActivityTab) => {
    setTab(next)
    setActionError(null)
    setNotice('')
  }, [])

  async function submitMessage(event: FormEvent) {
    event.preventDefault()
    if (sending || !draft.trim()) return // evita el doble envío
    setSending(true)
    setActionError(null)
    try {
      if (important.enabled && !messageKey.current) messageKey.current = newIdempotencyKey()
      const created = await sendOrderMessage(orderId, draft.trim(), important.enabled && messageKey.current
        ? { label: important.label, idempotencyKey: messageKey.current }
        : undefined)
      setMessages((current) => (current.some((item) => item.id === created.id) ? current : [...current, created]))
      setDraft('')
      setImportant(EMPTY_IMPORTANT_DRAFT)
      messageKey.current = null
      setNotice(important.enabled ? 'Aviso publicado.' : 'Mensaje publicado.')
    } catch (reason) {
      setActionError(reason instanceof Error ? reason : new Error('No se pudo enviar el mensaje.'))
    } finally {
      setSending(false)
    }
  }

  async function removeMessage(message: WorkspaceEvent) {
    if (deletingId !== null) return
    setDeletingId(message.id)
    setActionError(null)
    setNotice('')
    try {
      await deleteOrderMessage(message.id)
      setMessages((current) => current.filter((item) => item.id !== message.id))
      setNotice('Mensaje eliminado.')
    } catch (reason) {
      setActionError(reason instanceof ApiClientError
        ? reason
        : new Error('No se pudo eliminar el mensaje.'))
    } finally {
      setDeletingId(null)
    }
  }

  useRecordImportantReads(orderId, messages, tab === 'messages' && !loading, session?.id)

  // Misma señal de espera que el Centro de actividad del detalle de la OT: la
  // ola de tres puntos, no los puntos genéricos de página.
  if (loading) return <ActivityWave label="Cargando actividad de la OT" />
  if (error) return <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />

  const visibleTabs = TABS.filter((entry) => entry.id !== 'messages' || canViewMessages)
  const inDrawer = variant === 'drawer'

  function tablist(listClassName: string, buttonClassName: string) {
    return (
      <div
        className={listClassName}
        role="tablist"
        aria-label="Centro de actividad"
        onKeyDown={tablistKeys}
      >
        {visibleTabs.map((entry) => (
          <button
            key={entry.id}
            id={`activity-tab-${entry.id}`}
            type="button"
            role="tab"
            tabIndex={tabStop(tab === entry.id)}
            aria-selected={tab === entry.id}
            aria-controls="activity-panel"
            className={`${buttonClassName} ${tab === entry.id ? 'is-active' : ''}`}
            onClick={() => selectTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>
    )
  }

  return (
    <section
      className={inDrawer ? 'order-activity is-drawer' : 'surface order-activity'}
      aria-label="Centro de actividad de la OT"
    >
      {/* Las pestañas del cajón son exactamente las del Centro de actividad
          del detalle de la OT —`activity-drawer__tabs` con botones
          `object-tab`—, para que las dos superficies se vean iguales y no
          sólo parecidas. La variante de tarjeta conserva su barra con título. */}
      {!inDrawer && <div className="workspace-toolbar order-activity__bar">
        <h2 className="order-activity__title">Centro de actividad</h2>
        {tablist('toolbar-tabs', 'toolbar-tab')}
      </div>}
      {inDrawer && tablist('activity-drawer__tabs', 'object-tab')}

      <div
        id="activity-panel"
        className={inDrawer ? 'order-activity__panel is-drawer' : 'order-activity__panel'}
        role="tabpanel"
        aria-labelledby={`activity-tab-${tab}`}
      >
        {actionError && <ApiErrorNotice error={actionError} />}
        {notice && <p className="workspace-success" role="status"><Icon name="success" /> {notice}</p>}

        {tab === 'messages' && (
          <div className="workspace-communication">
            <header className="workspace-communication__heading">
              <div>
                <h3>Mensajes de la OT</h3>
                <p>Conversación operativa en orden cronológico.</p>
              </div>
            </header>
            <OrderMessageList
              messages={messages}
              currentUserId={session?.id}
              deletingId={deletingId}
              onDelete={canWriteMessages ? removeMessage : undefined}
              orderId={orderId}
            />
            {canWriteMessages && (
              <form className="workspace-message-composer" onSubmit={submitMessage}>
                <label htmlFor="production-order-message">Nuevo mensaje</label>
                <textarea
                  id="production-order-message"
                  value={draft}
                  maxLength={2000}
                  rows={3}
                  disabled={sending}
                  onChange={(event) => { setDraft(event.target.value); setNotice(''); messageKey.current = null }}
                  placeholder="Escribe una actualización para esta OT"
                />
                <ImportantMessageFields id="production-order-message" value={important} disabled={sending} onChange={(value) => { setImportant(value); messageKey.current = null }} />
                <div className="workspace-message-composer__footer">
                  <small>
                    {session?.display_name
                      ? `Se publicará como ${session.display_name}`
                      : 'El autor quedará registrado'} · {draft.length}/2000
                  </small>
                  <button
                    type="submit"
                    className="button button--primary"
                    disabled={sending || !draft.trim()}
                  >{sending ? 'Enviando…' : important.enabled ? 'Enviar aviso' : 'Enviar mensaje'}</button>
                </div>
              </form>
            )}
          </div>
        )}

        {tab === 'history' && <OrderHistoryList events={auditEvents} />}

        {tab === 'incidents' && (
          incidentsError
            ? <ApiErrorState error={incidentsError} retry={() => {
              incidentsRequested.current = null
              setIncidentsError(null)
              setTab('incidents')
            }} />
            : incidents === null
              ? <ActivityWave label="Cargando incidencias de la OT" />
              : <OrderIncidentList incidents={incidents} />
        )}
      </div>
    </section>
  )
}
