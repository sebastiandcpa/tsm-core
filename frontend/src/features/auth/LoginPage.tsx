import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type Ref } from 'react'
import '@fontsource-variable/inter/index.css'
import emblem from '../../assets/emblema-104.webp'
import { ApiClientError } from '../../shared/api/client'
import { landingHref } from '../../shared/hosts'
import {
  changeRequiredPassword,
  getResetCodeAvailability,
  loginUser,
  requestPasswordReset,
  requestResetCode,
  resetPasswordWithCode,
  verifyMfaCode,
} from './api'
import { MfaEnrollment, normalizeMfaCode } from './MfaEnrollment'
import './login.css'

type LoginMode = 'login' | 'reset' | 'reset-code' | 'change-password' | 'mfa' | 'mfa-setup'

interface LoginPageProps {
  onLoginSuccess: () => void
  initialMode?: 'login' | 'change-password' | 'mfa-setup'
}

type Feedback = { tone: 'error' | 'success' | 'info'; message: string } | null
type InvalidField = 'username' | 'password' | 'new-password' | 'password-confirmation' | 'reset-username' | 'reset-code' | 'mfa-code' | null

const FEEDBACK_ID = 'login-feedback-message'
/** Segundos antes de poder pedir otro código (igual que en el servidor). */
const RESEND_WAIT_SECONDS = 60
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

/** Los mismos trazos que el ingreso del ERP (seguridad/ingreso/ingreso.html), para que los dos se vean iguales. */
const FIELD_ICONS = {
  user: <path d="M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5" />,
  lock: <path d="M7 10.5h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" />,
  view: <><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  viewOff: <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7a12.6 12.6 0 0 1-3 4.2M6.6 6.6C4.4 8 2.8 10.2 2 12c1 2.5 5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />,
  back: <path d="M15 6l-6 6 6 6" />,
}

function FieldIcon({ name, className = 'login-input-icon' }: { name: keyof typeof FIELD_ICONS; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true">{FIELD_ICONS[name]}</svg>
}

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

function PasswordInput({ id, label, value, onChange, disabled, autoComplete, inputRef, invalid = false, shake = 0, aside }: {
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
  /** Enlace a la derecha de la etiqueta (¿Olvidaste tu contraseña?). */
  aside?: ReactNode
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
    <div className="login-field__head"><label htmlFor={id}>{label}</label>{aside}</div>
    <div className="login-input-wrap" ref={wrapRef}>
      <FieldIcon name="lock" />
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
        <FieldIcon name={visible ? 'viewOff' : 'view'} className="login-eye-icon" />
      </button>
    </div>
    { }
    <p id={hintId} className="login-caps" aria-live="polite">{capsLock ? 'Bloq Mayús activado' : ''}</p>
  </div>
}

const HEADINGS: Record<LoginMode, { title: string; subtitle: string }> = {
  login: { title: 'Ingresar', subtitle: 'Ingresa con tu usuario del MES.' },
  reset: { title: 'Recuperar contraseña', subtitle: 'Escribe tu usuario o tu correo.' },
  'reset-code': { title: 'Revisa tu correo', subtitle: 'Escribe el código que te llegó y elige tu contraseña nueva.' },
  'change-password': { title: 'Crea una nueva contraseña', subtitle: 'Debe tener entre 8 y 128 caracteres' },
  mfa: { title: 'Verificación en dos pasos', subtitle: 'Abre tu aplicación autenticadora' },
  'mfa-setup': { title: 'Activa la verificación en dos pasos', subtitle: 'Protege tu cuenta de administrador' },
}

/** Saludo según la hora, como pide el sistema de diseño. */
export function greeting(date = new Date()) {
  const hour = date.getHours()
  return hour >= 5 && hour < 12 ? 'Buenos días' : hour >= 12 && hour < 19 ? 'Buenas tardes' : 'Buenas noches'
}

/** Emblema y sistema, dentro de la tarjeta (propuesta A2 aprobada el 2026-12-10). */
function Brand() {
  return <div className="acceso__marca">
    <img src={emblem} alt="TSM Core" width={48} height={48} />
    <p className="acceso__fila" aria-hidden="true"><span className="acceso__sistema">MES</span><span className="acceso__rotulo">Producción</span></p>
  </div>
}

function SubmitButton({ phase, label, pendingLabel, successLabel, blocked = false }: {
  phase: SubmitPhase
  label: string
  pendingLabel: string
  successLabel?: string
  blocked?: boolean
}) {
  const text = phase === 'pending' ? pendingLabel : phase === 'success' && successLabel ? successLabel : label

  const arrow = phase === 'success' && Boolean(successLabel)
  return <button type="submit" className={`login-submit is-${phase}`} disabled={phase !== 'idle' || blocked}>
    {phase === 'success' && successLabel && <span className="login-submit__sheen" aria-hidden="true" />}
    <span className="login-submit__label" key={text}>
      {text}
      {arrow && <svg className="login-submit__enter" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 8.5l3 3 7-7" />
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
  const [resetCode, setResetCode] = useState('')
  /** null mientras se consulta si el servidor puede enviar el código por correo. */
  const [codeAvailable, setCodeAvailable] = useState<boolean | null>(null)
  const [resendIn, setResendIn] = useState(0)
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
  const passwordInputRef = useRef<HTMLInputElement>(null)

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
    if (resendIn <= 0) return undefined
    const timer = window.setTimeout(() => setResendIn((seconds) => Math.max(0, seconds - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [resendIn])

  const goTo = useCallback((next: LoginMode, nextFeedback: Feedback = null) => {
    setMode(next)
    setFeedback(nextFeedback)
    setInvalidField(null)
    setPhase('idle')
    setIsLoading(false)
  }, [])

  const rejectField = useCallback((field: NonNullable<InvalidField>, message: string) => {
    setInvalidField(field)
    setFeedback({ tone: 'error', message })
    window.setTimeout(() => document.getElementById(field)?.focus(), 0)
  }, [])

  const openReset = () => {
    goTo('reset')
    setCodeAvailable(null)
    void getResetCodeAvailability().then(setCodeAvailable)
    window.setTimeout(() => document.getElementById('reset-username')?.focus(), 0)
  }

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

  /** Con correo configurado envía el código; si no, deja la solicitud al administrador como siempre. */
  const handleResetRequest = async (event: FormEvent) => {
    event.preventDefault()
    if (!username.trim()) {
      rejectField('reset-username', codeAvailable ? 'Escribe tu usuario o tu correo.' : 'Ingresa tu usuario.')
      return
    }
    setInvalidField(null)
    setFeedback(null)
    setIsLoading(true)
    setPhase('pending')
    try {
      if (codeAvailable) {
        await requestResetCode(username.trim())
        setResetCode('')
        setPassword('')
        setPasswordConfirmation('')
        setResendIn(RESEND_WAIT_SECONDS)
        goTo('reset-code', {
          tone: 'info',
          message: 'Si la cuenta tiene un correo registrado, ya le llegó un código. Vence en 15 minutos; revisa también la carpeta de spam.',
        })
        window.setTimeout(() => document.getElementById('reset-code')?.focus(), 0)
        return
      }
      const message = await requestPasswordReset(username)
      setFeedback({ tone: 'success', message })
    } catch (reason) {
      setFeedback({
        tone: 'error',
        message: reason instanceof ApiClientError
          ? reason.message
          : 'No pudimos registrar la solicitud en este momento. Inténtalo nuevamente.',
      })
    }
    setPhase('idle')
    setIsLoading(false)
  }

  const handleResend = async () => {
    if (resendIn > 0 || isLoading) return
    setIsLoading(true)
    try {
      await requestResetCode(username.trim())
      setResendIn(RESEND_WAIT_SECONDS)
      setFeedback({ tone: 'info', message: 'Te enviamos otro código. Usa el más reciente.' })
    } catch (reason) {
      setFeedback({ tone: 'error', message: reason instanceof ApiClientError ? reason.message : 'No pudimos enviar el código.' })
    } finally {
      setIsLoading(false)
    }
  }

  const handleResetWithCode = async (event: FormEvent) => {
    event.preventDefault()
    if (resetCode.length !== 6) {
      rejectField('reset-code', 'Escribe los 6 dígitos del código que te llegó al correo.')
      return
    }
    if (!password || !passwordConfirmation) {
      rejectField(!password ? 'new-password' : 'password-confirmation', 'Escribe tu contraseña nueva dos veces.')
      return
    }
    if (password !== passwordConfirmation) {
      rejectField('password-confirmation', 'Las contraseñas no coinciden.')
      return
    }
    setInvalidField(null)
    setFeedback(null)
    setIsLoading(true)
    setPhase('pending')
    try {
      await resetPasswordWithCode(username.trim(), resetCode, password, passwordConfirmation)
      setPassword('')
      setPasswordConfirmation('')
      setResetCode('')
      if (username.includes('@')) setUsername('')
      goTo('login', { tone: 'success', message: 'Listo, tu contraseña cambió. Ya puedes ingresar con la nueva.' })
    } catch (reason) {
      setFeedback({
        tone: 'error',
        message: reason instanceof ApiClientError ? reason.message : 'No pudimos cambiar la contraseña en este momento.',
      })
      setPhase('idle')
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

  const backToLogin = <button type="button" className="login-reset-link" onClick={() => goTo('login')} disabled={isLoading}>
    Volver a ingresar
  </button>

  const feedbackNotice = mode === 'login' && activeLock
    ? <LockNotice lock={activeLock} onExpire={clearLock} />
    : feedback && <p id={FEEDBACK_ID} className={`login-notice is-${feedback.tone}`} role={feedback.tone === 'error' ? 'alert' : 'status'}>
      <NoticeIcon tone={feedback.tone} />
      <span className="login-notice__text">{feedback.message}</span>
    </p>

  const heading = HEADINGS[mode]
  const subtitle = mode === 'reset' && codeAvailable === false
    ? 'Tu solicitud llegará al administrador, que te dará una contraseña temporal.'
    : mode === 'reset' && codeAvailable
      ? 'Escribe tu usuario o tu correo. Te enviaremos un código de 6 dígitos al correo registrado.'
      : heading.subtitle

  const showLinks = mode === 'login' || mode === 'reset' || mode === 'reset-code'

  return <main className="login-page acceso">
    <div className="acceso__arriba">
      {showLinks && <a className="acceso__volver" href={landingHref()}>
        <FieldIcon name="back" className="acceso__volver-icono" />Regresar
      </a>}
    </div>
    <div className="acceso__caja">
      <section className="login-card" aria-labelledby="login-title">
        <Brand />
        <header className="login-header">
          <h1 id="login-title">{mode === 'login' ? greeting() : heading.title}</h1>
          <p>{subtitle}</p>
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
                className="login-code"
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
        </div> : mode === 'login' ? <form className="login-form" onSubmit={handleLogin} aria-busy={isLoading} noValidate>
          <div className="login-field">
            <label htmlFor="username">Usuario</label>
            <div className="login-input-wrap">
              <FieldIcon name="user" />
              <input
                id="username"
                type="text"
                value={username}
                onChange={(event) => { setUsername(event.target.value); setInvalidField(null) }}
                disabled={isLoading}
                autoFocus
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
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
            aside={<button type="button" className="login-reset-link login-reset-link--aside" onClick={openReset} disabled={isLoading}>
              ¿Olvidaste tu contraseña?
            </button>}
          />
          <SubmitButton phase={phase} label="Ingresar" pendingLabel="Verificando acceso" successLabel="Acceso aprobado" blocked={activeLock !== null} />
          <span className="sr-only" role="status">
            {phase === 'pending' ? 'Verificando acceso' : phase === 'success' ? 'Acceso aprobado' : ''}
          </span>
        </form> : mode === 'reset' ? <form className="login-form" onSubmit={handleResetRequest} aria-busy={isLoading} noValidate>
          <div className="login-field">
            <label htmlFor="reset-username">{codeAvailable ? 'Usuario o correo' : 'Usuario'}</label>
            <div className="login-input-wrap">
              <FieldIcon name="user" />
              <input
                id="reset-username"
                type="text"
                value={username}
                onChange={(event) => { setUsername(event.target.value); setInvalidField(null) }}
                disabled={isLoading || codeAvailable === null}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={invalidField === 'reset-username' || undefined}
                aria-describedby={invalidField === 'reset-username' ? FEEDBACK_ID : undefined}
                required
              />
            </div>
          </div>
          <SubmitButton
            phase={phase}
            label={codeAvailable ? 'Enviar código' : 'Enviar solicitud'}
            pendingLabel={codeAvailable ? 'Enviando código' : 'Registrando'}
            blocked={codeAvailable === null}
          />
          {backToLogin}
          {codeAvailable && <p className="login-hint">Si no tienes correo registrado, pídele al administrador una contraseña temporal.</p>}
        </form> : mode === 'reset-code' ? <form className="login-form" onSubmit={handleResetWithCode} aria-busy={isLoading} noValidate>
          <div className="login-field">
            <label htmlFor="reset-code">Código de 6 dígitos</label>
            <div className="login-input-wrap">
              <input
                id="reset-code"
                className="login-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={resetCode}
                onChange={(event) => { setResetCode(normalizeMfaCode(event.target.value)); setInvalidField(null) }}
                disabled={isLoading}
                aria-invalid={invalidField === 'reset-code' || undefined}
                aria-describedby={invalidField === 'reset-code' ? FEEDBACK_ID : undefined}
                required
              />
            </div>
          </div>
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
          <SubmitButton phase={phase} label="Cambiar contraseña" pendingLabel="Guardando" />
          <div className="login-links">
            <button type="button" className="login-reset-link" onClick={handleResend} disabled={isLoading || resendIn > 0}>
              {resendIn > 0 ? `Reenviar código en ${resendIn} s` : 'Reenviar código'}
            </button>
            {backToLogin}
          </div>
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
      </section>

    </div>
    <footer className="acceso__pie">
      <span>© {new Date().getFullYear()} TSM Core</span>
      <span>Technology for Smart Manufacturing</span>
    </footer>
  </main>
}
