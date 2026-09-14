import { useEffect, useState, type FormEvent } from 'react'
import { ApiClientError } from '../../shared/api/client'
import { ErrorState, LoadingState } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import { initialsOf } from '../../shared/ui/identity'
import { getProfile, updatePassword, updateProfile, type ProfileData } from './api'
import './profile.css'

const ROLE_LABELS: Record<string, string> = {
  administrador_sistema: 'Administrador del sistema',
  produccion_oficina: 'Producción Oficina',
  produccion_planta: 'Producción Planta',
  planeamiento: 'Planeamiento',
  almacen: 'Almacén',
  logistica: 'Logística',
  calidad: 'Calidad',
  comercial: 'Comercial',
  gerencia: 'Gerencia',
  administracion: 'Administración',
}

type Feedback = { tone: 'ok' | 'error'; message: string } | null

export function ProfilePage() {
  const [profile, setProfile] = useState<ProfileData | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [nombre, setNombre] = useState('')
  const [username, setUsername] = useState('')
  const [profileFeedback, setProfileFeedback] = useState<Feedback>(null)
  const [profileToast, setProfileToast] = useState<string | null>(null)
  const [savingProfile, setSavingProfile] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordFeedback, setPasswordFeedback] = useState<Feedback>(null)
  const [savingPassword, setSavingPassword] = useState(false)
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const requirements = [
    { met: newPassword.length >= 8, label: 'Mínimo 8 caracteres' },
    { met: /[A-Z]/.test(newPassword), label: 'Una mayúscula' },
    { met: /[a-z]/.test(newPassword), label: 'Una minúscula' },
    { met: /[0-9]/.test(newPassword), label: 'Un número' },
    { met: /[^A-Za-z0-9]/.test(newPassword), label: 'Un símbolo' },
  ]
  const strengthScore = requirements.filter((item) => item.met).length
  const allCriteriaMet = strengthScore === requirements.length
  const isTypingNew = newPassword.length > 0
  const isTypingConfirm = confirmPassword.length > 0
  const passwordsMatch = isTypingConfirm && newPassword === confirmPassword
  const canSubmitPassword = currentPassword.length > 0 && allCriteriaMet && passwordsMatch && !savingPassword
  const strengthLabel = !newPassword
    ? 'Sin evaluar'
    : strengthScore <= 1
      ? 'Muy débil'
      : strengthScore <= 2
        ? 'Débil'
        : strengthScore <= 3
          ? 'Aceptable'
          : strengthScore <= 4
            ? 'Buena'
            : 'Excelente'

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError(null)
    getProfile(controller.signal)
      .then((response) => {
        setProfile(response.data)
        setNombre(response.data.nombre)
        setUsername(response.data.username)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setLoadError(reason instanceof ApiClientError ? reason.message : 'No se pudo cargar el perfil.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reloadKey])

  useEffect(() => {
    if (!profileToast) return undefined
    const timeout = window.setTimeout(() => setProfileToast(null), 3000)
    return () => window.clearTimeout(timeout)
  }, [profileToast])

  async function handleSaveProfile(event: FormEvent) {
    event.preventDefault()
    if (savingProfile) return
    setProfileFeedback(null)
    setSavingProfile(true)
    try {
      const response = await updateProfile({ nombre, username })
      // PUT /profile devuelve sólo la identidad editable. Conservamos roles y
      // estado, que pertenecen al GET, para no reemplazar el perfil por una
      // respuesta parcial y provocar el error boundary.
      setProfile((current) => current ? { ...current, ...response.data } : current)
      setProfileToast('Los cambios se hicieron correctamente.')
    } catch (reason) {
      setProfileFeedback({
        tone: 'error',
        message: reason instanceof ApiClientError ? reason.message : 'No se pudo actualizar el perfil.',
      })
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleChangePassword(event: FormEvent) {
    event.preventDefault()
    if (!canSubmitPassword) return
    setPasswordFeedback(null)
    setSavingPassword(true)
    try {
      await updatePassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirmation: confirmPassword,
      })
      setPasswordFeedback({ tone: 'ok', message: 'Contraseña actualizada correctamente.' })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (reason) {
      setPasswordFeedback({
        tone: 'error',
        message: reason instanceof ApiClientError ? reason.message : 'No se pudo cambiar la contraseña.',
      })
    } finally {
      setSavingPassword(false)
    }
  }

  if (loading) return <LoadingState label="Cargando perfil" />
  if (loadError) return <ErrorState message={loadError} retry={() => setReloadKey((key) => key + 1)} />
  if (!profile) return null

  const primaryRole = profile.roles.length > 0
    ? (ROLE_LABELS[profile.roles[0]] || profile.roles[0])
    : 'Sin rol asignado'
  const profileUnchanged = nombre.trim() === profile.nombre && username.trim() === profile.username

  return (
    <div className="page profile-page">
      {profileToast && (
        <div className="profile-toast" role="status" aria-live="polite">
          <span className="profile-toast__icon"><Icon name="check" size={16} /></span>
          <span>{profileToast}</span>
        </div>
      )}
      <header className="page-header">
        <div>
          <h1 className="page-title">Mi perfil</h1>
          <p className="page-subtitle">Administra tu identidad y la seguridad de tu cuenta</p>
        </div>
      </header>

      <section className="profile-hero" aria-label="Identidad de la cuenta">
        <div className="profile-hero__identity">
          <span className="profile-avatar" aria-hidden="true">{initialsOf(profile.nombre)}</span>
          <div>
            <h2>{profile.nombre}</h2>
            <p>@{profile.username} · {primaryRole}</p>
          </div>
        </div>
        <dl className="profile-hero__facts">
          <div>
            <dt>Estado</dt>
            <dd><span className={`profile-state-dot ${profile.activo ? 'is-active' : 'is-inactive'}`} />{profile.activo ? 'Activo' : 'Inactivo'}</dd>
          </div>
          <div>
            <dt>Cuenta</dt>
            <dd>#{profile.id}</dd>
          </div>
        </dl>
      </section>

      <div className="profile-grid">
        <div className="profile-column">
          <section className="workspace-panel" aria-label="Información de la cuenta">
            <header className="panel-header">
              <p>Información de la cuenta</p>
              <small>Datos editables</small>
            </header>
            <form className="panel-body profile-form" onSubmit={handleSaveProfile}>
              {profileFeedback && <p className={`profile-feedback is-${profileFeedback.tone}`} role="status">{profileFeedback.message}</p>}
              <div className="profile-form-grid">
                <div className="field">
                  <label htmlFor="profile-name">Nombre</label>
                  <input id="profile-name" type="text" value={nombre} onChange={(event) => setNombre(event.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="profile-username">Nombre de usuario</label>
                  <input id="profile-username" type="text" value={username} onChange={(event) => setUsername(event.target.value)} required />
                </div>
              </div>
              <div className="profile-form__actions">
                <button type="submit" className="button button--primary" disabled={savingProfile || profileUnchanged}>
                  {savingProfile ? 'Guardando…' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </section>

          <section className="workspace-panel" aria-label="Roles y acceso">
            <header className="panel-header">
              <p>Roles y acceso</p>
              <small>Asignados por administración</small>
            </header>
            <div className="panel-body">
              <ul className="profile-roles">
                {profile.roles.length === 0 && <li className="is-empty">Sin rol asignado</li>}
                {profile.roles.map((role, index) => (
                  <li key={role}>
                    <div>
                      <strong>{ROLE_LABELS[role] || role}</strong>
                      <small>{index === 0 ? 'Rol principal' : 'Rol adicional'}</small>
                    </div>
                    <Icon name={index === 0 ? 'check' : 'access'} size={16} />
                  </li>
                ))}
              </ul>
              <p className="panel-note profile-roles-note">
                Los roles definen los módulos y acciones disponibles. Solo Gestión de accesos puede modificarlos.
              </p>
            </div>
          </section>
        </div>

        <section className="workspace-panel profile-security-panel" aria-label="Seguridad de la cuenta">
          <header className="panel-header profile-security-header">
            <div>
              <p>Seguridad de la cuenta</p>
              <small>Actualiza tu contraseña de acceso</small>
            </div>
            <Icon name="access" size={17} />
          </header>
          <form className="panel-body profile-form profile-security-form" onSubmit={handleChangePassword}>
            {passwordFeedback && (
              <p className={`profile-feedback is-${passwordFeedback.tone}`} role="status">
                <Icon name={passwordFeedback.tone === 'ok' ? 'check' : 'warning'} size={14} />
                {passwordFeedback.message}
              </p>
            )}

            <PasswordField
              id="profile-current-password"
              label="Contraseña actual"
              value={currentPassword}
              visible={showCurrentPassword}
              onChange={setCurrentPassword}
              onToggle={() => setShowCurrentPassword((visible) => !visible)}
              autoComplete="current-password"
            />

            <PasswordField
              id="profile-new-password"
              label="Nueva contraseña"
              value={newPassword}
              visible={showNewPassword}
              onChange={setNewPassword}
              onToggle={() => setShowNewPassword((visible) => !visible)}
              autoComplete="new-password"
            />

            <div className="profile-strength" aria-live="polite">
              <div className="profile-strength__label"><span>Seguridad</span><strong>{strengthLabel}</strong></div>
              <div className="profile-strength__track" aria-hidden="true">
                <span style={{ width: `${strengthScore * 20}%` }} data-score={strengthScore} />
              </div>
              <ul className="profile-requirements" aria-label="Requisitos de contraseña">
                {requirements.map((requirement) => (
                  <li className={isTypingNew && requirement.met ? 'is-met' : ''} key={requirement.label}>
                    <Icon name={isTypingNew && requirement.met ? 'check' : 'close'} size={13} />
                    {requirement.label}
                  </li>
                ))}
              </ul>
            </div>

            <PasswordField
              id="profile-confirm-password"
              label="Confirmar nueva contraseña"
              value={confirmPassword}
              visible={showConfirmPassword}
              onChange={setConfirmPassword}
              onToggle={() => setShowConfirmPassword((visible) => !visible)}
              autoComplete="new-password"
            />
            {isTypingConfirm && (
              <p className={`profile-password-match ${passwordsMatch ? 'is-match' : 'is-mismatch'}`}>
                <Icon name={passwordsMatch ? 'check' : 'warning'} size={13} />
                {passwordsMatch ? 'Las contraseñas coinciden.' : 'Las contraseñas aún no coinciden.'}
              </p>
            )}

            <footer className="profile-security-footer">
              <p><Icon name="access" size={14} />La contraseña protege todos tus módulos asignados.</p>
              <button type="submit" className="button button--primary" disabled={!canSubmitPassword}>
                {savingPassword ? 'Actualizando…' : 'Actualizar contraseña'}
              </button>
            </footer>
          </form>
        </section>
      </div>
    </div>
  )
}

function PasswordField({
  id,
  label,
  value,
  visible,
  onChange,
  onToggle,
  autoComplete,
}: {
  id: string
  label: string
  value: string
  visible: boolean
  onChange: (value: string) => void
  onToggle: () => void
  autoComplete: string
}) {
  return (
    <div className="field profile-password-field">
      <label htmlFor={id}>{label}</label>
      <div className="profile-password-input">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          required
        />
        <button type="button" onClick={onToggle} aria-label={visible ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`}>
          <Icon name={visible ? 'viewOff' : 'view'} size={16} />
        </button>
      </div>
    </div>
  )
}
