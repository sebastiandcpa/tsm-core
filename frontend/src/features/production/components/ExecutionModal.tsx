import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { ProductionExecutionTarget } from './OperationalMatrix'
import { ExecutionPanel } from './ExecutionPanel'

const focusable = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function ExecutionModal({
  target,
  returnFocus,
  onChanged,
  onClose,
  assignOnOpen = false,
}: {
  target: ProductionExecutionTarget
  returnFocus: HTMLButtonElement | null
  onChanged: () => void
  onClose: () => void
  assignOnOpen?: boolean
}) {
  const dialog = useRef<HTMLDivElement>(null)
  const titleId = useId()

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.focus()

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab' || !dialog.current) return
      const items = Array.from(dialog.current.querySelectorAll<HTMLElement>(focusable))
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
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
      document.body.style.overflow = previousOverflow
      returnFocus?.focus({ preventScroll: true })
    }
  }, [onClose, returnFocus])

  return createPortal(
    <div
      className="production-operation-layer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialog}
        className="production-operation-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <ExecutionPanel
          progressId={target.progressId}
          heading={`${target.componentCode} · ${target.processName}`}
          titleId={titleId}
          assignOnOpen={assignOnOpen}
          onChanged={onChanged}
          onClose={onClose}
        />
      </div>
    </div>,
    document.body,
  )
}
