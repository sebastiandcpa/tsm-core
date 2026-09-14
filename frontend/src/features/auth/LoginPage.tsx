import { useEffect, useRef, useState, type FormEvent } from 'react'
import logoLight from '../../assets/tsm-core-logo-light.png'
import logoDark from '../../assets/tsm-core-logo-dark.png'
import { ApiClientError } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'
import { getTheme, toggleTheme, type Theme } from '../../shared/theme'
import { changeRequiredPassword, loginUser, requestPasswordReset } from './api'
import './login.css'

interface LoginPageProps {
  onLoginSuccess: () => void
  initialMode?: 'login' | 'change-password'
}

type Feedback = { tone: 'error' | 'success' | 'info'; message: string } | null

function PasswordInput({ id, label, value, onChange, disabled, autoComplete }: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  disabled: boolean
  autoComplete: string
}) {
  const [visible, setVisible] = useState(false)
  return <div className="login-field">
    <label htmlFor={id}>{label}</label>
    <div className="login-input-wrap">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        autoComplete={autoComplete}
        required
      />
      <button
        type="button"
        className="login-toggle-password"
        onClick={() => setVisible((current) => !current)}
        disabled={disabled}
        aria-label={visible ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`}
        aria-pressed={visible}
      >
        <Icon name={visible ? 'viewOff' : 'view'} size={18} />
      </button>
    </div>
  </div>
}

function SubmitLabel({ busy, busyLabel, label }: { busy: boolean; busyLabel: string; label: string }) {
  if (!busy) return <>{label}</>
  return <>
    <span className="login-cascade" aria-hidden="true"><i /><i /><i /></span>
    {busyLabel}
  </>
}

export function LoginPage({ onLoginSuccess, initialMode = 'login' }: LoginPageProps) {
  const [theme, setTheme] = useState<Theme>(() => getTheme())
  const [mode, setMode] = useState<'login' | 'reset' | 'change-password'>(initialMode)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [feedback, setFeedback] = useState<Feedback>(
    initialMode === 'change-password'
      ? { tone: 'info', message: 'Por seguridad, reemplaza la contraseña temporal antes de continuar.' }
      : null,
  )
  const [isLoading, setIsLoading] = useState(false)
  const resetInputRef = useRef<HTMLInputElement>(null)
  const resetDialogRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (mode === 'reset') resetInputRef.current?.focus()
  }, [mode])

  useEffect(() => {
    if (mode !== 'reset') return undefined
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isLoading) {
        setMode('login')
        setFeedback(null)
      }
      if (event.key === 'Tab') {
        const focusable = Array.from(resetDialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled)',
        ) || [])
        if (focusable.length === 0) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [isLoading, mode])

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault()
    if (!username.trim() || !password) {
      setFeedback({ tone: 'error', message: 'Ingresa tu usuario y contraseña.' })
      return
    }
    setFeedback(null)
    setIsLoading(true)
    try {
      const auth = await loginUser(username, password)
      if (auth.authenticated && auth.credential_change_required) {
        setPassword('')
        setMode('change-password')
        setFeedback({ tone: 'info', message: 'Por seguridad, reemplaza la contraseña temporal antes de continuar.' })
      } else if (auth.authenticated) {
        onLoginSuccess()
      }
    } catch (reason) {
      setFeedback({
        tone: 'error',
        message: reason instanceof ApiClientError
          ? reason.message
          : 'No pudimos iniciar sesión en este momento. Inténtalo nuevamente.',
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleResetRequest = async (event: FormEvent) => {
    event.preventDefault()
    if (!username.trim()) {
      setFeedback({ tone: 'error', message: 'Ingresa tu usuario.' })
      return
    }
    setFeedback(null)
    setIsLoading(true)
    try {
      const message = await requestPasswordReset(username)
      setFeedback({ tone: 'success', message })
    } catch (reason) {
      setFeedback({
        tone: 'error',
        message: reason instanceof ApiClientError
          ? reason.message
          : 'No pudimos registrar la solicitud en este momento. Inténtalo nuevamente.',
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handlePasswordChange = async (event: FormEvent) => {
    event.preventDefault()
    setFeedback(null)
    setIsLoading(true)
    try {
      await changeRequiredPassword(password, passwordConfirmation)
      onLoginSuccess()
    } catch (reason) {
      setFeedback({
        tone: 'error',
        message: reason instanceof ApiClientError
          ? reason.message
          : 'No pudimos cambiar la contraseña en este momento.',
      })
    } finally {
      setIsLoading(false)
    }
  }

  const showLogin = mode === 'login' || mode === 'reset'

  return <main className="login-page">
    <button
      type="button"
      className="login-theme-toggle"
      onClick={() => setTheme(toggleTheme())}
      aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      title={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
    >
      <Icon name={theme === 'dark' ? 'themeLight' : 'themeDark'} />
    </button>

    <section className="login-brand" aria-label="TSM Core" aria-hidden={mode === 'reset'}>
      <div className="login-brand__top">
        <div className="login-brand__identity">
          {/* El nombre accesible vive en el contenedor, como en el appbar: las dos
              variantes son el mismo logo y no deben anunciarse por separado. */}
          <div className="login-brand__mark" role="img" aria-label="TSM Core">
            <img src={logoLight} alt="" aria-hidden="true" className="login-brand__logo login-brand__logo--light" />
            <img src={logoDark} alt="" aria-hidden="true" className="login-brand__logo login-brand__logo--dark" />
          </div>
          <div className="login-brand__copy">
            <p className="login-brand__category">Sistema MES</p>
            <p className="login-brand__description">Manufacturing Execution System</p>
            <p className="login-brand__tagline">Technology for Smart Manufacturing</p>
          </div>
        </div>

        <div className="login-brand__statement">
          <h2>Del documento de origen al avance de planta.</h2>
          <p>Órdenes, producción y recursos conectados en un mismo entorno operativo.</p>
        </div>
      </div>

      <ol className="login-brand__flow" aria-label="Flujo operativo">
        <li><span>01</span><strong>Planificar</strong></li>
        <li><span>02</span><strong>Fabricar</strong></li>
        <li><span>03</span><strong>Verificar</strong></li>
        <li><span>04</span><strong>Despachar</strong></li>
      </ol>
    </section>

    <section className="login-content" aria-labelledby="login-title" aria-hidden={mode === 'reset'}>
      <div className="login-card">
        <header className="login-header">
          <h1 id="login-title">{showLogin ? 'Bienvenido' : 'Crea una nueva contraseña'}</h1>
          <p>{showLogin ? 'Ingresa a tu espacio de trabajo' : 'Debe tener entre 8 y 128 caracteres'}</p>
        </header>

        <div className="login-feedback" aria-live="polite" aria-atomic="true">
          {mode !== 'reset' && feedback && <p className={`login-notice is-${feedback.tone}`} role={feedback.tone === 'error' ? 'alert' : 'status'}>
            {feedback.message}
          </p>}
        </div>

        {showLogin ? <form className="login-form" onSubmit={handleLogin} aria-busy={isLoading}>
          <div className="login-field">
            <label htmlFor="username">Usuario</label>
            <div className="login-input-wrap">
              <input
                id="username"
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                disabled={isLoading}
                autoFocus={mode === 'login'}
                autoComplete="username"
                required
              />
            </div>
          </div>
          <PasswordInput
            id="password"
            label="Contraseña"
            value={password}
            onChange={setPassword}
            disabled={isLoading}
            autoComplete="current-password"
          />
          <button type="submit" className="login-submit" disabled={isLoading}>
            <SubmitLabel busy={isLoading} busyLabel="Ingresando" label="Ingresar" />
          </button>
          <button
            type="button"
            className="login-reset-link"
            onClick={() => { setFeedback(null); setMode('reset') }}
            disabled={isLoading}
          >
            ¿Olvidaste tu contraseña?
          </button>
          <p className="login-security-note"><Icon name="access" /> Acceso restringido a personal autorizado</p>
        </form> : <form className="login-form" onSubmit={handlePasswordChange} aria-busy={isLoading}>
          <PasswordInput
            id="new-password"
            label="Nueva contraseña"
            value={password}
            onChange={setPassword}
            disabled={isLoading}
            autoComplete="new-password"
          />
          <PasswordInput
            id="password-confirmation"
            label="Confirmar contraseña"
            value={passwordConfirmation}
            onChange={setPasswordConfirmation}
            disabled={isLoading}
            autoComplete="new-password"
          />
          <button type="submit" className="login-submit" disabled={isLoading}>
            <SubmitLabel busy={isLoading} busyLabel="Guardando" label="Guardar y continuar" />
          </button>
        </form>}
      </div>
    </section>

    {mode === 'reset' && <div className="login-modal" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !isLoading) { setMode('login'); setFeedback(null) }
    }}>
      <section ref={resetDialogRef} className="login-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="reset-title">
        <header>
          <div>
            <h2 id="reset-title">Solicitar restablecimiento de contraseña</h2>
            <p>El administrador del sistema recibirá la solicitud.</p>
          </div>
          <button
            type="button"
            className="login-modal__close"
            onClick={() => { setMode('login'); setFeedback(null) }}
            disabled={isLoading}
            aria-label="Cerrar solicitud"
          >
            <Icon name="close" size={18} />
          </button>
        </header>
        <form onSubmit={handleResetRequest} aria-busy={isLoading}>
          <div className="login-field">
            <label htmlFor="reset-username">Usuario</label>
            <div className="login-input-wrap">
              <input
                ref={resetInputRef}
                id="reset-username"
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                disabled={isLoading}
                autoComplete="username"
                required
              />
            </div>
          </div>
          <div className="login-feedback" aria-live="polite" aria-atomic="true">
            {feedback && <p className={`login-notice is-${feedback.tone}`} role={feedback.tone === 'error' ? 'alert' : 'status'}>
              {feedback.message}
            </p>}
          </div>
          <footer>
            <button
              type="button"
              className="login-modal__cancel"
              onClick={() => { setMode('login'); setFeedback(null) }}
              disabled={isLoading}
            >
              Cancelar
            </button>
            <button type="submit" className="login-submit" disabled={isLoading}>
              <SubmitLabel busy={isLoading} busyLabel="Registrando" label="Enviar solicitud" />
            </button>
          </footer>
        </form>
      </section>
    </div>}
  </main>
}
