import { useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Icon } from '../../shared/ui/Icon'
import type { NavLayout } from '../../shared/navLayout'
import type { Theme } from '../../shared/theme'
import { getMotion, getTextSize, setMotion, setTextSize, type MotionPreference, type TextSize } from '../../shared/uiPreferences'

interface PreferencesMenuProps {
  theme: Theme
  navLayout?: NavLayout
  onTheme: (theme: Theme) => void
  onNavLayout?: (layout: NavLayout) => void
}

export function PreferencesMenu({ theme, navLayout, onTheme, onNavLayout }: PreferencesMenuProps) {
  const [open, setOpen] = useState(false)
  const [motion, setMotionState] = useState<MotionPreference>(getMotion)
  const [textSize, setTextSizeState] = useState<TextSize>(getTextSize)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const { pathname } = useLocation()

  useEffect(() => { setOpen(false) }, [pathname])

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
          <legend>Tema</legend>
          <div className="prefs-segmented">
            <label><input type="radio" name={`${panelId}-theme`} checked={theme === 'light'} onChange={() => onTheme('light')} /><span><Icon name="themeLight" />Claro</span></label>
            <label><input type="radio" name={`${panelId}-theme`} checked={theme === 'dark'} onChange={() => onTheme('dark')} /><span><Icon name="themeDark" />Oscuro</span></label>
          </div>
        </fieldset>

        {onNavLayout && <fieldset className="prefs-menu__field">
          <legend>Menú de módulos</legend>
          <div className="prefs-layouts">
            <label className="prefs-layout" title="La barra de siempre, con los módulos por nombre.">
              <input type="radio" name={`${panelId}-nav`} checked={navLayout === 'top'} onChange={() => onNavLayout('top')} />
              <span className="prefs-layout__art prefs-layout__art--top" aria-hidden="true"><i /><i /></span>
              <strong>Arriba</strong>
            </label>
            <label className="prefs-layout" title="Íconos a la izquierda que se despliegan al pasar el cursor. En tablet y celular el menú sigue en ☰.">
              <input type="radio" name={`${panelId}-nav`} checked={navLayout === 'rail'} onChange={() => onNavLayout('rail')} />
              <span className="prefs-layout__art prefs-layout__art--rail" aria-hidden="true"><i /><i /><i /></span>
              <strong>Al costado</strong>
            </label>
          </div>
        </fieldset>}

        <fieldset className="prefs-menu__field">
          <legend>Tamaño del texto</legend>
          <div className="prefs-segmented prefs-segmented--size">
            {([['small', 'Pequeño', 'A'], ['normal', 'Normal', 'A'], ['large', 'Grande', 'A']] as const).map(([value, label, glyph]) =>
              <label key={value} title={label}>
                <input type="radio" name={`${panelId}-text`} aria-label={label} checked={textSize === value}
                  onChange={() => { setTextSize(value); setTextSizeState(value) }} />
                <span className={`prefs-size prefs-size--${value}`} aria-hidden="true">{glyph}</span>
              </label>)}
          </div>
        </fieldset>

        <label className="prefs-toggle">
          <span><strong>Animaciones</strong><small>Movimiento en iconos, números y paneles.</small></span>
          <input type="checkbox" role="switch" checked={motion === 'on'}
            onChange={event => { const next = event.target.checked ? 'on' : 'off'; setMotion(next); setMotionState(next) }} />
          <i aria-hidden="true" />
        </label>

        <p className="prefs-menu__note">Se guardan en este navegador.</p>
      </div>}
    </div>
  )
}
