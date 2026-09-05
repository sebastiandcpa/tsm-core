import { useEffect, useState, type FormEvent } from 'react'
import { ApiClientError } from '../../shared/api/client'
import { getProfile, updatePassword, updateProfile, type ProfileData } from './api'
import { ErrorState, LoadingState } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import { initialsOf } from '../../shared/ui/identity'
import './profile.css'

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

  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  // Real-time password validation and dynamic strength
  const hasMinLength = newPassword.length >= 8
  const hasUppercase = /[A-Z]/.test(newPassword)
  const hasLowercase = /[a-z]/.test(newPassword)
  const hasNumber = /[0-9]/.test(newPassword)
  const hasSpecial = /[^A-Za-z0-9]/.test(newPassword)

  const strengthScore = [hasMinLength, hasUppercase, hasLowercase, hasNumber, hasSpecial].filter(Boolean).length
  const allCriteriaMet = strengthScore === 5
  const isTypingNew = newPassword.length > 0
  const isTypingConfirm = confirmPassword.length > 0
  const passwordsMatch = isTypingConfirm && newPassword === confirmPassword
  const canSubmitPassword = currentPassword.length > 0 && allCriteriaMet && passwordsMatch

  const strengthLabel = !newPassword
    ? ''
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

  function handleSaveProfile(event: FormEvent) {
    event.preventDefault()
    setProfileFeedback(null)
    updateProfile({ nombre, username })
      .then((response) => {
        setProfile(response.data)
        setProfileFeedback({ tone: 'ok', message: 'Perfil actualizado correctamente.' })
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
        setPasswordFeedback({ tone: 'ok', message: 'Contraseña actualizada correctamente.' })
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
      })
      .catch((reason: unknown) => {
        setPasswordFeedback({
          tone: 'error',
          message: reason instanceof ApiClientError ? reason.message : 'No se pudo cambiar la contraseña.',
        })
      })
  }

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
        <span className="page-header__note"><Icon name="profile" /> Usuario · {profile.username}</span>
      </header>

      {/* Franja superior unificada: Todos los 4 bloques con el mismo tamaño y ritmo visual */}
      <section className="summary-strip profile-identity-strip" aria-label="Identidad de la cuenta">
        {/* Bloque 1: Identidad (alineado a la izquierda) */}
        <div className="summary-cell profile-strip-cell profile-identity-cell">
          <span className="profile-avatar" aria-hidden="true">{initialsOf(profile.nombre)}</span>
          <div className="profile-identity-text">
            <strong className="profile-strip-title" title={profile.nombre}>{profile.nombre}</strong>
            <small className="profile-strip-sub">{profile.username}</small>
          </div>
        </div>

        {/* Bloque 2: Rol principal */}
        <div className="summary-cell profile-strip-cell">
          <span className="profile-strip-label">Rol principal</span>
          <strong className="profile-strip-title" title={primaryRole}>{primaryRole}</strong>
          <small className="profile-strip-sub">{profile.roles.length} {profile.roles.length === 1 ? 'rol asignado' : 'roles asignados'}</small>
        </div>

        {/* Bloque 3: Estado de acceso (mismo tamaño, armonioso con punto sutil) */}
        <div className="summary-cell profile-strip-cell profile-state-cell">
          <span className="profile-strip-label">Estado de acceso</span>
          <div className="profile-state-val-row">
            <span className={`profile-state-dot ${profile.activo ? 'is-active' : 'is-inactive'}`} aria-hidden="true" />
            <strong className={`profile-strip-title ${profile.activo ? 'is-positive' : 'is-negative'}`}>
              {profile.activo ? 'Activo' : 'Inactivo'}
            </strong>
            {profile.activo && <span className="profile-state-pill">En línea</span>}
          </div>
          <small className="profile-strip-sub">
            {profile.activo ? 'Acceso habilitado · Sesión activa' : 'Acceso deshabilitado'}
          </small>
        </div>

        {/* Bloque 4: Seguridad de cuenta */}
        <div className="summary-cell profile-strip-cell">
          <span className="profile-strip-label">Seguridad de cuenta</span>
          <strong className="profile-strip-title">Credenciales activas</strong>
          <small className="profile-strip-sub">ID #{profile.id} · Sesión autenticada</small>
        </div>
      </section>

      <div className="profile-grid">
        {/* Columna Izquierda: Información de cuenta + Roles y acceso */}
        <div className="profile-column">
          <section className="workspace-panel" aria-label="Información de la cuenta">
            <header className="panel-header">
              <p>Información de la cuenta</p>
              <small>Datos editables</small>
            </header>
            <form className="panel-body profile-form" onSubmit={handleSaveProfile}>
              {profileFeedback && (
                <p className={`profile-feedback is-${profileFeedback.tone}`} role="status">{profileFeedback.message}</p>
              )}
              <div className="profile-form-grid">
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
                {profile.roles.map((role, index) => (
                  <li className={index === 0 ? 'is-primary' : ''} key={role}>
                    <span><Icon name={index === 0 ? 'success' : 'profile'} /></span>
                    <div>
                      <strong>{ROLE_LABELS[role] || role}</strong>
                      <small>{index === 0 ? 'Rol principal de la sesión' : role}</small>
                    </div>
                  </li>
                ))}
              </ul>
              {/* Chips de texto limpios sin iconos */}
              <div className="profile-meta-chips">
                <span className="profile-meta-chip">Cuenta activa</span>
                <span className="profile-meta-chip">Permisos verificados</span>
                <span className="profile-meta-chip">ID #{profile.id}</span>
              </div>
              <p className="panel-note profile-roles-note">
                Los roles determinan qué módulos y acciones están disponibles. Su modificación corresponde a
                Gestión de accesos.
              </p>
            </div>
          </section>
        </div>

        {/* Columna Derecha: Panel de Seguridad Dinámico y Moderno */}
        <div className="profile-column">
          <section className="workspace-panel profile-security-panel" aria-label="Seguridad">
            <header className="panel-header profile-sec-header">
              <div className="profile-sec-title-group">
                <span className="profile-sec-icon-badge">
                  <Icon name="access" size={15} />
                </span>
                <div>
                  <p>Seguridad de la cuenta</p>
                  <small>Protección de credenciales y acceso</small>
                </div>
              </div>
              <span className={`profile-sec-status-chip ${allCriteriaMet && passwordsMatch ? 'is-ready' : isTypingNew ? 'is-typing' : 'is-idle'}`}>
                <i className="profile-sec-status-dot" />
                {allCriteriaMet && passwordsMatch ? 'Listo para guardar' : isTypingNew ? 'Validando requisitos' : 'Credenciales protegidas'}
              </span>
            </header>

            <form className="panel-body profile-form profile-sec-form" onSubmit={handleChangePassword}>
              {passwordFeedback && (
                <div className={`profile-feedback is-${passwordFeedback.tone}`} role="status">
                  <Icon name={passwordFeedback.tone === 'ok' ? 'check' : 'warning'} size={14} />
                  <span>{passwordFeedback.message}</span>
                </div>
              )}

              {/* Contraseña actual */}
              <div className="field profile-sec-field">
                <div className="profile-pw-header-row">
                  <label htmlFor="profile-current-password">Contraseña actual</label>
                  {currentPassword && (
                    <span className="profile-pw-tag is-verified">
                      <Icon name="check" size={11} /> Ingresada
                    </span>
                  )}
                </div>
                <div className={`profile-pw-input-wrap ${currentPassword ? 'is-valid' : ''}`}>
                  <input
                    id="profile-current-password"
                    type={showCurrentPassword ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    placeholder="••••••••••••"
                    required
                  />
                  <button
                    type="button"
                    className="profile-pw-toggle-btn"
                    onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                    title={showCurrentPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    aria-label={showCurrentPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  >
                    <Icon name={showCurrentPassword ? 'viewOff' : 'view'} size={15} />
                  </button>
                </div>
              </div>

              {/* Nueva contraseña con barra de fuerza interactiva */}
              <div className="field profile-sec-field">
                <div className="profile-pw-header-row">
                  <label htmlFor="profile-new-password">Nueva contraseña</label>
                  {isTypingNew && (
                    <span className={`profile-pw-tag strength-${strengthScore}`}>
                      {strengthLabel}
                    </span>
                  )}
                </div>
                <div className={`profile-pw-input-wrap ${isTypingNew ? (allCriteriaMet ? 'is-valid' : 'is-invalid') : ''}`}>
                  <input
                    id="profile-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    placeholder="Ingresa tu nueva contraseña segura"
                    required
                  />
                  <button
                    type="button"
                    className="profile-pw-toggle-btn"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    title={showNewPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    aria-label={showNewPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  >
                    <Icon name={showNewPassword ? 'viewOff' : 'view'} size={15} />
                  </button>
                </div>

                {/* Medidor visual dinámico de seguridad */}
                <div className="profile-strength-bar" aria-label="Nivel de seguridad de la contraseña">
                  <div className={`profile-strength-seg ${strengthScore >= 1 ? 'is-filled seg-1' : ''}`} />
                  <div className={`profile-strength-seg ${strengthScore >= 2 ? 'is-filled seg-2' : ''}`} />
                  <div className={`profile-strength-seg ${strengthScore >= 3 ? 'is-filled seg-3' : ''}`} />
                  <div className={`profile-strength-seg ${strengthScore >= 4 ? 'is-filled seg-4' : ''}`} />
                  <div className={`profile-strength-seg ${strengthScore >= 5 ? 'is-filled seg-5' : ''}`} />
                </div>

                {/* Tarjetas reactivas de criterios de seguridad */}
                <div className="profile-checklist-grid">
                  <div className={`profile-check-card ${isTypingNew ? (hasMinLength ? 'is-met' : 'is-unmet') : 'is-idle'}`}>
                    <span className="profile-check-icon">{hasMinLength ? '✓' : '•'}</span>
                    <span>Mínimo 8 caracteres</span>
                  </div>
                  <div className={`profile-check-card ${isTypingNew ? (hasUppercase ? 'is-met' : 'is-unmet') : 'is-idle'}`}>
                    <span className="profile-check-icon">{hasUppercase ? '✓' : '•'}</span>
                    <span>Mayúscula (A-Z)</span>
                  </div>
                  <div className={`profile-check-card ${isTypingNew ? (hasLowercase ? 'is-met' : 'is-unmet') : 'is-idle'}`}>
                    <span className="profile-check-icon">{hasLowercase ? '✓' : '•'}</span>
                    <span>Minúscula (a-z)</span>
                  </div>
                  <div className={`profile-check-card ${isTypingNew ? (hasNumber ? 'is-met' : 'is-unmet') : 'is-idle'}`}>
                    <span className="profile-check-icon">{hasNumber ? '✓' : '•'}</span>
                    <span>Número (0-9)</span>
                  </div>
                  <div className={`profile-check-card ${isTypingNew ? (hasSpecial ? 'is-met' : 'is-unmet') : 'is-idle'}`}>
                    <span className="profile-check-icon">{hasSpecial ? '✓' : '•'}</span>
                    <span>Símbolo (@$!%*?...)</span>
                  </div>
                </div>
              </div>

              {/* Confirmar contraseña */}
              <div className="field profile-sec-field">
                <div className="profile-pw-header-row">
                  <label htmlFor="profile-confirm-password">Confirmar nueva contraseña</label>
                </div>
                <div className={`profile-pw-input-wrap ${isTypingConfirm ? (passwordsMatch ? 'is-valid' : 'is-invalid') : ''}`}>
                  <input
                    id="profile-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Repite la contraseña para confirmar"
                    required
                  />
                  <button
                    type="button"
                    className="profile-pw-toggle-btn"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    title={showConfirmPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    aria-label={showConfirmPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  >
                    <Icon name={showConfirmPassword ? 'viewOff' : 'view'} size={15} />
                  </button>
                </div>
                {isTypingConfirm && (
                  <div className={`profile-match-banner ${passwordsMatch ? 'is-match' : 'is-mismatch'}`}>
                    <Icon name={passwordsMatch ? 'check' : 'warning'} size={12} />
                    <span>{passwordsMatch ? 'Las contraseñas coinciden correctamente.' : 'Las contraseñas no coinciden aún.'}</span>
                  </div>
                )}
              </div>

              {/* Pie de acción con recomendación y botón estilizado */}
              <div className="profile-sec-footer">
                <div className="profile-sec-advice">
                  <Icon name="access" size={14} />
                  <span>Tu nueva contraseña protegerá el acceso a todos tus módulos asignados.</span>
                </div>
                <button
                  type="submit"
                  className={`button button--primary profile-sec-submit ${canSubmitPassword ? 'is-ready' : ''}`}
                  disabled={!canSubmitPassword}
                >
                  <Icon name="check" size={14} />
                  <span>Actualizar contraseña</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  )
}

