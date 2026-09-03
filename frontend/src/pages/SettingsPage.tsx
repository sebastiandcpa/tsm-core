import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ApiClientError } from '../shared/api/client'
import { createUser, getUsers, updateUser, type RoleOption, type SettingsStats, type UserData } from '../api/settings'
import { Icon } from '../shared/ui/Icon'
import { EmptyState, ErrorState, SkeletonTable } from '../shared/ui/PageState'
import { StatusBadge } from '../shared/ui/StatusBadge'
import '../styles/settings.css'

interface UserForm {
  nombre: string
  username: string
  password: string
  activo: boolean
  roles: string[]
}

const emptyForm: UserForm = { nombre: '', username: '', password: '', activo: true, roles: [] }

export function SettingsPage() {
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

  const filteredUsers = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase()
    if (!needle) return users
    return users.filter((user) => (
      user.nombre.toLowerCase().includes(needle) || user.username.toLowerCase().includes(needle)
    ))
  }, [users, searchTerm])

  return (
    <div className="page settings-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Gestión de accesos</h1>
          <p className="page-subtitle">Usuarios, roles y estado de acceso al sistema</p>
        </div>
        <div className="page-header__actions">
          <button type="button" className="button button--primary" onClick={() => handleOpenModal()}>
            <Icon name="people" /> Crear usuario
          </button>
        </div>
      </header>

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
                    <td className="is-center"><StatusBadge status={user.activo ? 'Activo' : 'Inactivo'} /></td>
                    <td className="is-center">
                      <button type="button" className="button button--secondary settings-edit" onClick={() => handleOpenModal(user)}>
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isModalOpen && (
        <div className="workspace-modal" role="dialog" aria-modal="true" aria-label={editingUser ? 'Editar usuario' : 'Crear usuario'}>
          <div className="workspace-modal__dialog">
            <header className="workspace-modal__header">
              <h2>{editingUser ? 'Editar usuario' : 'Crear usuario'}</h2>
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
          </div>
        </div>
      )}
    </div>
  )
}
