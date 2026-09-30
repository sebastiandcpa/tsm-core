import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { useSearchParams } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import {
  completePasswordReset,
  createUser,
  deleteUser,
  getPasswordResetRequests,
  getUserDeletionPreview,
  getUsers,
  updateUser,
  type PasswordResetRequest,
  type UserDeletionPreview,
  type RoleOption,
  type SettingsStats,
  type UserData,
} from './api'
import { Icon } from '../../shared/ui/Icon'
import { RowActionMenu } from '../../shared/ui/RowActionMenu'
import { EmptyState, ErrorState, SkeletonTable } from '../../shared/ui/PageState'
import { Modal } from '../../shared/ui/Modal'
import { useTablistKeys, tabStop } from '../../shared/ui/useTablistKeys'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { formatBusinessDateTime } from '../../shared/businessTime'
import { UserPresenceCell, presenceCounts } from './UserPresenceCell'
import { useCan } from '../../shared/session'
import { SupportInbox } from '../support/SupportInbox'
import './settings.css'

interface UserForm {
  nombre: string
  username: string
  password: string
  activo: boolean
  roles: string[]
}

const emptyForm: UserForm = { nombre: '', username: '', password: '', activo: true, roles: [] }

const INSTALLATION_MODULES = [
  ['Órdenes de trabajo', 'Registro y seguimiento de OT', 'ACTIVO', true],
  ['Producción y progreso', 'Avance por proceso y personal', 'ACTIVO', true],
  ['Almacén', 'Requerimientos y entregas internas', 'ACTIVO', true],
  ['Reportes y exportación', 'Reportes fotográficos y exportaciones', 'ACTIVO', true],
  ['Documentos y fotografías', 'Planos, documentos y fotos por OT', 'ACTIVO', true],
  ['Planeamiento', 'Priorización y programación', 'ACTIVO', true],
  ['Calidad', 'Inspección y liberación', 'PRÓXIMO', false],
  ['Logística', 'Despacho externo', 'PRÓXIMO', false],
  ['Inventario / Kardex', 'Control de existencias', 'PRÓXIMO', false],
] as const

type SettingsView = 'users' | 'resets' | 'modules' | 'support'

export function SettingsPage() {
  const tablistKeys = useTablistKeys()
  const canSupport = useCan('support.manage')
  const [searchParams] = useSearchParams()
  // `?section=support` lo usan la campana y el menú Ayuda para abrir la bandeja.
  const sectionView: SettingsView | null = searchParams.get('section') === 'support' && canSupport ? 'support' : null
  const [view, setView] = useState<SettingsView>(sectionView ?? 'users')
  useEffect(() => {
    if (sectionView) setView(sectionView)
  }, [sectionView])
  const [users, setUsers] = useState<UserData[]>([])
  const [roles, setRoles] = useState<RoleOption[]>([])
  const [stats, setStats] = useState<SettingsStats | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<UserData | null>(null)
  const [formData, setFormData] = useState<UserForm>(emptyForm)
  const [resetRequests, setResetRequests] = useState<PasswordResetRequest[]>([])
  const [resetsLoading, setResetsLoading] = useState(true)
  const [resetsError, setResetsError] = useState<string | null>(null)
  const [selectedReset, setSelectedReset] = useState<PasswordResetRequest | null>(null)
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [temporaryPasswordConfirmation, setTemporaryPasswordConfirmation] = useState('')
  const [resetFormError, setResetFormError] = useState<string | null>(null)
  const [resetSubmitting, setResetSubmitting] = useState(false)
  const [deletionTarget, setDeletionTarget] = useState<UserData | null>(null)
  const [deletionPreview, setDeletionPreview] = useState<UserDeletionPreview | null>(null)
  const [deletionError, setDeletionError] = useState<string | null>(null)
  const [deletionBusy, setDeletionBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getUsers(controller.signal)
      .then((response) => {
        setUsers(response.data.users)
        setRoles(response.data.roles)
        setStats(response.data.stats)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof ApiClientError ? reason.message : 'No se pudieron cargar los usuarios.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reloadKey])

  // Refresco silencioso de la conexión: cada 2 min, sólo con la lista a la
  // vista y la pestaña visible. Sin esqueleto ni parpadeo; si falla, se
  // conserva lo que ya se ve.
  useEffect(() => {
    if (view !== 'users') return
    let controller: AbortController | null = null
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      controller?.abort()
      controller = new AbortController()
      getUsers(controller.signal)
        .then((response) => setUsers(response.data.users))
        .catch(() => { /* se reintenta en el próximo ciclo */ })
    }, 2 * 60 * 1000)
    return () => {
      window.clearInterval(timer)
      controller?.abort()
    }
  }, [view])

  useEffect(() => {
    const controller = new AbortController()
    setResetsLoading(true)
    setResetsError(null)
    getPasswordResetRequests(controller.signal)
      .then((response) => setResetRequests(response.data.requests))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setResetsError(reason instanceof ApiClientError ? reason.message : 'No se pudieron cargar las solicitudes.')
      })
      .finally(() => { if (!controller.signal.aborted) setResetsLoading(false) })
    return () => controller.abort()
  }, [reloadKey])

  function handleOpenModal(user?: UserData) {
    setFormError(null)
    if (user) {
      setEditingUser(user)
      setFormData({ nombre: user.nombre, username: user.username, password: '', activo: user.activo, roles: [...user.roles] })
    } else {
      setEditingUser(null)
      setFormData(emptyForm)
    }
    setIsModalOpen(true)
  }

  function handleCloseModal() {
    setIsModalOpen(false)
    setEditingUser(null)
    setFormError(null)
  }

  async function handleOpenDeletion(user: UserData) {
    setDeletionTarget(user)
    setDeletionPreview(null)
    setDeletionError(null)
    setDeletionBusy(true)
    try {
      const response = await getUserDeletionPreview(user.id)
      setDeletionPreview(response.data)
    } catch (reason: unknown) {
      setDeletionError(reason instanceof ApiClientError ? reason.message : 'No se pudo verificar el usuario.')
    } finally {
      setDeletionBusy(false)
    }
  }

  function handleCloseDeletion() {
    setDeletionTarget(null)
    setDeletionPreview(null)
    setDeletionError(null)
    setDeletionBusy(false)
  }

  async function handleConfirmDeletion() {
    if (!deletionTarget) return
    setDeletionBusy(true)
    setDeletionError(null)
    try {
      await deleteUser(deletionTarget.id)
      setReloadKey((key) => key + 1)
      handleCloseDeletion()
    } catch (reason: unknown) {
      setDeletionError(reason instanceof ApiClientError ? reason.message : 'No se pudo eliminar el usuario.')
      setDeletionBusy(false)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    const onDone = () => {
      setReloadKey((key) => key + 1)
      handleCloseModal()
    }
    const onFail = (reason: unknown) => {
      setFormError(reason instanceof ApiClientError ? reason.message : 'No se pudo guardar el usuario.')
    }

    if (editingUser) {
      const payload: Parameters<typeof updateUser>[1] = {
        nombre: formData.nombre,
        username: formData.username,
        activo: formData.activo,
        roles: formData.roles,
      }
      if (formData.password) payload.password = formData.password
      updateUser(editingUser.id, payload).then(onDone).catch(onFail)
    } else {
      createUser({
        nombre: formData.nombre,
        username: formData.username,
        password: formData.password,
        roles: formData.roles,
      }).then(onDone).catch(onFail)
    }
  }

  function handleRoleToggle(role: string) {
    setFormData((prev) => ({
      ...prev,
      roles: prev.roles.includes(role) ? prev.roles.filter((item) => item !== role) : [...prev.roles, role],
    }))
  }

  function openReset(request: PasswordResetRequest) {
    setSelectedReset(request)
    setTemporaryPassword('')
    setTemporaryPasswordConfirmation('')
    setResetFormError(null)
  }

  function closeReset() {
    if (resetSubmitting) return
    setSelectedReset(null)
    setResetFormError(null)
  }

  async function handleResetSubmit(event: FormEvent) {
    event.preventDefault()
    if (!selectedReset) return
    setResetSubmitting(true)
    setResetFormError(null)
    try {
      await completePasswordReset(selectedReset.id, temporaryPassword, temporaryPasswordConfirmation)
      setSelectedReset(null)
      setReloadKey((key) => key + 1)
    } catch (reason) {
      setResetFormError(reason instanceof ApiClientError ? reason.message : 'No se pudo completar el restablecimiento.')
    } finally {
      setResetSubmitting(false)
    }
  }

  const filteredUsers = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase()
    if (!needle) return users
    return users.filter((user) => (
      user.nombre.toLowerCase().includes(needle) || user.username.toLowerCase().includes(needle)
    ))
  }, [users, searchTerm])

  const online = useMemo(() => presenceCounts(users), [users])

  // Derived, not fabricated: both read the same users[]/roles[] the page already fetched.
  const multiRoleUsers = useMemo(() => users.filter((user) => user.roles.length > 1).length, [users])

  return (
    <div className="page settings-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Administración</h1>
          <p className="page-subtitle">{moduleDescription('/settings')}</p>
        </div>
        <div className="page-header__actions">
          {view === 'users' && <button type="button" className="button button--primary" onClick={() => handleOpenModal()}>
            <Icon name="people" /> Crear usuario
          </button>}
        </div>
      </header>

      <div className="settings-views" role="tablist" aria-label="Secciones de administración" onKeyDown={tablistKeys}>
        <button type="button" role="tab" tabIndex={tabStop(view === 'users')} aria-selected={view === 'users'} className={view === 'users' ? 'is-active' : ''} onClick={() => setView('users')}>Usuarios</button>
        <button type="button" role="tab" tabIndex={tabStop(view === 'resets')} aria-selected={view === 'resets'} className={view === 'resets' ? 'is-active' : ''} onClick={() => setView('resets')}>Restablecimientos{resetRequests.length > 0 ? ` (${resetRequests.length})` : ''}</button>
        <button type="button" role="tab" tabIndex={tabStop(view === 'modules')} aria-selected={view === 'modules'} className={view === 'modules' ? 'is-active' : ''} onClick={() => setView('modules')}>Módulos</button>
        {canSupport && <button type="button" role="tab" tabIndex={tabStop(view === 'support')} aria-selected={view === 'support'} className={view === 'support' ? 'is-active' : ''} onClick={() => setView('support')}>Soporte</button>}
      </div>

      {view === 'support' && canSupport && <SupportInbox />}

      {view === 'users' && <>
      {stats && (
        <section className="summary-strip" aria-label="Resumen de accesos">
          <div className="summary-cell summary-cell--dark">
            <span>Total usuarios</span>
            <strong>{stats.total}</strong>
            <small>Registrados</small>
          </div>
          <div className="summary-cell is-positive">
            <span><i aria-hidden="true" />Activos</span>
            <strong>{stats.active}</strong>
            <small>Con acceso habilitado</small>
          </div>
          <div className="summary-cell is-active">
            <span><i aria-hidden="true" />Administradores</span>
            <strong>{stats.admins}</strong>
            <small>Rol de sistema</small>
          </div>
          <div className="summary-cell">
            <span>Oficina</span>
            <strong>{stats.office}</strong>
            <small>Producción oficina</small>
          </div>
          <div className="summary-cell">
            <span>Planta</span>
            <strong>{stats.plant}</strong>
            <small>Producción planta</small>
          </div>
          <div className="summary-cell">
            <span>Roles configurados</span>
            <strong>{roles.length}</strong>
            <small>Disponibles para asignar</small>
          </div>
          <div className="summary-cell">
            <span>Multirol</span>
            <strong>{multiRoleUsers}</strong>
            <small>Con más de un rol</small>
          </div>
        </section>
      )}

      <section className="workspace-panel" aria-label="Usuarios del sistema">
        <div className="workspace-toolbar">
          <div className="toolbar-group">
            <label className="toolbar-search">
              <Icon name="search" />
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Buscar por nombre o usuario"
                aria-label="Buscar usuarios"
              />
            </label>
            <span className="toolbar-chip">
              {searchTerm.trim() ? `${filteredUsers.length} de ${users.length} usuarios` : `${users.length} usuarios`}
            </span>
            {online.total > 0 && (
              <span className="toolbar-chip settings-online" title="Activo ahora: usó el sistema en los últimos 5 minutos. Ausente: tiene la página abierta pero no la está usando.">
                {online.activo > 0 && <span><i className="presence-dot is-activo" aria-hidden="true" />{online.activo} {online.activo === 1 ? 'activo ahora' : 'activos ahora'}</span>}
                {online.inactivo > 0 && <span><i className="presence-dot is-inactivo" aria-hidden="true" />{online.inactivo} {online.inactivo === 1 ? 'ausente' : 'ausentes'}</span>}
              </span>
            )}
          </div>
        </div>

        {loading && <SkeletonTable rows={6} />}

        {!loading && error && <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />}

        {!loading && !error && filteredUsers.length === 0 && (
          <EmptyState
            title="Sin usuarios para mostrar"
            message={searchTerm.trim() ? 'Ningún usuario coincide con la búsqueda.' : 'No hay usuarios registrados.'}
          />
        )}

        {!loading && !error && filteredUsers.length > 0 && (
          <div className="data-table-scroll">
            <table className="data-table settings-table">
              <thead>
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col">Usuario</th>
                  <th scope="col">Roles</th>
                  <th scope="col">Conexión</th>
                  <th scope="col">Último ingreso</th>
                  <th className="is-center" scope="col">Estado</th>
                  <th className="is-center" scope="col">Acción</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user) => (
                  <tr key={user.id}>
                    <th scope="row" className="settings-name">{user.nombre}</th>
                    <td className="is-muted">{user.username}</td>
                    <td>
                      <div className="settings-roles">
                        {user.roles.length === 0 && <span className="chip">Sin rol asignado</span>}
                        {user.roles.map((role) => <span className="chip" key={role}>{role}</span>)}
                      </div>
                    </td>
                    {/* Conexión: activo ahora, página abierta sin uso o
                        desconectado con su última señal. «Nunca» cuando la
                        cuenta todavía no ha iniciado sesión. */}
                    <td><UserPresenceCell user={user} /></td>
                    {/* Fecha exacta del último inicio de sesión; «—» si nunca entró. */}
                    <td className="settings-last-login">{formatBusinessDateTime(user.ultimo_acceso) || '—'}</td>
                    <td className="is-center"><StatusBadge status={user.activo ? 'Activo' : 'Inactivo'} /></td>
                    <td className="is-center">
                      <div className="row-actions settings-actions">
                        <RowActionMenu label={user.username}>
                        <button type="button" className="button button--secondary" onClick={() => handleOpenModal(user)}>
                          <Icon name="edit" /> Editar
                        </button>
                        <button
                          type="button"
                          className="button button--secondary settings-delete"
                          onClick={() => void handleOpenDeletion(user)}
                        >
                          <Icon name="close" /> Eliminar
                        </button>
                        </RowActionMenu>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </>}

      {view === 'resets' && (
        <section className="workspace-panel" aria-label="Solicitudes de restablecimiento">
          <header className="panel-header">
            <p>Restablecimientos pendientes</p>
            <small>Las contraseñas existentes nunca se muestran</small>
          </header>
          {resetsLoading && <SkeletonTable rows={4} />}
          {!resetsLoading && resetsError && <ErrorState message={resetsError} retry={() => setReloadKey((key) => key + 1)} />}
          {!resetsLoading && !resetsError && resetRequests.length === 0 && (
            <EmptyState title="Sin solicitudes pendientes" message="Las solicitudes internas aparecerán aquí para que un administrador las procese." />
          )}
          {!resetsLoading && !resetsError && resetRequests.length > 0 && (
            <div className="data-table-scroll">
              <table className="data-table settings-reset-table">
                <thead><tr><th scope="col">Usuario</th><th scope="col">Solicitada</th><th className="is-center" scope="col">Acción</th></tr></thead>
                <tbody>{resetRequests.map((request) => (
                  <tr key={request.id}>
                    <th scope="row">{request.username}</th>
                    <td>{new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(request.requested_at))}</td>
                    <td className="is-center"><button type="button" className="button button--primary" onClick={() => openReset(request)}>Procesar</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {view === 'modules' && (
        <section className="workspace-panel" aria-label="Módulos de la instalación">
          <header className="panel-header">
            <p>Módulos de la instalación</p>
            <small>Módulos habilitados en esta instalación</small>
          </header>
          <div className="settings-modules">
            {INSTALLATION_MODULES.map(([name, description, status, enabled]) => (
              <article className="settings-module" key={name}>
                <span><strong>{name}</strong><small>{description}</small></span>
                <em className={`chip ${status === 'PRÓXIMO' ? 'chip--warning' : ''}`}>{status}</em>
                <span className={`settings-module__state ${enabled ? 'is-on' : ''}`} aria-label={enabled ? 'Disponible' : 'No disponible'} aria-hidden="true" />
              </article>
            ))}
          </div>
          <p className="panel-note settings-modules__note">Los módulos marcados como próximos aún no están disponibles.</p>
        </section>
      )}

      {isModalOpen && (
        <Modal onClose={handleCloseModal} label={editingUser ? 'Editar usuario' : 'Crear usuario'}>
            <header className="workspace-modal__header">
              <div>
                <h2>{editingUser ? 'Editar usuario' : 'Crear usuario'}</h2>
                {/* Dato de consulta sobre la cuenta que se está editando, no un
                    campo del formulario: el último acceso no se escribe a mano. */}
                {editingUser && <p className="panel-note settings-last-access">
                  Último inicio de sesión:{' '}
                  <strong title={formatBusinessDateTime(editingUser.ultimo_acceso) || undefined}>
                    {formatBusinessDateTime(editingUser.ultimo_acceso) || 'Nunca'}
                  </strong>
                </p>}
              </div>
              <button type="button" className="icon-button" onClick={handleCloseModal} aria-label="Cerrar">
                <Icon name="close" />
              </button>
            </header>
            <form onSubmit={handleSubmit}>
              <div className="workspace-modal__body">
                {formError && <p className="settings-form-error" role="alert">{formError}</p>}
                <div className="field">
                  <label htmlFor="user-name">Nombre</label>
                  <input
                    id="user-name"
                    type="text"
                    required
                    value={formData.nombre}
                    onChange={(event) => setFormData({ ...formData, nombre: event.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="user-username">Usuario</label>
                  <input
                    id="user-username"
                    type="text"
                    required
                    value={formData.username}
                    onChange={(event) => setFormData({ ...formData, username: event.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="user-password">{editingUser ? 'Nueva contraseña (opcional)' : 'Contraseña'}</label>
                  <input
                    id="user-password"
                    type="password"
                    required={!editingUser}
                    value={formData.password}
                    onChange={(event) => setFormData({ ...formData, password: event.target.value })}
                  />
                </div>
                {editingUser && (
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={formData.activo}
                      onChange={(event) => setFormData({ ...formData, activo: event.target.checked })}
                    />
                    Usuario activo
                  </label>
                )}
                <div className="field">
                  <span className="field-label">Roles</span>
                  <div className="settings-role-grid">
                    {roles.length === 0 && <span className="panel-note">Sin roles disponibles</span>}
                    {roles.map((role) => (
                      <label className="check-label" key={role.clave}>
                        <input
                          type="checkbox"
                          checked={formData.roles.includes(role.clave)}
                          onChange={() => handleRoleToggle(role.clave)}
                        />
                        {role.nombre}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              <footer className="workspace-modal__footer">
                <button type="button" className="button button--secondary" onClick={handleCloseModal}>Cancelar</button>
                <button type="submit" className="button button--primary">Guardar</button>
              </footer>
            </form>
        </Modal>
      )}

      {deletionTarget && (
        <Modal onClose={handleCloseDeletion} busy={deletionBusy} labelledBy="delete-user-title">
            <header className="workspace-modal__header">
              <div>
                <h2 id="delete-user-title">Eliminar usuario</h2>
                <p className="panel-note">{deletionTarget.nombre} · {deletionTarget.username}</p>
              </div>
              <button type="button" className="icon-button" onClick={handleCloseDeletion} disabled={deletionBusy} aria-label="Cerrar">
                <Icon name="close" />
              </button>
            </header>
            <div className="workspace-modal__body">
              {deletionError && <p className="settings-form-error" role="alert">{deletionError}</p>}
              {!deletionPreview && !deletionError && <p className="panel-note">Verificando el historial del usuario…</p>}
              {deletionPreview?.deletable && (
                <>
                  <p className="panel-note">
                    Esta cuenta no tiene registros operativos asociados. Se eliminará
                    de forma permanente junto con sus roles y no podrá recuperarse.
                  </p>
                  <p className="panel-note">
                    Si solo quieres retirarle el acceso conservando su historial,
                    cierra esta ventana y desactívalo desde <strong>Editar</strong>.
                  </p>
                </>
              )}
              {deletionPreview && !deletionPreview.deletable && !deletionPreview.is_self && (
                <>
                  <p className="settings-form-error" role="alert">
                    No se puede eliminar: esta cuenta tiene {deletionPreview.reference_count} referencia(s)
                    en la operación. Borrarla eliminaría la autoría de ese trabajo.
                  </p>
                  <p className="panel-note">Desactívalo desde <strong>Editar</strong> para retirarle el acceso conservando su historial.</p>
                  <ul className="settings-reference-list">
                    {Object.entries(deletionPreview.references).map(([source, total]) => (
                      <li key={source}><span>{source}</span><b>{total}</b></li>
                    ))}
                  </ul>
                </>
              )}
              {deletionPreview?.is_self && (
                <p className="settings-form-error" role="alert">No puedes eliminar tu propia cuenta.</p>
              )}
            </div>
            <footer className="workspace-modal__footer">
              <button type="button" className="button button--secondary" onClick={handleCloseDeletion} disabled={deletionBusy}>Cancelar</button>
              <button
                type="button"
                className="button button--danger"
                disabled={deletionBusy || !deletionPreview?.deletable}
                onClick={() => void handleConfirmDeletion()}
              >{deletionBusy ? 'Eliminando…' : 'Eliminar definitivamente'}</button>
            </footer>
        </Modal>
      )}

      {selectedReset && (
        <Modal onClose={closeReset} busy={resetSubmitting} labelledBy="reset-admin-title">
            <header className="workspace-modal__header">
              <div><h2 id="reset-admin-title">Restablecer contraseña</h2><p className="panel-note">Usuario: {selectedReset.username}</p></div>
              <button type="button" className="icon-button" onClick={closeReset} disabled={resetSubmitting} aria-label="Cerrar">
                <Icon name="close" />
              </button>
            </header>
            <form onSubmit={handleResetSubmit}>
              <div className="workspace-modal__body">
                <p className="panel-note">Define una contraseña temporal. La persona deberá reemplazarla al iniciar sesión.</p>
                {resetFormError && <p className="settings-form-error" role="alert">{resetFormError}</p>}
                <div className="field">
                  <label htmlFor="reset-temporary-password">Contraseña temporal</label>
                  <input id="reset-temporary-password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required disabled={resetSubmitting} value={temporaryPassword} onChange={(event) => setTemporaryPassword(event.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="reset-temporary-password-confirmation">Confirmar contraseña</label>
                  <input id="reset-temporary-password-confirmation" type="password" minLength={8} maxLength={128} autoComplete="new-password" required disabled={resetSubmitting} value={temporaryPasswordConfirmation} onChange={(event) => setTemporaryPasswordConfirmation(event.target.value)} />
                </div>
              </div>
              <footer className="workspace-modal__footer">
                <button type="button" className="button button--secondary" onClick={closeReset} disabled={resetSubmitting}>Cancelar</button>
                <button type="submit" className="button button--primary" disabled={resetSubmitting}>{resetSubmitting ? 'Guardando…' : 'Guardar contraseña temporal'}</button>
              </footer>
            </form>
        </Modal>
      )}
    </div>
  )
}
