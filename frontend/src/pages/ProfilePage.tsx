import React, { useState, useEffect } from 'react'
import { getProfile, updateProfile, updatePassword, ProfileData } from '../api/profile'
import { StatusBadge } from '../components/StatusBadge'
import '../styles/profile.css'

export function ProfilePage() {
  const [profile, setProfile] = useState<ProfileData | null>(null)
  const [nombre, setNombre] = useState('')
  const [username, setUsername] = useState('')

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordMessage, setPasswordMessage] = useState('')

  useEffect(() => {
    getProfile().then(res => {
      setProfile(res.data)
      setNombre(res.data.nombre)
      setUsername(res.data.username)
    }).catch(console.error)
  }, [])

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault()
    updateProfile({ nombre, username }).then(res => {
      setProfile(res.data)
      alert('Perfil actualizado correctamente')
    }).catch(err => {
      console.error(err)
      alert('Error al actualizar el perfil')
    })
  }

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault()
    if (newPassword !== confirmPassword) {
      setPasswordMessage('Las contraseñas no coinciden')
      return
    }
    updatePassword({ current_password: currentPassword, new_password: newPassword, confirmation: confirmPassword })
      .then(() => {
        setPasswordMessage('Contraseña cambiada exitosamente')
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
      })
      .catch(err => {
        console.error(err)
        setPasswordMessage('Error al cambiar la contraseña')
      })
  }

  const getPasswordStrength = () => {
    if (!newPassword) return ''
    if (newPassword.length < 6) return 'Débil'
    if (newPassword.length < 10) return 'Media'
    return 'Fuerte'
  }

  if (!profile) return <div>Cargando...</div>

  return (
    <div className="profile-page">
      <div className="page-header">
        <h1 className="page-title">Mi Perfil</h1>
      </div>

      <div className="profile-card">
        <h3>Información del Usuario</h3>
        
        <div className="status-badge-inline">
          <StatusBadge status={profile.activo ? 'Activo' : 'Inactivo'} />
        </div>
        
        <div className="roles-tags">
          {profile.roles.map(r => (
            <span key={r} className="role-tag">{r}</span>
          ))}
        </div>

        <form onSubmit={handleSaveProfile}>
          <div className="form-group">
            <label>Nombre</label>
            <input 
              type="text" 
              value={nombre} 
              onChange={e => setNombre(e.target.value)} 
              required
            />
          </div>
          <div className="form-group">
            <label>Nombre de Usuario</label>
            <input 
              type="text" 
              value={username} 
              onChange={e => setUsername(e.target.value)} 
              required
            />
          </div>
          <button type="submit" className="btn-primary">Guardar</button>
        </form>
      </div>

      <div className="profile-card">
        <h3>Cambiar Contraseña</h3>
        <form onSubmit={handleChangePassword}>
          <div className="form-group">
            <label>Contraseña Actual</label>
            <input 
              type="password" 
              value={currentPassword} 
              onChange={e => setCurrentPassword(e.target.value)} 
              required
            />
          </div>
          <div className="form-group">
            <label>Nueva Contraseña {newPassword && `(${getPasswordStrength()})`}</label>
            <input 
              type="password" 
              value={newPassword} 
              onChange={e => setNewPassword(e.target.value)} 
              required
            />
          </div>
          <div className="form-group">
            <label>Confirmar Contraseña</label>
            <input 
              type="password" 
              value={confirmPassword} 
              onChange={e => setConfirmPassword(e.target.value)} 
              required
            />
          </div>
          {passwordMessage && <p style={{ color: passwordMessage.includes('Error') || passwordMessage.includes('coinciden') ? 'var(--color-danger)' : 'var(--color-positive)', fontSize: '14px', marginBottom: '16px' }}>{passwordMessage}</p>}
          <button type="submit" className="btn-primary" disabled={!currentPassword || !newPassword || !confirmPassword}>Cambiar contraseña</button>
        </form>
      </div>
    </div>
  )
}
