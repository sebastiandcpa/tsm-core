import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { ErrorState, LoadingState } from '../../shared/ui/PageState'
import { Icon, type IconName } from '../../shared/ui/Icon'
import { initialsOf } from '../../shared/ui/identity'
import { NAV_ITEMS, NAV_GROUPS, TOP_LEVEL_ITEMS, canAccessModule } from '../../app/layouts/AppSidebar'
import { useIdentityUpdate, useSession } from '../../shared/session'
import { usePreferences } from '../../shared/preferences'
import { Modal } from '../../shared/ui/Modal'
import { tabStop, useTablistKeys } from '../../shared/ui/useTablistKeys'
import { MyReports, useMyReports } from '../support/MyReports'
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
  recursos_humanos: 'Recursos Humanos',
}

type Feedback = { tone: 'ok' | 'error'; message: string } | null
type ProfileTab = 'general' | 'security' | 'preferences' | 'access' | 'support'

const TABS: { id: ProfileTab; label: string; hint: string; icon: IconName }[] = [
  { id: 'general', label: 'Cuenta', hint: 'Nombre, usuario y roles', icon: 'profile' },
  { id: 'security', label: 'Contraseña', hint: 'Acceso a tu cuenta', icon: 'access' },
  { id: 'preferences', label: 'Preferencias', hint: 'Tema y menú', icon: 'preferences' },
  { id: 'access', label: 'Tus módulos', hint: 'El acceso de tu rol', icon: 'apps' },
  { id: 'support', label: 'Ayuda y reportes', hint: 'Tus reportes y sus respuestas', icon: 'help' },
]

/** Un enlace a una tarea del perfil abre directamente su pestaña. */
function tabFromSection(section: string | null): ProfileTab | null {
  return TABS.some((tab) => tab.id === section) ? section as ProfileTab : null
}

export function ProfilePage() {
  /**
   * Módulos que la sesión realmente puede abrir, calculados con la misma lista
   * que dibuja la navegación. Es la consecuencia concreta de los roles que el
   * perfil ya muestra; no se inventa ningún dato ni se consulta nada nuevo.
   */
  const session = useSession()
  const updateIdentity = useIdentityUpdate()
  const reportsResource = useMyReports()
  const modules = NAV_ITEMS.filter((item) => canAccessModule(session, item))
  const [editing, setEditing] = useState(false)
  const editTrigger = useRef<HTMLButtonElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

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
  const [searchParams, setSearchParams] = useSearchParams()
  const sectionTab = tabFromSection(searchParams.get('section'))
  const [tab, setTab] = useState<ProfileTab>(sectionTab ?? 'general')
  const tablistKeys = useTablistKeys()

  // Un aviso abierto con el perfil ya en pantalla también cambia de pestaña.
  useEffect(() => {
    if (sectionTab && sectionTab !== tab) selectTab(sectionTab, false)
  }, [sectionTab])

  /** Al salir de la pestaña, lo escrito en los campos de contraseña no se queda en memoria. */
  function selectTab(next: ProfileTab, updateUrl = true) {
    if (updateUrl) {
      const nextParams = new URLSearchParams(searchParams)
      nextParams.set('section', next)
      setSearchParams(nextParams, { replace: true })
    }
    setMobileDetail(true)
    if (next === tab) return
    setTab(next)
    resetPasswordDraft()
  }

  function resetPasswordDraft() {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setShowCurrentPassword(false)
    setShowNewPassword(false)
    setShowConfirmPassword(false)
    setPasswordFeedback(null)
  }

  const [mobileDetail, setMobileDetail] = useState(Boolean(sectionTab))
  const previousDetail = useRef(mobileDetail)
  useEffect(() => {
    if (window.matchMedia?.('(max-width: 860px)').matches) {
      if (mobileDetail) headingRef.current?.focus()
      else if (previousDetail.current) document.getElementById(`profile-tab-${tab}`)?.focus()
    }
    previousDetail.current = mobileDetail
  }, [mobileDetail, tab])

  const requirements = [
    { met: newPassword.length >= 8, label: 'Mínimo 8 caracteres' },
    { met: /[A-Z]/.test(newPassword), label: 'Una mayúscula' },
    { met: /[a-z]/.test(newPassword), label: 'Una minúscula' },
    { met: /[0-9]/.test(newPassword), label: 'Un número' },
    { met: /[^A-Za-z0-9]/.test(newPassword), label: 'Un símbolo' },
  ]
  const strengthScore = requirements.filter((item) => item.met).length
  const allCriteriaMet = strengthScore === requirements.length
  /**
   * Avance continuo del medidor.
   *
   * Contar sólo requisitos cumplidos daba cinco saltos de 20%: la primera
   * letra ya satisfacía "una minúscula" y la barra pegaba un brinco. Aquí la
   * longitud aporta avance en cada pulsación y los requisitos pesan según lo
   * escrito hasta ahora, de modo que la barra se llena de a poco. Cumplidos
   * los cinco requisitos llega exactamente al 100%.
   */
  const lengthProgress = Math.min(newPassword.length / 12, 1)
  const varietyProgress = strengthScore / requirements.length
  // Los requisitos no pesan completo hasta que la contraseña tiene cuerpo.
  const varietyWeight = Math.min(newPassword.length / 8, 1)
  const strengthRatio = newPassword.length === 0
    ? 0
    : allCriteriaMet
      ? 1
      : Math.min(0.94, lengthProgress * 0.5 + varietyProgress * varietyWeight * 0.5)
  const strengthTone = !newPassword
    ? 'idle'
    : strengthScore <= 2
      ? 'weak'
      : strengthScore === 3
        ? 'fair'
        : strengthScore === 4
          ? 'good'
          : 'strong'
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
      setNombre(response.data.nombre)
      setUsername(response.data.username)
      updateIdentity?.(response.data.nombre)
      setEditing(false)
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
  const reports = reportsResource.reports
  const responseCount = reports?.filter((report) => Boolean(report.response)).length
  const activeSection = TABS.find((entry) => entry.id === tab)!
  const descriptions: Record<ProfileTab, string> = {
    general: 'Cómo apareces en la app y con qué usuario entras.',
    security: 'Actualiza tu contraseña de acceso.',
    preferences: 'Elige cómo se ve la app en este navegador.',
    access: 'Todos los módulos, con el acceso que tiene tu rol en cada área.',
    support: 'Lo que enviaste y las respuestas que recibiste.',
  }

  function closeEditor() {
    if (savingProfile) return
    setEditing(false)
    setNombre(profile!.nombre)
    setUsername(profile!.username)
    setProfileFeedback(null)
  }

  return (
    <div className="page profile-page">
      {profileToast && (
        <div className="profile-toast" role="status" aria-live="polite">
          <span className="profile-toast__icon"><Icon name="check" size={16} /></span>
          <span>{profileToast}</span>
        </div>
      )}
      <div className={`profile-layout${mobileDetail ? ' is-detail' : ''}`}>
      <aside className="profile-sidebar">
      <div className="profile-context">
        <p>Mi perfil</p>
        <small>Tu cuenta y tus ajustes</small>
      </div>
      <div className="profile-nav" role="tablist" aria-orientation="vertical" aria-label="Secciones del perfil" onKeyDown={tablistKeys}>
        {TABS.map((entry) => <button
          key={entry.id}
          id={`profile-tab-${entry.id}`}
          type="button"
          role="tab"
          aria-selected={tab === entry.id}
          aria-controls="profile-panel"
          tabIndex={tabStop(tab === entry.id)}
          className={`profile-nav__item${tab === entry.id ? ' is-active' : ''}`}
          onClick={() => selectTab(entry.id)}
        >
          <Icon name={entry.icon} size={16} />
          <span><strong>{entry.label}</strong><small>{entry.id === 'access' ? `${modules.length} de ${NAV_ITEMS.length} módulos` : entry.hint}</small></span>
          <Icon name="chevron" size={16} className="profile-nav__chevron" />
        </button>)}
      </div>
      </aside>

      <div id="profile-panel" className="profile-content" role="tabpanel" aria-labelledby={`profile-tab-${tab}`}>
        <header className="profile-section-header">
          <button type="button" className="profile-back" onClick={() => {
            setMobileDetail(false)
            resetPasswordDraft()
            const nextParams = new URLSearchParams(searchParams)
            nextParams.delete('section')
            setSearchParams(nextParams, { replace: true })
          }}><Icon name="chevronLeft" size={15} />Mi perfil</button>
          <h1 ref={headingRef} tabIndex={-1} className="page-title">{activeSection.label}</h1>
          <p className="page-subtitle">{descriptions[tab]}</p>
        </header>
        {tab === 'support' ? <MyReports resource={reportsResource} /> : tab === 'preferences' ? (
          <ProfilePreferences />
        ) : tab === 'access' ? (
          <section className="workspace-panel profile-access" aria-label="Mapa de acceso">
            <header className="panel-header profile-access__header">
              <div><p>Mapa de acceso</p><small>Los módulos que abre tu rol, por área</small></div>
              <div className="profile-access__legend"><span><i className="is-allowed" />Con acceso</span><span><i />Sin acceso</span></div>
            </header>
            <div className="panel-body">
              <div className="profile-access__areas">
                {[{ id: 'operacion', label: 'Operación', items: TOP_LEVEL_ITEMS }, ...NAV_GROUPS].map((area) => (
                  <section className="profile-access__area" key={area.id} aria-label={area.label}>
                    <h2>{area.label}<small>{area.items.filter((item) => canAccessModule(session, item)).length} de {area.items.length}</small></h2>
                    <ul>
                      {area.items.map((item) => {
                        const allowed = canAccessModule(session, item)
                        const content = <><span className="profile-module-icon"><Icon name={allowed ? item.icon : 'access'} size={20} /></span><span><strong>{item.label}</strong><small>{allowed ? item.description : 'Sin acceso con tu rol'}</small></span>{allowed && <Icon className="profile-module-arrow" name="chevron" size={14} />}</>
                        return <li key={item.to} style={{ '--module-order': NAV_ITEMS.indexOf(item) } as CSSProperties}>{allowed
                          ? <Link className="profile-module" to={item.to}>{content}</Link>
                          : <div className="profile-module is-locked" aria-disabled="true">{content}</div>}</li>
                      })}
                    </ul>
                  </section>
                ))}
              </div>
              <p className="panel-note">¿Necesitas otro módulo? Pídelo a Administración: solo Gestión de accesos cambia los roles.</p>
            </div>
          </section>
        ) : tab === 'general' ? <div className="profile-account">
            <section className="profile-hero" aria-label="Identidad de la cuenta">
              <div className="profile-hero__identity">
                <span className={`profile-avatar${!profile.activo ? ' is-inactive' : ''}`} aria-hidden="true">
                  <svg className="profile-avatar__ring" viewBox="0 0 60 60"><circle cx="30" cy="30" r="28" /></svg>
                  <span className="profile-avatar__initials">{initialsOf(profile.nombre)}</span>
                </span>
                <div><h2>{profile.nombre}</h2><p>@{profile.username} · {primaryRole}</p></div>
              </div>
              <div className="profile-hero__actions">
                <button ref={editTrigger} type="button" className="button profile-plate-button" onClick={() => {
                  setNombre(profile.nombre)
                  setUsername(profile.username)
                  setProfileFeedback(null)
                  setEditing(true)
                }}><Icon name="edit" size={16} />Editar datos</button>
                <button type="button" className="button profile-plate-button" onClick={() => selectTab('security')}><Icon name="access" size={16} />Cambiar contraseña</button>
              </div>
            </section>
            <dl className="profile-stats">
              <div className="is-brand"><dt>Módulos</dt><dd>{modules.length}<small>de {NAV_ITEMS.length} que tiene la app</small></dd></div>
              <div><dt>Roles</dt><dd>{profile.roles.length}<small>{primaryRole}</small></dd></div>
              <div><dt>Reportes enviados</dt><dd>{reports ? reports.length : '—'}<small>{reports ? reports.length ? 'En Ayuda y reportes' : 'Aún ninguno' : reportsResource.error ? 'No se pudieron cargar' : 'Cargando reportes…'}</small></dd></div>
              <div className="is-success"><dt>Con respuesta</dt><dd>{responseCount ?? '—'}<small>{reports ? responseCount ? 'Respuestas recibidas' : 'Aún sin respuestas' : 'En Ayuda y reportes'}</small></dd></div>
            </dl>
            <section className="workspace-panel" aria-label="Roles y acceso">
              <header className="panel-header">
                <p>Roles</p>
                <small>Asignados por administración</small>
              </header>
              <div className="panel-body">
                <ul className="profile-roles">
                  {profile.roles.length === 0 && <li className="is-empty">Sin rol asignado</li>}
                  {profile.roles.map((role, index) => (
                    <li key={role}>
                      <span className="profile-role-icon"><Icon name="access" size={16} /></span>
                      <div>
                        <strong>{ROLE_LABELS[role] || role}</strong>
                        <small>{index === 0 ? 'Rol principal' : 'Rol adicional'}</small>
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="panel-note profile-roles-note">
                  Los roles definen los módulos y acciones disponibles. Solo Gestión de accesos puede modificarlos.
                </p>
                <p className="profile-account-state"><span className={`profile-state-dot ${profile.activo ? 'is-active' : 'is-inactive'}`} />{profile.activo ? 'Activo' : 'Inactivo'}<span>Cuenta #{profile.id}</span></p>
              </div>
            </section>

            </div>
          : <div>
            <section className="workspace-panel profile-security-panel" aria-label="Seguridad de la cuenta">
              <header className="panel-header profile-security-header">
                <div>
                  <p>Cambiar contraseña</p>
                  <small>Usa una que no uses en otro sitio</small>
                </div>
              </header>
              <form className="panel-body profile-form profile-security-form" onSubmit={handleChangePassword}>
                {passwordFeedback && (
                  <p className={`profile-feedback is-${passwordFeedback.tone}`} role="status">
                    {passwordFeedback.message}
                  </p>
                )}

                <div className="profile-security-grid">
                <div className="profile-security-fields">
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
                    {passwordsMatch ? 'Las contraseñas coinciden.' : 'Las contraseñas aún no coinciden.'}
                  </p>
                )}
                </div>

                <div className="profile-strength" data-tone={strengthTone} aria-live="polite">
                  <div className="profile-strength__label"><span>Seguridad</span><strong>{strengthLabel}</strong></div>
                  <div
                    className="profile-strength__track"
                    aria-hidden="true"
                    style={{ '--ratio': strengthRatio.toFixed(3) } as CSSProperties}
                  >
                    <span className="profile-strength__fill" />
                    <span className="profile-strength__needle" />
                  </div>
                  <ul className="profile-requirements" aria-label="Requisitos de contraseña">
                    {requirements.map((requirement) => (
                      <li className={isTypingNew && requirement.met ? 'is-met' : ''} key={requirement.label}>
                        <span className="profile-requirements__mark" aria-hidden="true">
                          <Icon name={isTypingNew && requirement.met ? 'check' : 'close'} size={13} />
                        </span>
                        {requirement.label}
                      </li>
                    ))}
                  </ul>
                </div>
                </div>

                <footer className="profile-security-footer">
                  <p>La contraseña protege todos tus módulos asignados.</p>
                  <button type="submit" className="button button--primary" disabled={!canSubmitPassword}>
                    {savingPassword ? 'Actualizando…' : 'Actualizar contraseña'}
                  </button>
                </footer>
              </form>
            </section>
            </div>}
      </div>
      </div>
      {editing && <Modal labelledBy="profile-edit-title" dialogClassName="profile-editor" onClose={closeEditor} busy={savingProfile} returnFocus={editTrigger.current}>
        <header className="workspace-modal__header">
          <h2 id="profile-edit-title">Editar datos</h2>
          <button type="button" className="icon-button" aria-label="Cerrar edición de datos" onClick={closeEditor} disabled={savingProfile}><Icon name="close" size={18} /></button>
        </header>
        <form className="workspace-modal__body profile-form" onSubmit={handleSaveProfile}>
          <div className="profile-editor__preview" aria-label="Vista previa">
            <div><strong>{nombre.trim() || profile.nombre}</strong><small>@{username.trim() || profile.username} · {primaryRole}</small></div>
            <span>Vista previa</span>
          </div>
          {profileFeedback && <p className={`profile-feedback is-${profileFeedback.tone}`} role="alert">{profileFeedback.message}</p>}
          <div className="profile-form-grid">
            <div className="field">
              <label htmlFor="profile-name">Nombre</label>
              <input id="profile-name" type="text" value={nombre} onChange={(event) => setNombre(event.target.value)} disabled={savingProfile} autoComplete="name" required aria-describedby="profile-name-hint" />
              <small id="profile-name-hint">Así aparece tu nombre en la app y en tus reportes.</small>
            </div>
            <div className="field">
              <label htmlFor="profile-username">Nombre de usuario</label>
              <input id="profile-username" type="text" value={username} onChange={(event) => setUsername(event.target.value)} disabled={savingProfile} autoComplete="username" required aria-describedby="profile-username-hint" />
              <small id="profile-username-hint">Con este usuario inicias sesión.</small>
            </div>
          </div>
          <footer className="profile-editor__footer">
            <span className={profileUnchanged ? '' : 'has-changes'}>{savingProfile ? 'Guardando…' : profileUnchanged ? 'Sin cambios' : 'Cambios sin guardar'}</span>
            <button type="button" className="button button--ghost" disabled={savingProfile} onClick={closeEditor}>Descartar</button>
            <button type="submit" className="button button--primary" disabled={savingProfile || profileUnchanged || !nombre.trim() || !username.trim()}>{savingProfile ? 'Guardando…' : 'Guardar cambios'}</button>
          </footer>
        </form>
      </Modal>}
    </div>
  )
}

function ProfilePreferences() {
  const preferences = usePreferences()
  return <section className="workspace-panel profile-preferences" aria-label="Apariencia">
    <header className="panel-header"><div><p>Apariencia</p><small>Tema y ubicación del menú</small></div></header>
    <div className="panel-body">
      <fieldset className="profile-preferences__field">
        <legend>Tema</legend>
        <div className="profile-preferences__row">
        <div className="profile-preferences__copy"><strong aria-hidden="true">Tema</strong><p>Claro para el día, oscuro para el turno noche.</p></div>
        <div className="profile-theme-options">
          {(['light', 'dark'] as const).map((theme) => <label key={theme}>
            <input type="radio" name="profile-theme" checked={preferences?.theme === theme} disabled={!preferences} onChange={() => preferences?.onTheme(theme)} />
            <span><Icon name={theme === 'light' ? 'themeLight' : 'themeDark'} size={18} />{theme === 'light' ? 'Claro' : 'Oscuro'}</span>
          </label>)}
        </div>
        </div>
      </fieldset>
      <fieldset className="profile-preferences__field">
        <legend>Menú de módulos</legend>
        <div className="profile-preferences__row">
        <div className="profile-preferences__copy"><strong aria-hidden="true">Menú de módulos</strong><p>En tablet y celular el menú sigue en ☰.</p></div>
        <div className="profile-layout-options">
          {(['top', 'rail'] as const).map((layout) => <label className="prefs-layout" key={layout}>
            <input type="radio" name="profile-nav-layout" checked={preferences?.navLayout === layout} disabled={!preferences} onChange={() => preferences?.onNavLayout(layout)} />
            <span className={`prefs-layout__art prefs-layout__art--${layout}`} aria-hidden="true"><i /><i /><i /></span>
            <span className="prefs-layout__text"><strong>{layout === 'top' ? 'Arriba' : 'Al costado'}</strong><small>{layout === 'top' ? 'La barra de siempre, con los módulos por nombre.' : 'Íconos a la izquierda.'}</small></span>
          </label>)}
        </div>
        </div>
      </fieldset>
      <p className="panel-note">Se guardan en este navegador.</p>
    </div>
  </section>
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
