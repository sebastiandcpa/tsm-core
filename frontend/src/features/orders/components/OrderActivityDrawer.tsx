import { useRef } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import { useDialogChrome } from '../../../shared/ui/Modal'
import { OrderActivityCenter } from './OrderActivityCenter'

/**
 * Centro de actividad de la OT como cajón flotante.
 *
 * No es una segunda implementación de la actividad: reúne las dos piezas que
 * ya existían —el marcado `.activity-drawer` que estrenó el espacio de trabajo
 * de la OT y el componente `OrderActivityCenter`, que es quien pide y pinta
 * mensajes, historial e incidencias— para que Producción por OT abra lo mismo
 * en vez de tenerlo desplegado al final de la página.
 *
 * El contenido se monta sólo mientras el cajón está abierto, de modo que la
 * matriz de producción no paga sus peticiones al cargar la página; al cerrar,
 * el foco vuelve al botón que lo abrió y la posición de scroll se conserva,
 * porque nunca se navegó a ninguna parte.
 */
export function OrderActivityDrawer({
  orderId, onClose, returnFocus,
}: {
  orderId: number
  onClose: () => void
  returnFocus?: HTMLElement | null
}) {
  const dialog = useRef<HTMLElement>(null)
  useDialogChrome(dialog, { onClose, returnFocus })

  return (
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
          {/* El encabezado ya nombra el cajón; el centro se dibuja sin el suyo
              y sin su tarjeta para no anidar dos superficies. */}
          <OrderActivityCenter orderId={orderId} variant="drawer" />
        </div>
      </aside>
    </div>
  )
}
