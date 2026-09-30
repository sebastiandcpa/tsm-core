import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useSupportActions } from '../../shared/support/context'
import { Icon, type IconName } from '../../shared/ui/Icon'

/**
 * Ayuda en la barra superior: reportar, proponer, repetir el recorrido y ver
 * los reportes propios. Quien atiende el buzón ve además la bandeja.
 */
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

  const item = (icon: IconName, label: string, hint: string) => <>
    <span className="help-menu__icon" aria-hidden="true"><Icon name={icon} /></span>
    <span className="help-menu__text"><strong>{label}</strong><small>{hint}</small></span>
  </>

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
        <button type="button" className="help-menu__item" onClick={() => run(() => support.openReport())}>
          {item('bug', 'Reportar un problema', 'Algo no funciona, está lento o no carga.')}
        </button>
        <button type="button" className="help-menu__item" onClick={() => run(() => support.openReport({ type: 'MEJORA' }))}>
          {item('idea', 'Proponer una mejora', 'Una idea para trabajar mejor.')}
        </button>
        <button type="button" className="help-menu__item" onClick={() => run(support.startTour)}>
          {item('forward', 'Ver el recorrido', 'Dónde está cada uno de tus módulos.')}
        </button>
        <Link className="help-menu__item" to="/profile?section=support" onClick={() => setOpen(false)}>
          {item('message', 'Mis reportes', 'Estado y respuestas de lo que enviaste.')}
        </Link>
        {canManage && <Link className="help-menu__item" to="/settings?section=support" onClick={() => setOpen(false)}>
          {item('settings', 'Bandeja de soporte', 'Atender lo que reporta el equipo.')}
        </Link>}
      </div>}
    </div>
  )
}
