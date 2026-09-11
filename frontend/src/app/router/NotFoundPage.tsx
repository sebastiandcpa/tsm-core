import { Link } from 'react-router-dom'
import { EmptyState } from '../../shared/ui/PageState'
import { NAV_ITEMS } from '../layouts/AppSidebar'
import { useSession } from '../../shared/session'
import { hasCapability } from '../../shared/session/policy'

/**
 * El destino de vuelta no puede ser fijo: enviaba siempre a /orders, que un
 * usuario de Almacén o de Reportes no puede abrir, así que la única salida de
 * la página rebotaba a /profile. Se ofrece el primer módulo que la persona sí
 * tiene, calculado con la misma lista que dibuja la navegación.
 */
export function NotFoundPage() {
  const user = useSession()
  const fallback = NAV_ITEMS.find((item) => hasCapability(user, item.permission))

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
