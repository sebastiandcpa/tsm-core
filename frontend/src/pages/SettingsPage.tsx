import React, { useState, useEffect } from 'react'
import { getUsers, createUser, updateUser, UserData, SettingsStats } from '../api/settings'
import { StatusBadge } from '../components/StatusBadge'
import '../styles/settings.css'

export function SettingsPage() {
  const [users, setUsers] = useState<UserData[]>([])
  const [roles, setRoles] = useState<string[]>([])
  const [stats, setStats] = useState<SettingsStats | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<UserData | null>(null)
  const [formData, setFormData] = useState({ nombre: '', username: '', password: '', activo: true, roles: [] as string[] })

  useEffect(() => {
    loadData()
  }, [])

  const loadData = () => {
    getUsers().then(res => {
      setUsers(res.data.users)
      setRoles(res.data.roles)
      setStats(res.data.stats)
    }).catch(console.error)
  }

  const handleOpenModal = (user?: UserData) => {
    if (user) {
      setEditingUser(user)
      setFormData({ nombre: user.nombre, username: user.username, password: '', activo: user.activo, roles: [...user.roles] })
    } else {
      setEditingUser(null)
      setFormData({ nombre: '', username: '', password: '', activo: true, roles: [] })
    }
    setIsModalOpen(true)
  }

  const handleCloseModal = () => {
    setIsModalOpen(false)
    setEditingUser(null)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (editingUser) {
      const payload: any = { nombre: formData.nombre, username: formData.username, activo: formData.activo, roles: formData.roles }
      if (formData.password) payload.password = formData.password
      
      updateUser(editingUser.id, payload).then(() => {
        loadData()
        handleCloseModal()
      }).catch(console.error)
    } else {
      createUser({ nombre: formData.nombre, username: formData.username, password: formData.password, roles: formData.roles }).then(() => {
        loadData()
        handleCloseModal()
      }).catch(console.error)
    }
  }

  const handleRoleToggle = (role: string) => {
    setFormData(prev => {
      const roles = prev.roles.includes(role) ? prev.roles.filter(r => r !== role) : [...prev.roles, role]
      return { ...prev, roles }
    })
  }

  const filteredUsers = users.filter(u => 
    u.nombre.toLowerCase().includes(searchTerm.toLowerCase()) || 
    u.username.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="settings-page">
      <div className="page-header">
        <h1 className="page-title">Gestión de Accesos</h1>
        <button className="btn-primary" onClick={() => handleOpenModal()}>+ Crear Usuario</button>
      </div>

      {stats && (
        <div className="stats-strip">
          <div className="stat-item">
            <span className="stat-label">Total</span>
            <span className="stat-value">{stats.total}</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">Activos</span>
            <span className="stat-value">{stats.activos}</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">Administradores</span>
            <span className="stat-value">{stats.administradores}</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">Oficina</span>
            <span className="stat-value">{stats.oficina}</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">Planta</span>
            <span className="stat-value">{stats.planta}</span>
          </div>
        </div>
      )}

      <div className="actions-row">
        <input 
          type="text" 
          className="search-input" 
          placeholder="Buscar por nombre o usuario..." 
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
        />
      </div>

      <div className="users-table-container">
        <table className="users-table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Usuario</th>
              <th>Roles</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.map(u => (
              <tr key={u.id}>
                <td style={{ fontWeight: 500 }}>{u.nombre}</td>
                <td>{u.username}</td>
                <td>
                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                    {u.roles.map(r => (
                      <span key={r} style={{ background: '#f1f5f9', padding: '2px 6px', borderRadius: '4px', fontSize: '12px' }}>{r}</span>
                    ))}
                  </div>
                </td>
                <td><StatusBadge status={u.activo ? 'Activo' : 'Inactivo'} /></td>
                <td>
                  <button className="btn-action" onClick={() => handleOpenModal(u)}>Editar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h3>{editingUser ? 'Editar Usuario' : 'Crear Usuario'}</h3>
              <button className="btn-close" onClick={handleCloseModal}>&times;</button>
            </div>
            <form onSubmit={handleSubmit} className="modal-body">
              <div className="form-group">
                <label>Nombre</label>
                <input type="text" required value={formData.nombre} onChange={e => setFormData({...formData, nombre: e.target.value})} />
              </div>
              <div className="form-group">
                <label>Usuario</label>
                <input type="text" required value={formData.username} onChange={e => setFormData({...formData, username: e.target.value})} />
              </div>
              <div className="form-group">
                <label>{editingUser ? 'Nueva Contraseña (Opcional)' : 'Contraseña'}</label>
                <input type="password" required={!editingUser} value={formData.password} onChange={e => setFormData({...formData, password: e.target.value})} />
              </div>
              {editingUser && (
                <div className="form-group">
                  <label className="checkbox-label">
                    <input type="checkbox" checked={formData.activo} onChange={e => setFormData({...formData, activo: e.target.checked})} />
                    Usuario Activo
                  </label>
                </div>
              )}
              <div className="form-group">
                <label>Roles</label>
                <div className="checkbox-group">
                  {roles.map(r => (
                    <label key={r} className="checkbox-label">
                      <input type="checkbox" checked={formData.roles.includes(r)} onChange={() => handleRoleToggle(r)} />
                      {r}
                    </label>
                  ))}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={handleCloseModal}>Cancelar</button>
                <button type="submit" className="btn-primary">Guardar</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
