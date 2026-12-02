import { useState, type FormEvent } from 'react'
import { ApiClientError } from '../../shared/api/client'
import { confirmMfaSetup, startMfaSetup, type MfaSetup } from './api'
import './mfa.css'

/** Agrupa la clave de a cuatro para copiarla a mano sin perderse. */
export function formatMfaSecret(secret: string) {
  return secret.match(/.{1,4}/g)?.join(' ') ?? secret
}

/** Acepta "123 456" o "123456"; devuelve sólo los dígitos. */
export function normalizeMfaCode(value: string) {
  return value.replace(/\D/g, '').slice(0, 6)
}

/**
 * Alta del segundo factor (TSM-SEC-004): generar la clave, cargarla en la
 * aplicación autenticadora y confirmar con el primer código.
 *
 * Sin código QR para no sumar dependencias: en el teléfono el enlace abre la
 * aplicación directamente; en la computadora se escribe la clave.
 */
export function MfaEnrollment({ onEnabled, fieldClassName = '', buttonClassName = 'button button--primary' }: {
  onEnabled: () => void
  fieldClassName?: string
  buttonClassName?: string
}) {
  const [setup, setSetup] = useState<MfaSetup | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const generate = async () => {
    setBusy(true)
    setError(null)
    try {
      setSetup(await startMfaSetup())
    } catch (reason) {
      setError(reason instanceof ApiClientError ? reason.message : 'No se pudo generar la clave.')
    } finally {
      setBusy(false)
    }
  }

  const confirm = async (event: FormEvent) => {
    event.preventDefault()
    if (code.length !== 6) {
      setError('Escribe los 6 dígitos que muestra la aplicación.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await confirmMfaSetup(code)
      onEnabled()
    } catch (reason) {
      setCode('')
      setError(reason instanceof ApiClientError ? reason.message : 'No se pudo activar el segundo factor.')
      setBusy(false)
    }
  }

  if (!setup) return <div className="mfa-enroll">
    <p className="mfa-enroll__lead">
      Cada vez que entres, además de la contraseña te pediremos un código de 6 dígitos de una aplicación
      autenticadora (Google Authenticator, Microsoft Authenticator u otra).
    </p>
    {error && <p className="mfa-enroll__error" role="alert">{error}</p>}
    <button type="button" className={buttonClassName} onClick={generate} disabled={busy}>
      {busy ? 'Generando…' : 'Generar clave'}
    </button>
  </div>

  return <form className="mfa-enroll" onSubmit={confirm} noValidate>
    <ol className="mfa-enroll__steps">
      <li>
        En la aplicación autenticadora, agrega una cuenta con esta clave
        {' '}(o <a href={setup.otpauth_uri}>ábrela desde este teléfono</a>):
        <code className="mfa-enroll__secret" aria-label="Clave del segundo factor">{formatMfaSecret(setup.secret)}</code>
      </li>
      <li>Escribe el código que aparece en la aplicación.</li>
    </ol>
    <div className={fieldClassName}>
      <label htmlFor="mfa-setup-code">Código de la aplicación</label>
      <input
        id="mfa-setup-code"
        className="mfa-enroll__code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        value={code}
        onChange={(event) => { setCode(normalizeMfaCode(event.target.value)); setError(null) }}
        disabled={busy}
        aria-invalid={error ? true : undefined}
        required
      />
    </div>
    {error && <p className="mfa-enroll__error" role="alert">{error}</p>}
    <button type="submit" className={buttonClassName} disabled={busy}>
      {busy ? 'Activando…' : 'Activar segundo factor'}
    </button>
  </form>
}
