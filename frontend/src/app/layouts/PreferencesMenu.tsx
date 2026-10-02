import { useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Icon } from '../../shared/ui/Icon'
import type { NavLayout } from '../../shared/navLayout'
import type { Theme } from '../../shared/theme'

interface PreferencesMenuProps {
  theme: Theme
  navLayout: NavLayout
  onTheme: (theme: Theme) => void
  onNavLayout: (layout: NavLayout) => void
}

/**
 * Preferencias de cada persona en la barra superior: dónde va el menú de
 * módulos y el tema. Ambas se guardan en el navegador, no en la cuenta.
 */
export function PreferencesMenu({ theme, navLayout, onTheme, onNavLayout }: PreferencesMenuProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const { pathname } = useLocation()

  useEffect(() => { setOpen(false) }, [pathname])

  // Mismo trato que Ayuda: Escape devuelve el foco al botón y un clic fuera
  // cierra el panel.
  useEffect(() => {
    if (!open) return
    panelRef.current?.querySelector<HTMLElement>('input:checked')?.focus({ preventScroll: true })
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

  return (
    <div className="prefs-menu">
      <button
        ref={triggerRef}
        type="button"
        className="appbar__icon prefs-menu__trigger"
        aria-label="Preferencias"
        title="Preferencias"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon name="preferences" />
      </button>
      {open && <div ref={panelRef} id={panelId} className="prefs-menu__panel" role="group" aria-label="Preferencias">
        <p className="prefs-menu__title">Preferencias</p>

        <fieldset className="prefs-menu__field">
          <legend>Menú de módulos</legend>
          <label className="prefs-layout">
            <input type="radio" name={`${panelId}-nav`} checked={navLayout === 'top'} onChange={() => onNavLayout('top')} />
            <span className="prefs-layout__art prefs-layout__art--top" aria-hidden="true"><i /><i /></span>
            <span className="prefs-layout__text"><strong>Arriba</strong><small>La barra de siempre, con los módulos por nombre.</small></span>
          </label>
          <label className="prefs-layout">
            <input type="radio" name={`${panelId}-nav`} checked={navLayout === 'rail'} onChange={() => onNavLayout('rail')} />
            <span className="prefs-layout__art prefs-layout__art--rail" aria-hidden="true"><i /><i /><i /></span>
            <span className="prefs-layout__text"><strong>Al costado</strong><small>Íconos a la izquierda. En tablet y celular el menú sigue en ☰.</small></span>
          </label>
        </fieldset>

        <fieldset className="prefs-menu__field">
          <legend>Tema</legend>
          <div className="prefs-segmented">
            <label><input type="radio" name={`${panelId}-theme`} checked={theme === 'light'} onChange={() => onTheme('light')} /><span><Icon name="themeLight" />Claro</span></label>
            <label><input type="radio" name={`${panelId}-theme`} checked={theme === 'dark'} onChange={() => onTheme('dark')} /><span><Icon name="themeDark" />Oscuro</span></label>
          </div>
        </fieldset>

        <p className="prefs-menu__note">Se guardan en este navegador.</p>
      </div>}
    </div>
  )
}
