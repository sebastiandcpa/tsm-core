import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { formatBusinessDateTime } from '../../../shared/businessTime'
import { Icon } from '../../../shared/ui/Icon'
import { useDialogChrome } from '../../../shared/ui/Modal'

export interface SimpleProductionHistoryEvent {
  id: number
  command: string
  actor: string
  registered_at: string
  reason: string | null
}

const commands: Record<string, string> = {
  details: 'Responsable y fechas', 'add-item': 'Entregable agregado',
  'update-item': 'Entregable corregido', 'remove-item': 'Entregable retirado',
  record: 'Cantidades registradas', note: 'Observación del trabajo',
}

export function SimpleProductionHistoryDrawer({ orderNumber, history, onClose, returnFocus }: {
  orderNumber: string; history: SimpleProductionHistoryEvent[]; onClose: () => void; returnFocus: HTMLElement | null
}) {
  const dialog = useRef<HTMLElement>(null)
  useDialogChrome(dialog, { onClose, returnFocus })

  return createPortal(
    <div className="simple-history" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <aside ref={dialog} tabIndex={-1} className="simple-history__panel" role="dialog" aria-modal="true" aria-labelledby="simple-history-title">
        <header className="simple-history__heading">
          <div><h2 id="simple-history-title">Historial del trabajo</h2><p>{orderNumber} · {history.length} {history.length === 1 ? 'cambio registrado' : 'cambios registrados'}</p></div>
          <button type="button" className="button button--secondary simple-history__close" aria-label="Cerrar historial del trabajo" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="simple-history__body">
          {history.length ? <ol className="simple-history__events">{history.map((event) => <li key={event.id}>
            <div className="simple-history__event-title"><span className="simple-history__event-icon"><Icon name={event.command === 'note' ? 'message' : event.command === 'record' ? 'check' : 'edit'} /></span><h3>{commands[event.command] || event.command}</h3></div>
            <div className="simple-history__event-meta"><strong>{event.actor}</strong><time dateTime={event.registered_at}>{formatBusinessDateTime(event.registered_at)}</time></div>
            {event.reason && <p className="simple-history__reason">{event.reason}</p>}
          </li>)}</ol> : <p className="simple-history__empty">Todavía no hay cambios registrados en este trabajo.</p>}
        </div>
        <footer className="simple-history__footer"><Icon name="history" /><span>Registro de cambios y observaciones de esta OT.</span></footer>
      </aside>
    </div>, document.body,
  )
}
