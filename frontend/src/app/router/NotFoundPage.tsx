import { Link } from 'react-router-dom'
import { EmptyState } from '../../shared/ui/PageState'

export function NotFoundPage() {
  return <div className="surface"><EmptyState title="Página no encontrada" message="La ruta solicitada no forma parte del frontend migrado." /><div className="state-action"><Link className="button button--primary" to="/orders">Ver órdenes</Link></div></div>
}
