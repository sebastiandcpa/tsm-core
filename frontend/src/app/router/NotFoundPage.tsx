import { Link } from 'react-router-dom'
import { EmptyState } from '../../shared/ui/PageState'
import { ALL_MODULES, canAccessModule } from '../layouts/AppSidebar'
import { useSession } from '../../shared/session'

export function NotFoundPage() {
  const user = useSession()
  const fallback = ALL_MODULES.find((item) => canAccessModule(user, item))

  return (
    <div className="surface">
      <EmptyState
        icon="search"
        title="Página no encontrada"
        message="Esta dirección no existe o el elemento fue movido. Revisa el enlace o vuelve a un módulo."
        action={fallback
          ? <Link className="button button--primary" to={fallback.to}>Ir a {fallback.label}</Link>
          : <Link className="button button--primary" to="/profile">Ir a mi perfil</Link>}
      />
    </div>
  )
}
