import { useEffect, useRef, type ReactNode } from 'react'


const FOCUSABLE = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

interface DialogChromeOptions {
  onClose: () => void
  returnFocus?: HTMLElement | null
  busy?: boolean
  active?: boolean
  modal?: boolean
}

export function useDialogChrome<T extends HTMLElement>(
  dialog: React.RefObject<T | null>,
  { onClose, returnFocus, busy = false, active = true, modal = true }: DialogChromeOptions,
) {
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
  }, [dialog, active, modal])
}

interface ModalProps extends DialogChromeOptions {
  children: ReactNode
  labelledBy?: string
  label?: string
  dialogClassName?: string
  closeOnBackdrop?: boolean
}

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
