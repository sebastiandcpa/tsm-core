import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../../shared/ui/Icon'
import { initialsOf } from '../../shared/ui/identity'
import { useDialogChrome } from '../../shared/ui/Modal'
import { useSupportActions } from '../../shared/support/context'
import type { Theme } from '../../shared/theme'

interface MobileAccountSheetProps {
  displayName: string
  roleLabel: string
  theme: Theme
  canManageSupport: boolean
  onTheme: (theme: Theme) => void
  onLogout: () => void
  onClose: () => void
}

/**
 * Hoja «Tu perfil» del celular (muestrario de menú en celular, opción D).
 * En el teléfono la barra superior sólo deja el logo, los avisos y el avatar;
 * tema, ayuda y cerrar sesión, que antes eran tres botones sueltos, viven aquí.
 * Tablet y escritorio no la abren: allí el avatar sigue siendo el enlace a
 * Mi perfil y las utilidades siguen en la barra.
 */
export function MobileAccountSheet({ displayName, roleLabel, theme, canManageSupport, onTheme, onLogout, onClose }: MobileAccountSheetProps) {
  const support = useSupportActions()
  const sheetRef = useRef<HTMLElement>(null)
  useDialogChrome(sheetRef, { onClose })

  function run(action: () => void) {
    onClose()
    action()
  }

  const item = (icon: IconName, label: string, hint?: string) => <>
    <span className="account-sheet__icon" aria-hidden="true"><Icon name={icon} /></span>
    <span className="account-sheet__text"><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
  </>

  return <>
    <button type="button" className="account-sheet__scrim" onClick={onClose} aria-label="Cerrar tu perfil" tabIndex={-1} />
    <section ref={sheetRef} className="account-sheet" role="dialog" aria-modal="true" aria-labelledby="account-sheet-title" tabIndex={-1}>
      <header className="account-sheet__head">
        <h2 id="account-sheet-title">Tu perfil</h2>
        <button type="button" className="appbar__icon" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
      </header>
      <div className="account-sheet__body">
        <div className="account-sheet__me">
          <span className="appbar__avatar" aria-hidden="true">{initialsOf(displayName)}</span>
          <span><strong>{displayName}</strong>{roleLabel && <small>{roleLabel}</small>}</span>
        </div>

        <Link className="account-sheet__item" to="/profile" onClick={onClose}>{item('profile', 'Mi perfil', 'Tus datos, tu contraseña y tus roles')}</Link>

        <div className="account-sheet__item account-sheet__item--static" role="group" aria-label="Tema">
          {item(theme === 'dark' ? 'themeDark' : 'themeLight', 'Tema')}
          <span className="account-sheet__segmented">
            <button type="button" aria-pressed={theme === 'light'} onClick={() => onTheme('light')}>Claro</button>
            <button type="button" aria-pressed={theme === 'dark'} onClick={() => onTheme('dark')}>Oscuro</button>
          </span>
        </div>

        {support && <>
          <p className="account-sheet__group">Ayuda</p>
          <button type="button" className="account-sheet__item" onClick={() => run(() => support.openReport())}>{item('bug', 'Reportar un problema', 'Algo no funciona, está lento o no carga.')}</button>
          <button type="button" className="account-sheet__item" onClick={() => run(() => support.openReport({ type: 'MEJORA' }))}>{item('idea', 'Proponer una mejora', 'Una idea para trabajar mejor.')}</button>
          <button type="button" className="account-sheet__item" onClick={() => run(support.startTour)}>{item('forward', 'Ver el recorrido', 'Dónde está cada uno de tus módulos.')}</button>
          <Link className="account-sheet__item" to="/profile?section=support" onClick={onClose}>{item('message', 'Mis reportes', 'Estado y respuestas de lo que enviaste.')}</Link>
          {canManageSupport && <Link className="account-sheet__item" to="/settings?section=support" onClick={onClose}>{item('settings', 'Bandeja de soporte', 'Atender lo que reporta el equipo.')}</Link>}
        </>}

        <hr className="account-sheet__divider" />
        <button type="button" className="account-sheet__item account-sheet__item--danger" onClick={onLogout}>{item('logout', 'Cerrar sesión')}</button>
      </div>
    </section>
  </>
}
