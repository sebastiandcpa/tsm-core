import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type Ref } from 'react'
import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/plus-jakarta-sans/index.css'
import '@fontsource/figtree/latin-800.css'
import emblem from '../landing/media/emblema-104.webp'
import { ApiClientError } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'
import { landingHref } from '../../shared/hosts'
import { changeRequiredPassword, loginUser, requestPasswordReset, verifyMfaCode } from './api'
import { MfaEnrollment, normalizeMfaCode } from './MfaEnrollment'
import { LoginArtwork } from './LoginArtwork'
import './login.css'

type LoginMode = 'login' | 'reset' | 'change-password' | 'mfa' | 'mfa-setup'

interface LoginPageProps {
  onLoginSuccess: () => void
  initialMode?: 'login' | 'change-password' | 'mfa-setup'
}

type Feedback = { tone: 'error' | 'success' | 'info'; message: string } | null
type InvalidField = 'username' | 'password' | 'new-password' | 'password-confirmation' | 'reset-username' | 'mfa-code' | null

const FEEDBACK_ID = 'login-feedback-message'
const RESET_FEEDBACK_ID = 'login-reset-feedback-message'
type LoginLock = { username: string; until: number } | null

function formatCountdown(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const NOTICE_ICONS = {
  error: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5v5M12 16h.01',
  success: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.5l2.8 2.8L16 10',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01',
} as const

function NoticeIcon({ tone }: { tone: keyof typeof NOTICE_ICONS }) {
  return <svg className="login-notice__icon" viewBox="0 0 24 24" aria-hidden="true"><path d={NOTICE_ICONS[tone]} /></svg>
}

function LockNotice({ lock, onExpire }: { lock: NonNullable<LoginLock>; onExpire: () => void }) {
  const [now, setNow] = useState(() => Date.now())
  const remaining = lock.until - now

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [lock.until])

  useEffect(() => {
    if (remaining <= 0) onExpire()
  }, [remaining, onExpire])

  const minutes = Math.max(1, Math.ceil(remaining / 60000))
  return <p className="login-notice is-error login-lock" role="alert">
    <NoticeIcon tone="error" />
    <span className="login-notice__text">
      <span>Demasiados intentos fallidos.</span>
      <span aria-hidden="true">Podrás intentarlo nuevamente en <time className="login-lock__clock">{formatCountdown(remaining)}</time></span>
      <span className="sr-only">Podrás intentarlo nuevamente en {minutes === 1 ? '1 minuto' : `${minutes} minutos`}.</span>
    </span>
  </p>
}
type SubmitPhase = 'idle' | 'pending' | 'success'

const SUCCESS_HOLD_MS = 700

function wait(ms: number) {
  return new Promise<void>((resolve) => { window.setTimeout(resolve, ms) })
}

function PasswordInput({ id, label, value, onChange, disabled, autoComplete, inputRef, invalid = false, shake = 0 }: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  disabled: boolean
  autoComplete: string
  inputRef?: Ref<HTMLInputElement>
  invalid?: boolean
  /** Cada cambio sacude el campo una vez (intento rechazado). */
  shake?: number
}) {
  const [visible, setVisible] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const wrap = wrapRef.current
    if (!shake || !wrap) return
    wrap.classList.remove('is-shake')
    void wrap.offsetWidth
    wrap.classList.add('is-shake')
  }, [shake])

  const [capsLock, setCapsLock] = useState(false)
  const hintId = `${id}-caps`
  const readCapsLock = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (typeof event.getModifierState === 'function') setCapsLock(event.getModifierState('CapsLock'))
  }
  return <div className="login-field">
    <label htmlFor={id}>{label}</label>
    <div className="login-input-wrap has-icon" ref={wrapRef}>
      <FieldIcon kind="lock" />
      <input
        ref={inputRef}
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={readCapsLock}
        onKeyUp={readCapsLock}
        onBlur={() => setCapsLock(false)}
        disabled={disabled}
        autoComplete={autoComplete}
        aria-invalid={invalid || undefined}
        aria-describedby={[capsLock ? hintId : null, invalid ? FEEDBACK_ID : null].filter(Boolean).join(' ') || undefined}
        spellCheck={false}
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
    { }
    <p id={hintId} className="login-caps" aria-live="polite">{capsLock ? 'Bloq Mayús activado' : ''}</p>
  </div>
}

const FIELD_ICONS = {
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5',
  lock: 'M7 10.5h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3',
} as const

function FieldIcon({ kind }: { kind: keyof typeof FIELD_ICONS }) {
  return <svg className="login-field__icon" viewBox="0 0 24 24" aria-hidden="true"><path d={FIELD_ICONS[kind]} /></svg>
}

const HEADINGS: Partial<Record<LoginMode, { title: string; subtitle: string }>> = {
  'change-password': { title: 'Crea una nueva contraseña', subtitle: 'Debe tener entre 8 y 128 caracteres' },
  mfa: { title: 'Verificación en dos pasos', subtitle: 'Abre tu aplicación autenticadora' },
  'mfa-setup': { title: 'Activa la verificación en dos pasos', subtitle: 'Protege tu cuenta de administrador' },
}

const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

function shiftGreeting(date: Date) {
  const hour = date.getHours()
  if (hour >= 5 && hour < 12) return 'Buenos días'
  if (hour >= 12 && hour < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

function ShiftGreeting() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return <>
    <p className="login-kicker">
      {WEEKDAYS[now.getDay()]} {now.getDate()} de {MONTHS[now.getMonth()]} · <time dateTime={time}>{time}</time>
    </p>
    <h1 id="login-title">{shiftGreeting(now)}</h1>
  </>
}

function SubmitButton({ phase, label, pendingLabel, successLabel, blocked = false }: {
  phase: SubmitPhase
  label: string
  pendingLabel: string
  successLabel?: string
  blocked?: boolean
}) {
  const text = phase === 'pending' ? pendingLabel : phase === 'success' && successLabel ? successLabel : label

  const arrow = phase === 'idle' || (phase === 'success' && successLabel)
  return <button type="submit" className={`login-submit is-${phase}`} disabled={phase !== 'idle' || blocked}>
    {phase === 'success' && successLabel && <span className="login-submit__sheen" aria-hidden="true" />}
    <span className="login-submit__label" key={text}>
      {text}
      {arrow && <svg className={phase === 'success' ? 'login-submit__enter' : 'login-submit__arrow'} viewBox="0 0 16 16" aria-hidden="true">
        <path d="M2.5 8h10M8.5 4l4 4-4 4" />
      </svg>}
    </span>
    {phase === 'pending' && <span className="login-submit__bar" aria-hidden="true" />}
  </button>
}

export function LoginPage({ onLoginSuccess, initialMode = 'login' }: LoginPageProps) {
  const [mode, setMode] = useState<LoginMode>(initialMode)
  const [mfaCode, setMfaCode] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [feedback, setFeedback] = useState<Feedback>(
    initialMode === 'change-password'
      ? { tone: 'info', message: 'Por seguridad, reemplaza la contraseña temporal antes de continuar.' }
      : initialMode === 'mfa-setup'
        ? { tone: 'info', message: 'Los administradores deben activar la verificación en dos pasos antes de continuar.' }
        : null,
  )
  const [invalidField, setInvalidField] = useState<InvalidField>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [phase, setPhase] = useState<SubmitPhase>('idle')
  const [lock, setLock] = useState<LoginLock>(null)
  const [rejections, setRejections] = useState(0)
  const activeLock = lock && lock.username === username.trim().toLowerCase() ? lock : null
  const clearLock = useCallback(() => {
    setLock(null)
    setFeedback({ tone: 'info', message: 'Ya puedes intentarlo nuevamente.' })
  }, [])
  const resetInputRef = useRef<HTMLInputElement>(null)
  const passwordInputRef = useRef<HTMLInputElement>(null)
  const resetDialogRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const root = document.documentElement
    const previous = root.getAttribute('data-surface')
    root.setAttribute('data-surface', 'login')
    return () => {
      if (previous === null) root.removeAttribute('data-surface')
      else root.setAttribute('data-surface', previous)
    }
  }, [])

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

  const rejectField = useCallback((field: NonNullable<InvalidField>, message: string) => {
    setInvalidField(field)
    setFeedback({ tone: 'error', message })
    window.setTimeout(() => document.getElementById(field)?.focus(), 0)
  }, [])

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault()
    if (activeLock) return
    if (!username.trim() || !password) {
      rejectField(!username.trim() ? 'username' : 'password', 'Ingresa tu usuario y contraseña.')
      return
    }
    setInvalidField(null)
    setFeedback(null)
    setIsLoading(true)
    setPhase('pending')
    try {
      const auth = await loginUser(username, password)
      if (!auth.authenticated && auth.mfa_required) {
        setPassword('')
        setMfaCode('')
        setMode('mfa')
        setFeedback({ tone: 'info', message: 'Escribe el código de 6 dígitos de tu aplicación autenticadora.' })
        setPhase('idle')
        setIsLoading(false)
      } else if (auth.authenticated && auth.credential_change_required) {
        setPassword('')
        setMode('change-password')
        setFeedback({ tone: 'info', message: 'Por seguridad, reemplaza la contraseña temporal antes de continuar.' })
        setPhase('idle')
        setIsLoading(false)
      } else if (auth.authenticated) {
        setPassword('')
        setPhase('success')
        await wait(SUCCESS_HOLD_MS)
        onLoginSuccess()
      } else {
        setPhase('idle')
        setIsLoading(false)
      }
    } catch (reason) {
      const retryAfter = reason instanceof ApiClientError && reason.code === 'LOGIN_LOCKED'
        ? Number(reason.details.retryAfterSeconds)
        : NaN
      if (Number.isFinite(retryAfter) && retryAfter > 0) {
        setLock({ username: username.trim().toLowerCase(), until: Date.now() + retryAfter * 1000 })
        setFeedback(null)
      } else {
        setFeedback({
          tone: 'error',
          message: reason instanceof ApiClientError
            ? reason.message
            : 'No pudimos iniciar sesión en este momento. Inténtalo nuevamente.',
        })
        if (reason instanceof ApiClientError && reason.status === 401) {
          setInvalidField('password')
          setRejections((count) => count + 1)
        }
      }
      setPassword('')
      setPhase('idle')
      setIsLoading(false)
      window.setTimeout(() => passwordInputRef.current?.focus(), 0)
    }
  }

  const handleMfaVerify = async (event: FormEvent) => {
    event.preventDefault()
    if (mfaCode.length !== 6) {
      rejectField('mfa-code', 'Escribe los 6 dígitos que muestra la aplicación.')
      return
    }
    setInvalidField(null)
    setFeedback(null)
    setIsLoading(true)
    setPhase('pending')
    try {
      const auth = await verifyMfaCode(mfaCode)
      if (auth.authenticated && auth.credential_change_required) {
        setMode('change-password')
        setFeedback({ tone: 'info', message: 'Por seguridad, reemplaza la contraseña temporal antes de continuar.' })
        setPhase('idle')
        setIsLoading(false)
        return
      }
      setPhase('success')
      await wait(SUCCESS_HOLD_MS)
      onLoginSuccess()
    } catch (reason) {
      const expired = reason instanceof ApiClientError && (reason.code === 'MFA_SESSION_EXPIRED' || reason.code === 'MFA_LOCKED')
      if (expired) setMode('login')
      setMfaCode('')
      setFeedback({
        tone: 'error',
        message: reason instanceof ApiClientError ? reason.message : 'No pudimos verificar el código. Inténtalo nuevamente.',
      })
      setPhase('idle')
      setIsLoading(false)
      if (!expired) window.setTimeout(() => document.getElementById('mfa-code')?.focus(), 0)
    }
  }

  const handleResetRequest = async (event: FormEvent) => {
    event.preventDefault()
    if (!username.trim()) {
      rejectField('reset-username', 'Ingresa tu usuario.')
      return
    }
    setInvalidField(null)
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
    if (!password || !passwordConfirmation) {
      rejectField(!password ? 'new-password' : 'password-confirmation', 'Completa ambos campos para cambiar la contraseña.')
      return
    }
    setInvalidField(null)
    setFeedback(null)
    setIsLoading(true)
    setPhase('pending')
    try {
      await changeRequiredPassword(password, passwordConfirmation)
      setPassword('')
      setPasswordConfirmation('')
      setPhase('success')
      await wait(SUCCESS_HOLD_MS)
      onLoginSuccess()
    } catch (reason) {
      setFeedback({
        tone: 'error',
        message: reason instanceof ApiClientError
          ? reason.message
          : 'No pudimos cambiar la contraseña en este momento.',
      })
      setPhase('idle')
      setIsLoading(false)
    }
  }

  const showLogin = mode === 'login' || mode === 'reset'

  const feedbackNotice = mode === 'login' && activeLock
    ? <LockNotice lock={activeLock} onExpire={clearLock} />
    : mode !== 'reset' && feedback && <p id={FEEDBACK_ID} className={`login-notice is-${feedback.tone}`} role={feedback.tone === 'error' ? 'alert' : 'status'}>
      <NoticeIcon tone={feedback.tone} />
      <span className="login-notice__text">{feedback.message}</span>
    </p>

  return <main className="login-page">
    <section className="login-content" aria-labelledby="login-title" inert={mode === 'reset'}>
      <div className="login-shell">
        <aside className="login-brand">
          <LoginArtwork />
          <div className="login-brand__identity" role="img" aria-label="TSM Core, Manufacturing Execution System">
            <span className="login-brand__emblem">
              <img src={emblem} alt="" aria-hidden="true" className="login-brand__logo" width={52} height={52} />
            </span>
            <div className="login-brand__text">
              <span className="login-brand__name">TSM Core</span>
              <p>Manufacturing Execution System</p>
            </div>
          </div>
          <span className="login-brand__legal">© 2026 TSM Core</span>
        </aside>

        <div className="login-panel">
          {showLogin && <a className="login-home-link" href={landingHref()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
            Volver al inicio
          </a>}

          <div className={`login-card${showLogin ? ' is-sign-in' : ''}`}>
            <header className="login-header">
              {showLogin ? <ShiftGreeting /> : <h1 id="login-title">{HEADINGS[mode]?.title}</h1>}
              <p>{showLogin ? 'Ingresa a tu espacio de trabajo' : HEADINGS[mode]?.subtitle}</p>
            </header>

            <div className="login-feedback" aria-live="polite" aria-atomic="true">
              {feedbackNotice}
            </div>

            {mode === 'mfa' ? <form className="login-form" onSubmit={handleMfaVerify} aria-busy={isLoading} noValidate>
              <div className="login-field">
                <label htmlFor="mfa-code">Código de verificación</label>
                <div className="login-input-wrap">
                  <input
                    id="mfa-code"
                    className="mfa-enroll__code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={mfaCode}
                    onChange={(event) => { setMfaCode(normalizeMfaCode(event.target.value)); setInvalidField(null) }}
                    disabled={isLoading}
                    autoFocus
                    aria-invalid={invalidField === 'mfa-code' || undefined}
                    aria-describedby={invalidField === 'mfa-code' ? FEEDBACK_ID : undefined}
                    required
                  />
                </div>
              </div>
              <SubmitButton phase={phase} label="Verificar" pendingLabel="Verificando código" successLabel="Acceso aprobado" />
              <span className="sr-only" role="status">
                {phase === 'pending' ? 'Verificando código' : phase === 'success' ? 'Acceso aprobado' : ''}
              </span>
              <button
                type="button"
                className="login-reset-link"
                onClick={() => { setMode('login'); setFeedback(null); setMfaCode('') }}
                disabled={isLoading}
              >
                Volver a usuario y contraseña
              </button>
            </form> : mode === 'mfa-setup' ? <div className="login-form">
              <MfaEnrollment onEnabled={onLoginSuccess} fieldClassName="login-field" buttonClassName="login-submit is-idle" />
            </div> : showLogin ? <form className="login-form" onSubmit={handleLogin} aria-busy={isLoading} noValidate>
              <div className="login-field">
                <label htmlFor="username">Usuario</label>
                <div className="login-input-wrap has-icon">
                  <FieldIcon kind="user" />
                  <input
                    id="username"
                    type="text"
                    value={username}
                    onChange={(event) => { setUsername(event.target.value); setInvalidField(null) }}
                    disabled={isLoading}
                    autoFocus={mode === 'login'}
                    autoComplete="username"
                    aria-invalid={invalidField === 'username' || undefined}
                    aria-describedby={invalidField === 'username' ? FEEDBACK_ID : undefined}
                    required
                  />
                </div>
              </div>
              <PasswordInput
                id="password"
                label="Contraseña"
                value={password}
                onChange={(value) => { setPassword(value); setInvalidField(null) }}
                disabled={isLoading}
                autoComplete="current-password"
                inputRef={passwordInputRef}
                invalid={invalidField === 'password'}
                shake={rejections}
              />
              <SubmitButton phase={phase} label="Ingresar" pendingLabel="Verificando acceso" successLabel="Acceso aprobado" blocked={activeLock !== null} />
              <span className="sr-only" role="status">
                {phase === 'pending' ? 'Verificando acceso' : phase === 'success' ? 'Acceso aprobado' : ''}
              </span>
              <button
                type="button"
                className="login-reset-link"
                onClick={() => { setFeedback(null); setMode('reset') }}
                disabled={isLoading}
              >
                ¿Olvidaste tu contraseña?
              </button>
            </form> : <form className="login-form" onSubmit={handlePasswordChange} aria-busy={isLoading} noValidate>
              <PasswordInput
                id="new-password"
                label="Nueva contraseña"
                value={password}
                onChange={(value) => { setPassword(value); setInvalidField(null) }}
                disabled={isLoading}
                autoComplete="new-password"
                invalid={invalidField === 'new-password'}
              />
              <PasswordInput
                id="password-confirmation"
                label="Confirmar contraseña"
                value={passwordConfirmation}
                onChange={(value) => { setPasswordConfirmation(value); setInvalidField(null) }}
                disabled={isLoading}
                autoComplete="new-password"
                invalid={invalidField === 'password-confirmation'}
              />
              <SubmitButton phase={phase} label="Guardar y continuar" pendingLabel="Guardando" successLabel="Contraseña actualizada" />
              <span className="sr-only" role="status">
                {phase === 'pending' ? 'Guardando contraseña' : phase === 'success' ? 'Contraseña actualizada' : ''}
              </span>
            </form>}
          </div>
        </div>
      </div>
    </section>

    {mode === 'reset' && <div className="login-modal" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !isLoading) { setMode('login'); setFeedback(null) }
    }}>
      <section ref={resetDialogRef} className="login-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="reset-title">
        <header>
          <h2 id="reset-title">Solicitar restablecimiento de contraseña</h2>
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
        <form onSubmit={handleResetRequest} aria-busy={isLoading} noValidate>
          <div className="login-field">
            <label htmlFor="reset-username">Usuario</label>
            <div className="login-input-wrap">
              <input
                ref={resetInputRef}
                id="reset-username"
                type="text"
                value={username}
                onChange={(event) => { setUsername(event.target.value); setInvalidField(null) }}
                disabled={isLoading}
                autoComplete="username"
                aria-invalid={invalidField === 'reset-username' || undefined}
                aria-describedby={invalidField === 'reset-username' ? RESET_FEEDBACK_ID : undefined}
                required
              />
            </div>
          </div>
          <div className="login-feedback" aria-live="polite" aria-atomic="true">
            {feedback && <p id={RESET_FEEDBACK_ID} className={`login-notice is-${feedback.tone}`} role={feedback.tone === 'error' ? 'alert' : 'status'}>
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
            <SubmitButton phase={isLoading ? 'pending' : 'idle'} label="Enviar solicitud" pendingLabel="Registrando" />
          </footer>
        </form>
      </section>
    </div>}
  </main>
}
