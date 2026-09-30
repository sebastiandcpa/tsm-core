import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'

interface RowActionMenuProps {
  label: string
  children: ReactNode
}

/** Menú de acciones en un portal para que el scroll de la tabla no lo recorte. */
export function RowActionMenu({ label, children }: RowActionMenuProps) {
  const id = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0 })

  useLayoutEffect(() => {
    if (!open) return
    const trigger = triggerRef.current?.getBoundingClientRect()
    const panel = panelRef.current?.getBoundingClientRect()
    if (!trigger || !panel) return
    setPosition({
      top: trigger.bottom + panel.height + 8 > window.innerHeight
        ? Math.max(8, trigger.top - panel.height - 4)
        : trigger.bottom + 4,
      left: Math.max(8, Math.min(trigger.right - panel.width, window.innerWidth - panel.width - 8)),
    })
    panelRef.current?.querySelector<HTMLElement>('button:not(:disabled), a[href]')?.focus({ preventScroll: true })
  }, [open])

  useEffect(() => {
    if (!open) return
    function onPointer(event: PointerEvent) {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return
      // Los editores abiertos desde este menú conservan su botón para que el
      // foco pueda volver a él al cerrar el diálogo.
      if (document.querySelector('[role="dialog"]')) return
      setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      if (document.querySelector('[role="dialog"]')) return
      setOpen(false)
      triggerRef.current?.focus({ preventScroll: true })
    }
    function onScroll(event: Event) {
      if (panelRef.current?.contains(event.target as Node)) return
      if (document.querySelector('[role="dialog"]')) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [open])

  return <>
    <button
      ref={triggerRef}
      type="button"
      className="row-action-menu__trigger"
      aria-label={`Acciones de ${label}`}
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      onClick={() => setOpen((value) => !value)}
    ><Icon name="more" /></button>
    {open && createPortal(
      <div ref={panelRef} id={id} className="row-action-menu__panel" role="group" aria-label={`Acciones de ${label}`} style={position}>
        {children}
      </div>, document.body,
    )}
  </>
}
