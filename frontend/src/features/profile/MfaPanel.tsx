import { useEffect, useState, type FormEvent } from 'react'
import { ApiClientError } from '../../shared/api/client'
import { disableMfa, getMfaStatus, type MfaStatus } from '../auth/api'
import { MfaEnrollment, normalizeMfaCode } from '../auth/MfaEnrollment'

/** Verificación en dos pasos desde el perfil (TSM-SEC-004). */
export function MfaPanel() {
  const [status, setStatus] = useState<MfaStatus | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; message: string } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getMfaStatus(controller.signal).then(setStatus).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      setLoadError(reason instanceof ApiClientError ? reason.message : 'No se pudo consultar el segundo factor.')
    })
    return () => controller.abort()
  }, [reloadKey])

  const handleDisable = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setFeedback(null)
    try {
      await disableMfa(password, code)
      setPassword('')
      setCode('')
      setFeedback({ tone: 'ok', message: 'Segundo factor desactivado. Ahora entras sólo con contraseña.' })
      setReloadKey((key) => key + 1)
    } catch (reason) {
      setCode('')
      setFeedback({ tone: 'error', message: reason instanceof ApiClientError ? reason.message : 'No se pudo desactivar.' })
    } finally {
      setBusy(false)
    }
  }

  return <section className="workspace-panel profile-security-panel" aria-label="Verificación en dos pasos">
    <header className="panel-header profile-security-header">
      <div>
        <p>Verificación en dos pasos</p>
        <small>{status?.enabled ? 'Activa: al entrar se pide un código' : 'Un código del teléfono además de la contraseña'}</small>
      </div>
    </header>
    <div className="panel-body profile-form">
      {loadError && <p className="profile-feedback is-error" role="alert">{loadError}</p>}
      {feedback && <p className={`profile-feedback is-${feedback.tone}`} role="status">{feedback.message}</p>}
      {status?.available === false && <p className="profile-feedback" role="status">
        La verificación en dos pasos estará disponible cuando se actualice la base de datos.</p>}
      {status && status.available !== false && !status.enabled && <MfaEnrollment fieldClassName="field" onEnabled={() => {
        setFeedback({ tone: 'ok', message: 'Segundo factor activado. Desde tu próximo ingreso se pedirá el código.' })
        setReloadKey((key) => key + 1)
      }} />}
      {status?.enabled && (status.required
        ? <p className="panel-note">Los administradores deben mantener el segundo factor. Si pierdes el teléfono, pide que lo restablezcan.</p>
        : <form className="mfa-enroll" onSubmit={handleDisable} noValidate>
          <p className="mfa-enroll__lead">Para desactivarlo confirma tu contraseña y un código vigente.</p>
          <div className="field">
            <label htmlFor="mfa-disable-password">Contraseña actual</label>
            <input id="mfa-disable-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} required />
          </div>
          <div className="field">
            <label htmlFor="mfa-disable-code">Código de la aplicación</label>
            <input id="mfa-disable-code" className="mfa-enroll__code" type="text" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(normalizeMfaCode(event.target.value))} disabled={busy} required />
          </div>
          <button type="submit" className="button" disabled={busy || !password || code.length !== 6}>
            {busy ? 'Desactivando…' : 'Desactivar segundo factor'}
          </button>
        </form>)}
    </div>
  </section>
}
