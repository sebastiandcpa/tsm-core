import { Icon } from '../../../shared/ui/Icon'
import { EmptyState } from '../../../shared/ui/PageState'
import { MESSAGE_LABELS } from '../../notifications/links'
import type { WorkspaceEvent } from '../types'
import { MessageReadsDisclosure } from './ImportantMessage'

interface OrderMessageListProps {
  messages: WorkspaceEvent[]
  currentUserId?: number | null
  deletingId?: number | null
  onDelete?: (message: WorkspaceEvent) => void
  emptyMessage?: string
  orderId?: number
}

function displayDate(message: WorkspaceEvent): string {
  if (message.fecha) return message.fecha
  if (!message.fecha_creacion) return 'Fecha no informada'
  const parsed = new Date(message.fecha_creacion)
  return Number.isNaN(parsed.getTime())
    ? message.fecha_creacion
    : parsed.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })
}

export function OrderMessageList({
  messages,
  currentUserId,
  deletingId,
  onDelete,
  emptyMessage = 'Todavía no se han registrado mensajes para esta OT.',
  orderId,
}: OrderMessageListProps) {
  if (messages.length === 0) {
    return <EmptyState icon={null} title="Sin mensajes" message={emptyMessage} />
  }

  return (
    <ol className="workspace-message-list" aria-label="Mensajes de la OT">
      {messages.map((message) => {
        const own = currentUserId != null && message.usuario_id === currentUserId
        const removable = Boolean(onDelete) && own
        const busy = deletingId === message.id
        return (
          <li key={message.id} className={`workspace-message${own ? ' is-own' : ''}${message.importante ? ' is-important' : ''}`}>
            {message.importante && <span className="workspace-message__tag">
              <Icon name="warning" /> {MESSAGE_LABELS[message.importante.etiqueta] || 'Aviso importante'}
            </span>}
            <div className="workspace-message__meta">
              <strong>{message.usuario_nombre || 'Usuario no informado'}</strong>
              <time>{displayDate(message)}</time>
              {removable && (
                <button
                  type="button"
                  className="workspace-message__remove"
                  disabled={busy}
                  onClick={() => onDelete?.(message)}
                  aria-label="Eliminar mi mensaje"
                  title="Eliminar mensaje"
                >
                  <Icon name="close" />
                </button>
              )}
            </div>
            <p>{message.mensaje}</p>
            {own && orderId !== undefined && message.importante && <MessageReadsDisclosure orderId={orderId} message={message} />}
          </li>
        )
      })}
    </ol>
  )
}
