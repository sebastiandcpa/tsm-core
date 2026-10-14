import { useEffect, useRef, type ReactNode } from 'react'


const FOCUSABLE = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  'summary',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const dialogs: Array<{ element: HTMLElement; modal: boolean; backdrop: HTMLElement | null }> = []
const isolated = new Map<HTMLElement, boolean>()
let bodyOverflow: string | null = null

function syncModalBackground() {
  isolated.forEach((wasInert, element) => {
    if (!wasInert) element.removeAttribute('inert')
  })
  isolated.clear()
  const modal = [...dialogs].reverse().find((entry) => entry.modal)
  if (!modal) {
    if (bodyOverflow !== null) document.body.style.overflow = bodyOverflow
    bodyOverflow = null
    return
  }
  if (bodyOverflow === null) bodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  let current: HTMLElement | null = modal.element
  while (current?.parentElement) {
    for (const sibling of current.parentElement.children) {
      if (sibling === current || sibling === modal.backdrop || !(sibling instanceof HTMLElement)) continue
      isolated.set(sibling, sibling.hasAttribute('inert'))
      sibling.setAttribute('inert', '')
    }
    if (current.parentElement === document.body) break
    current = current.parentElement
  }
}

function focusableItems(dialog: HTMLElement) {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((item) => {
    if (item.tabIndex < 0 || item.matches(':disabled') || item.closest('[hidden], [inert], [aria-hidden="true"]')) return false
    for (let element: HTMLElement | null = item; element; element = element.parentElement) {
      if (element instanceof HTMLDetailsElement && !element.open && !element.querySelector('summary')?.contains(item)) return false
      const style = getComputedStyle(element)
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false
      if (element === dialog) break
    }
    return true
  })
}

interface DialogChromeOptions {
  onClose: () => void
  returnFocus?: HTMLElement | null
  busy?: boolean
  active?: boolean
  modal?: boolean
  backdrop?: React.RefObject<HTMLElement | null>
}

export function useDialogChrome<T extends HTMLElement>(
  dialog: React.RefObject<T | null>,
  { onClose, returnFocus, busy = false, active = true, modal = true, backdrop }: DialogChromeOptions,
) {
  const latest = useRef({ onClose, returnFocus, busy })
  latest.current = { onClose, returnFocus, busy }

  useEffect(() => {
    const current = dialog.current
    if (!active || !current) return
    const element: HTMLElement = current
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const entry = { element, modal, backdrop: backdrop?.current ?? null }
    const descendant = dialogs.findIndex((open) => element.contains(open.element))
    if (descendant < 0) dialogs.push(entry)
    else dialogs.splice(descendant, 0, entry)
    syncModalBackground()
    element.focus({ preventScroll: true })

    const isTopDialog = () => dialogs.at(-1) === entry

    function handleKey(event: KeyboardEvent) {
      if (!isTopDialog()) return
      if (event.key === 'Escape') {
        if (latest.current.busy) return
        event.preventDefault()
        latest.current.onClose()
        return
      }
      if (event.key !== 'Tab' || !modal) return
      const items = focusableItems(element)
      if (!items.length) {
        event.preventDefault()
        element.focus({ preventScroll: true })
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (!items.includes(document.activeElement as HTMLElement)) {
        event.preventDefault()
        const target = event.shiftKey ? last : first
        target.focus()
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    function handleFocus(event: FocusEvent) {
      if (!modal || !isTopDialog() || element.contains(event.target as Node)) return
      const target = focusableItems(element)[0] ?? element
      target.focus({ preventScroll: true })
    }

    document.addEventListener('keydown', handleKey)
    document.addEventListener('focusin', handleFocus)
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.removeEventListener('focusin', handleFocus)
      const wasTop = isTopDialog()
      dialogs.splice(dialogs.indexOf(entry), 1)
      syncModalBackground()
      if (wasTop) {
        const target = latest.current.returnFocus ?? previousFocus
        if (target?.isConnected && !target.closest('[inert]')) target.focus({ preventScroll: true })
        else dialogs.at(-1)?.element.focus({ preventScroll: true })
      }
    }
  }, [dialog, active, modal, backdrop])
}

interface ModalProps extends DialogChromeOptions {
  children: ReactNode
  labelledBy?: string
  describedBy?: string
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
  describedBy,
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
        aria-describedby={describedBy}
        aria-label={labelledBy ? undefined : label}
      >
        {children}
      </div>
    </div>
  )
}
