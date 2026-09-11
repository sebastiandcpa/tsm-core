import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiClientError } from '../../../shared/api/client'
import { Icon } from '../../../shared/ui/Icon'
import {
  ApiErrorNotice, ApiErrorState, EmptyState, LoadingState,
} from '../../../shared/ui/PageState'
import { useCan, useSession } from '../../../shared/session'
import { useTablistKeys, tabStop } from '../../../shared/ui/useTablistKeys'
import {
  deleteOrderMessage, getOrderIncidents, getOrderWorkspace, sendOrderMessage,
} from '../api'
import { OrderMessageList } from './OrderMessageList'
import type { OrderIncident, WorkspaceEvent } from '../types'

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
 * seguimiento completo. Producción lo usa tal cual.
 */
export function OrderActivityCenter({ orderId }: { orderId: number }) {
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

  const [incidents, setIncidents] = useState<OrderIncident[] | null>(null)
  const [incidentsError, setIncidentsError] = useState<Error | null>(null)
  const incidentsRequested = useRef<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getOrderWorkspace(orderId, controller.signal)
      .then((workspace) => {
        setMessages(workspace.tracking.manual_messages)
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
      const created = await sendOrderMessage(orderId, draft.trim())
      setMessages((current) => [...current, created])
      setDraft('')
      setNotice('Mensaje publicado.')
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

  if (loading) return <LoadingState label="Cargando actividad de la OT" />
  if (error) return <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />

  const visibleTabs = TABS.filter((entry) => entry.id !== 'messages' || canViewMessages)

  return (
    <section className="surface order-activity" aria-label="Centro de actividad de la OT">
      <div className="workspace-toolbar order-activity__bar">
        <h2 className="order-activity__title">Centro de actividad</h2>
        <div
          className="toolbar-tabs"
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
              className={`toolbar-tab ${tab === entry.id ? 'is-active' : ''}`}
              onClick={() => selectTab(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      <div
        id="activity-panel"
        className="order-activity__panel"
        role="tabpanel"
        aria-labelledby={`activity-tab-${tab}`}
      >
        {actionError && <ApiErrorNotice error={actionError} />}
        {notice && <p className="workspace-success" role="status"><Icon name="success" /> {notice}</p>}

        {tab === 'messages' && (
          <div className="workspace-communication">
            <OrderMessageList
              messages={messages}
              currentUserId={session?.id}
              deletingId={deletingId}
              onDelete={canWriteMessages ? removeMessage : undefined}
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
                  onChange={(event) => { setDraft(event.target.value); setNotice('') }}
                  placeholder="Escribe una actualización para esta OT"
                />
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
                  >{sending ? 'Enviando…' : 'Enviar mensaje'}</button>
                </div>
              </form>
            )}
          </div>
        )}

        {tab === 'history' && (
          <div className="workspace-communication">
            {auditEvents.length === 0 ? (
              <EmptyState
                icon="activity"
                title="Sin historial"
                message="Todavía no hay eventos de auditoría registrados para esta OT."
              />
            ) : (
              <ol className="workspace-message-list" aria-label="Historial de la OT">
                {[...auditEvents].sort((left, right) => right.id - left.id).map((event) => (
                  <li key={event.id} className="workspace-message is-audit">
                    <div className="workspace-message__meta">
                      <strong>{event.usuario_nombre || 'Sistema'}</strong>
                      <time>{event.fecha || event.fecha_creacion || 'Fecha no informada'}</time>
                    </div>
                    <p>{event.mensaje}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {tab === 'incidents' && (
          incidentsError
            ? <ApiErrorState error={incidentsError} retry={() => {
              incidentsRequested.current = null
              setIncidentsError(null)
              setTab('incidents')
            }} />
            : incidents === null
              ? <LoadingState label="Cargando incidencias de la OT" />
              : incidents.length === 0
                ? <EmptyState
                  icon="warning"
                  title="Sin incidencias"
                  message="Esta OT no tiene incidencias registradas en producción."
                />
                : <ol className="workspace-incident-list" aria-label="Incidencias de la OT">
                  {incidents.map((incident) => (
                    <li key={incident.id} className="workspace-incident">
                      <div className="workspace-message__meta">
                        <strong>{incident.type || 'Incidencia'}</strong>
                        <time>{incident.reported_at || 'Fecha no informada'}</time>
                      </div>
                      <p>{incident.description}</p>
                      <dl className="workspace-incident__context">
                        {incident.lot_name && <div><dt>Lote</dt><dd>{incident.lot_name}</dd></div>}
                        {incident.component_code && <div><dt>Elemento</dt><dd>{incident.component_code}</dd></div>}
                        {incident.process_name && <div><dt>Proceso</dt><dd>{incident.process_name}</dd></div>}
                        {incident.reporter && <div><dt>Registró</dt><dd>{incident.reporter}</dd></div>}
                        {incident.state && <div><dt>Estado</dt><dd>{incident.state}</dd></div>}
                      </dl>
                      {incident.resolution && (
                        <p className="workspace-incident__resolution">{incident.resolution}</p>
                      )}
                    </li>
                  ))}
                </ol>
        )}
      </div>
    </section>
  )
}
