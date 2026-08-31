import { NavLink } from 'react-router-dom'
import { legacyUrl } from '../../api/client'

export function ProductionSubnav({ canViewTracking }: { canViewTracking: boolean }) {
  return (
    <nav className="production-subnav" aria-label="Vistas de Producción">
      <NavLink to="/production">Ejecución</NavLink>
      {canViewTracking && <a href={legacyUrl('/produccion/seguimiento')}>Seguimiento <span>Actual</span></a>}
    </nav>
  )
}
