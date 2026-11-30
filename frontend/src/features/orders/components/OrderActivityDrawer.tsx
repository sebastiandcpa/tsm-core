import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../../../shared/ui/Icon'
import { useDialogChrome } from '../../../shared/ui/Modal'
import { OrderActivityCenter } from './OrderActivityCenter'

export function OrderActivityDrawer({
  orderId, onClose, returnFocus,
}: {
  orderId: number
  onClose: () => void
  returnFocus?: HTMLElement | null
}) {
  const dialog = useRef<HTMLElement>(null)
  useDialogChrome(dialog, { onClose, returnFocus })

  // Se monta en <body> para quedar siempre encima de la barra superior y del menú del celular.
  return createPortal(
    <div
      className="activity-drawer"
      role="presentation"
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <aside
        ref={dialog}
        tabIndex={-1}
        className="activity-drawer__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-activity-drawer-title"
      >
        <header className="activity-drawer__header">
          <h2 id="order-activity-drawer-title">Centro de actividad</h2>
          <button
            type="button"
            className="activity-drawer__close"
            aria-label="Cerrar centro de actividad"
            onClick={onClose}
          ><Icon name="close" /></button>
        </header>
        <div className="activity-drawer__body">
          {
}
          <OrderActivityCenter orderId={orderId} variant="drawer" />
        </div>
      </aside>
    </div>,
    document.body,
  )
}
