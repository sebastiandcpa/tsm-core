import { useEffect, useRef, useState } from 'react'
import { getMessageReads, recordMessageReads } from '../../notifications/api'
import { MESSAGE_LABELS } from '../../notifications/links'
import type { MessageReads } from '../../notifications/types'
import { formatRelativeBusinessTime } from '../../../shared/businessTime'
import { Icon } from '../../../shared/ui/Icon'
import type { ImportantMessageLabel, WorkspaceEvent } from '../types'

export interface ImportantDraft {
  enabled: boolean
  label: ImportantMessageLabel
}

export const EMPTY_IMPORTANT_DRAFT: ImportantDraft = { enabled: false, label: 'FALTA_MATERIAL' }

/** Clave para que reenviar el mismo mensaje tras un fallo no cree otro aviso. */
export function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

/**
 * «Destacar como aviso» en el redactor de mensajes de una OT. Un mensaje
 * destacado llega a la campana de todos los que pueden leer los mensajes de
 * esa OT; uno corriente, no.
 */
export function ImportantMessageFields({ id, value, disabled, onChange }: {
  id: string
  value: ImportantDraft
  disabled?: boolean
  onChange: (value: ImportantDraft) => void
}) {
  return <div className="workspace-message-composer__important">
    <label>
      <input
        type="checkbox"
        checked={value.enabled}
        disabled={disabled}
        onChange={(event) => onChange({ ...value, enabled: event.target.checked })}
      />
      Destacar como aviso
    </label>
    {value.enabled && <>
      <select
        id={`${id}-label`}
        aria-label="Tipo de aviso"
        value={value.label}
        disabled={disabled}
        onChange={(event) => onChange({ ...value, label: event.target.value as ImportantMessageLabel })}
      >
        {Object.entries(MESSAGE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <small>Llega a la campana de quienes pueden leer los mensajes de esta OT.</small>
    </>}
  </div>
}

/**
 * Registra que el contenido de los mensajes importantes se mostró. Sólo
 * mientras la conversación está a la vista, una vez por mensaje, y nunca los
 * propios: leer no es aceptar ni resolver lo que el mensaje pide.
 */
export function useRecordImportantReads(orderId: number, messages: WorkspaceEvent[], active: boolean, currentUserId?: number | null) {
  const sent = useRef(new Set<number>())
  useEffect(() => {
    if (!active) return
    const pending = messages
      .filter((message) => message.importante && !message.mi_lectura && message.usuario_id !== currentUserId && !sent.current.has(message.id))
      .map((message) => message.id)
      .slice(0, 100)
    if (!pending.length) return
    pending.forEach((id) => sent.current.add(id))
    recordMessageReads(orderId, pending).catch(() => {
      // Se volverá a intentar la próxima vez que se muestre la conversación.
      pending.forEach((id) => sent.current.delete(id))
    })
  }, [orderId, messages, active, currentUserId])
}

/**
 * Confirmación de lectura para el autor: cuántos lo vieron y, al abrirla,
 * quiénes. El servidor sólo responde al autor; nadie más ve esta lista.
 */
export function MessageReadsDisclosure({ orderId, message }: { orderId: number; message: WorkspaceEvent }) {
  const [open, setOpen] = useState(false)
  const [reads, setReads] = useState<MessageReads | null>(null)
  const [error, setError] = useState<string | null>(null)
  const summary = message.lecturas
  const panelId = `message-reads-${message.id}`

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setError(null)
    getMessageReads(orderId, message.id, controller.signal)
      .then(setReads)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason.message : 'No se pudo consultar quién lo leyó.')
      })
    return () => controller.abort()
  }, [open, orderId, message.id])

  if (!summary) return null
  if (summary.destinatarios === 0 && summary.leidos === 0) {
    return <div className="workspace-message__reads"><small>Nadie más recibe los avisos de esta OT.</small></div>
  }
  return <div className="workspace-message__reads">
    <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)}>
      <Icon name="check" /> Leído por {summary.leidos} de {summary.destinatarios}
    </button>
    {open && <div id={panelId} className="workspace-message__reads-panel">
      {error && <p role="alert">{error}</p>}
      {!error && !reads && <p role="status">Consultando…</p>}
      {reads && <>
        {reads.read.length > 0 && <ul aria-label="Lo leyeron">
          {reads.read.map((person) => <li key={`r-${person.name}`}>
            <span>{person.name}{person.active ? '' : ' (inactivo)'}</span>
            <time dateTime={person.read_at}>{formatRelativeBusinessTime(person.read_at)}</time>
          </li>)}
        </ul>}
        {reads.pending.length > 0 && <>
          <p className="workspace-message__reads-heading">Falta leer</p>
          <ul aria-label="Falta leer">{reads.pending.map((person) => <li key={`p-${person.name}`}><span>{person.name}</span></li>)}</ul>
        </>}
        {!reads.read.length && !reads.pending.length && <p>Nadie más puede leer los mensajes de esta OT.</p>}
      </>}
    </div>}
  </div>
}
