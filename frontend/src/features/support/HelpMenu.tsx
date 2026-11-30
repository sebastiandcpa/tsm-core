import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useSupportActions } from '../../shared/support/context'
import { Icon } from '../../shared/ui/Icon'

export function HelpMenu({ canManage }: { canManage: boolean }) {
  const support = useSupportActions()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const { pathname } = useLocation()

  useEffect(() => { setOpen(false) }, [pathname])

  useEffect(() => {
    if (!open) return
    panelRef.current?.querySelector<HTMLElement>('button, a')?.focus({ preventScroll: true })
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus({ preventScroll: true })
      }
    }
    function onPointer(event: PointerEvent) {
      const target = event.target as Node
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  if (!support) return null

  function run(action: () => void) {
    setOpen(false)
    action()
  }

  return (
    <div className="help-menu">
      <button
        ref={triggerRef}
        type="button"
        className="appbar__icon help-menu__trigger"
        data-tour="help"
        aria-label="Ayuda"
        title="Ayuda"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon name="help" />
      </button>
      {open && <div ref={panelRef} id={panelId} className="help-menu__panel" role="group" aria-label="Ayuda">
        <p className="help-menu__title">Ayuda</p>
        <div className="help-menu__report">
          <button type="button" className="help-menu__tile" onClick={() => run(() => support.openReport())}>
            <Icon name="bug" /><span>Reportar un problema</span>
          </button>
          <button type="button" className="help-menu__tile" onClick={() => run(() => support.openReport({ type: 'MEJORA' }))}>
            <Icon name="idea" /><span>Proponer una mejora</span>
          </button>
        </div>
        <button type="button" className="help-menu__item" onClick={() => run(support.startTour)}>
          <Icon name="forward" /><span>Ver el recorrido</span>
        </button>
        <nav className="help-menu__links" aria-label="Seguimiento de reportes">
          <Link to="/profile?section=support" onClick={() => setOpen(false)}>Mis reportes</Link>
          {canManage && <Link to="/settings?section=support" onClick={() => setOpen(false)}>Bandeja de soporte</Link>}
        </nav>
      </div>}
    </div>
  )
}
