import { useEffect } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import { formatTime } from '../presence'
import type { AttendanceEventType } from '../types'

export interface AttendanceToast {
  id: string
  name: string
  type: AttendanceEventType
  occurredAt: string
  deviceName: string
}

const TOAST_LIFETIME_MS = 5_500

function ToastItem({ toast, onDismiss }: { toast: AttendanceToast; onDismiss: (id: string) => void }) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), TOAST_LIFETIME_MS)
    return () => window.clearTimeout(timer)
  }, [toast.id, onDismiss])

  const isIn = toast.type === 'IN'
  return (
    <li className={`att-toast ${isIn ? 'is-in' : 'is-out'}`}>
      <span className="att-toast__mark" aria-hidden="true" />
      <div className="att-toast__body">
        <strong>{toast.name} {isIn ? 'ingresó' : 'se retiró'}</strong>
        <span>{formatTime(toast.occurredAt)} · {toast.deviceName}</span>
      </div>
      <button type="button" className="att-toast__close" onClick={() => onDismiss(toast.id)} aria-label="Cerrar aviso">
        <Icon name="close" />
      </button>
    </li>
  )
}

/** Avisos flotantes de cada marcación nueva; desaparecen solos. */
export function AttendanceToasts({ toasts, onDismiss }: { toasts: AttendanceToast[]; onDismiss: (id: string) => void }) {
  return (
    <ol className="att-toasts" aria-live="polite" aria-label="Avisos de marcación">
      {toasts.map((toast) => <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />)}
    </ol>
  )
}
