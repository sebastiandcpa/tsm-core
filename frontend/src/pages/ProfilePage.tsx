import { useEffect, useState, type FormEvent } from 'react'
import { ApiClientError } from '../shared/api/client'
import { getProfile, updatePassword, updateProfile, type ProfileData } from '../api/profile'
import { ErrorState, LoadingState } from '../shared/ui/PageState'
import { StatusBadge } from '../shared/ui/StatusBadge'
import '../styles/profile.css'

// utils/rbac_catalog.ROLE_SEED — the API returns role keys, not display names.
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

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordFeedback, setPasswordFeedback] = useState<Feedback>(null)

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

  function handleSaveProfile(event: FormEvent) {
    event.preventDefault()
    setProfileFeedback(null)
    updateProfile({ nombre, username })
      .then((response) => {
        setProfile(response.data)
        setProfileFeedback({ tone: 'ok', message: 'Perfil actualizado.' })
      })
      .catch((reason: unknown) => {
        setProfileFeedback({
          tone: 'error',
          message: reason instanceof ApiClientError ? reason.message : 'No se pudo actualizar el perfil.',
        })
      })
  }

  function handleChangePassword(event: FormEvent) {
    event.preventDefault()
    setPasswordFeedback(null)
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ tone: 'error', message: 'Las contraseñas no coinciden.' })
      return
    }
    updatePassword({
      current_password: currentPassword,
      new_password: newPassword,
      confirmation: confirmPassword,
    })
      .then(() => {
        setPasswordFeedback({ tone: 'ok', message: 'Contraseña actualizada.' })
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
      })
      .catch((reason: unknown) => {
        // The API explains why (current password, length, repetition): keep its message.
        setPasswordFeedback({
          tone: 'error',
          message: reason instanceof ApiClientError ? reason.message : 'No se pudo cambiar la contraseña.',
        })
      })
  }

  const passwordStrength = !newPassword
    ? ''
    : newPassword.length < 6 ? 'Débil' : newPassword.length < 10 ? 'Media' : 'Fuerte'

  if (loading) return <LoadingState label="Cargando perfil" />
  if (loadError) return <ErrorState message={loadError} retry={() => setReloadKey((key) => key + 1)} />
  if (!profile) return null

  const primaryRole = profile.roles.length > 0
    ? (ROLE_LABELS[profile.roles[0]] || profile.roles[0])
    : 'Sin rol asignado'

  return (
    <div className="page profile-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Mi perfil</h1>
          <p className="page-subtitle">Datos de cuenta, acceso y credenciales</p>
        </div>
        <span className="page-header__note">Usuario · {profile.username}</span>
      </header>

      <section className="summary-strip" aria-label="Identidad de la cuenta">
        <div className="summary-cell summary-cell--dark summary-cell--text">
          <span>Usuario</span>
          <strong title={profile.nombre}>{profile.nombre}</strong>
          <small>{profile.username}</small>
        </div>
        <div className="summary-cell summary-cell--text">
          <span>Rol principal</span>
          <strong title={primaryRole}>{primaryRole}</strong>
          <small>{profile.roles.length} {profile.roles.length === 1 ? 'rol asignado' : 'roles asignados'}</small>
        </div>
        <div className="summary-cell profile-state-cell">
          <span>Estado de acceso</span>
          <StatusBadge status={profile.activo ? 'Activo' : 'Inactivo'} />
          <small>{profile.activo ? 'Puede iniciar sesión' : 'Acceso deshabilitado'}</small>
        </div>
      </section>

      <div className="profile-grid">
        <section className="workspace-panel" aria-label="Información de la cuenta">
          <header className="panel-header">
            <p>Información de la cuenta</p>
            <small>Datos editables</small>
          </header>
          <form className="panel-body profile-form" onSubmit={handleSaveProfile}>
            {profileFeedback && (
              <p className={`profile-feedback is-${profileFeedback.tone}`} role="status">{profileFeedback.message}</p>
            )}
            <div className="field">
              <label htmlFor="profile-name">Nombre</label>
              <input
                id="profile-name"
                type="text"
                value={nombre}
                onChange={(event) => setNombre(event.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="profile-username">Nombre de usuario</label>
              <input
                id="profile-username"
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                required
              />
            </div>
            <div className="profile-form__actions">
              <button type="submit" className="button button--primary">Guardar cambios</button>
            </div>
          </form>
        </section>

        <section className="workspace-panel" aria-label="Roles y acceso">
          <header className="panel-header">
            <p>Roles y acceso</p>
            <small>Asignado por administración</small>
          </header>
          <div className="panel-body">
            <ul className="profile-roles">
              {profile.roles.length === 0 && <li className="is-empty">Sin rol asignado</li>}
              {profile.roles.map((role) => (
                <li key={role}>
                  <strong>{ROLE_LABELS[role] || role}</strong>
                  <small>{role}</small>
                </li>
              ))}
            </ul>
            <p className="panel-note profile-roles-note">
              Los roles determinan qué módulos y acciones están disponibles. Su modificación corresponde a
              Gestión de accesos.
            </p>
          </div>
        </section>

        <section className="workspace-panel profile-security" aria-label="Seguridad">
          <header className="panel-header">
            <p>Seguridad</p>
            <small>Cambio de contraseña</small>
          </header>
          <form className="panel-body profile-form" onSubmit={handleChangePassword}>
            {passwordFeedback && (
              <p className={`profile-feedback is-${passwordFeedback.tone}`} role="status">{passwordFeedback.message}</p>
            )}
            <div className="profile-password-grid">
              <div className="field">
                <label htmlFor="profile-current-password">Contraseña actual</label>
                <input
                  id="profile-current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="profile-new-password">Nueva contraseña</label>
                <input
                  id="profile-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  required
                />
                {passwordStrength && <small className="profile-strength">Seguridad: {passwordStrength}</small>}
              </div>
              <div className="field">
                <label htmlFor="profile-confirm-password">Confirmar contraseña</label>
                <input
                  id="profile-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                />
              </div>
            </div>
            <div className="profile-form__actions">
              <button
                type="submit"
                className="button button--primary"
                disabled={!currentPassword || !newPassword || !confirmPassword}
              >
                Cambiar contraseña
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  )
}
