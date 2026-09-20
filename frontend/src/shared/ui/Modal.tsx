import { useEffect, useRef, type ReactNode } from 'react'

/**
 * Superficies modales compartidas.
 *
 * El patrón correcto ya existía en la aplicación —lightbox, preview de
 * documentos, picker de Drive, ejecución, editor de ruta y reporte
 * fotográfico lo implementaban igual— pero estaba escrito siete veces, y los
 * diálogos que NO lo tenían eran justamente los irreversibles: eliminar un
 * usuario, restablecer una contraseña de administrador, eliminar personal,
 * archivar un packing list. Declaraban `aria-modal` sin atrapar el foco, que
 * es peor que no declararlo: el lector de pantalla oculta el resto de la
 * página mientras el foco sigue fuera del diálogo.
 *
 * Este módulo extrae ese patrón para que exista en un solo lugar.
 */

const FOCUSABLE = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

interface DialogChromeOptions {
  /** Cierre solicitado por Escape. */
  onClose: () => void
  /** Control al que devolver el foco al cerrar. */
  returnFocus?: HTMLElement | null
  /**
   * Mientras hay una mutación en vuelo, Escape no cierra: los diálogos
   * destructivos ya deshabilitan sus botones de cancelar por el mismo motivo.
   */
  busy?: boolean
  /**
   * Falso mientras la superficie no está en pantalla. Necesario cuando el
   * diálogo aparece y desaparece dentro de un componente que permanece
   * montado, como el cajón del Centro de actividad.
   */
  active?: boolean
  /**
   * Falso para una superficie que no bloquea la página, como la ventana de
   * chat de la OT: no se congela el scroll de fondo —hacerlo quita la barra de
   * desplazamiento y desplaza toda la pantalla— ni se atrapa el tabulador.
   * Escape, el foco inicial y la devolución del foco se mantienen.
   */
  modal?: boolean
}

/**
 * Comportamiento de una superficie modal sobre un elemento ya existente:
 * foco inicial, trampa de Tab/Shift+Tab, Escape, bloqueo del scroll de fondo y
 * devolución del foco. Para marcado propio (por ejemplo un cajón lateral);
 * si la superficie es un modal centrado normal, usa <Modal>.
 */
export function useDialogChrome<T extends HTMLElement>(
  dialog: React.RefObject<T | null>,
  { onClose, returnFocus, busy = false, active = true, modal = true }: DialogChromeOptions,
) {
  // El cierre y el elemento de retorno se leen desde una ref para que el
  // efecto no se vuelva a montar en cada render del padre: remontarlo movería
  // el foco al principio del diálogo mientras el usuario está escribiendo.
  const latest = useRef({ onClose, returnFocus, busy })
  latest.current = { onClose, returnFocus, busy }

  useEffect(() => {
    if (!active) return
    const previousOverflow = document.body.style.overflow
    if (modal) document.body.style.overflow = 'hidden'
    dialog.current?.focus({ preventScroll: true })

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (latest.current.busy) return
        event.preventDefault()
        latest.current.onClose()
        return
      }
      if (event.key !== 'Tab' || !modal || !dialog.current) return
      const items = Array.from(dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      // Un control puede deshabilitarse mientras tiene el foco (un envío en
      // curso), y entonces el foco cae fuera del diálogo. Tab lo recupera.
      if (!dialog.current.contains(document.activeElement)) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('keydown', handleKey)
      if (modal) document.body.style.overflow = previousOverflow
      latest.current.returnFocus?.focus({ preventScroll: true })
    }
    // Se monta y desmonta con el diálogo, no con cada cambio de sus props.
  }, [dialog, active, modal])
}

interface ModalProps extends DialogChromeOptions {
  children: ReactNode
  /** Id del encabezado que nombra el diálogo. */
  labelledBy?: string
  /** Nombre accesible cuando no hay un encabezado al que apuntar. */
  label?: string
  /** Clases adicionales del panel, p. ej. `packing-manager`. */
  dialogClassName?: string
  /**
   * Cerrar al pulsar fuera del panel. Desactivado por defecto: en un diálogo
   * destructivo o con un formulario a medio llenar, un clic perdido no debería
   * descartar el trabajo.
   */
  closeOnBackdrop?: boolean
}

/**
 * Modal centrado estándar: fondo, panel y comportamiento de teclado. El
 * contenido (header / body / footer de `.workspace-modal__*`) lo sigue
 * aportando quien lo usa, así que ningún diálogo cambia de aspecto.
 */
export function Modal({
  children,
  onClose,
  returnFocus,
  busy = false,
  labelledBy,
  label,
  dialogClassName,
  closeOnBackdrop = false,
}: ModalProps) {
  const dialog = useRef<HTMLDivElement>(null)
  useDialogChrome(dialog, { onClose, returnFocus, busy })

  return (
    <div
      className="workspace-modal"
      role="presentation"
      onMouseDown={(event) => {
        if (!closeOnBackdrop || busy) return
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialog}
        tabIndex={-1}
        className={dialogClassName ? `workspace-modal__dialog ${dialogClassName}` : 'workspace-modal__dialog'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
      >
        {children}
      </div>
    </div>
  )
}
