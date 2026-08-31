import { Icon } from './Icon'

export function LoadingState({ label = 'Cargando información' }: { label?: string }) {
  return (
    <div className="page-state" role="status">
      <span className="loading-dots" aria-hidden="true"><i/><i/><i/></span>
      <p>{label}</p>
    </div>
  )
}

export function EmptyState({ title, message }: { title: string; message: string }) {
  return (
    <div className="page-state">
      <span className="page-state__icon"><Icon name="orders" /></span>
      <h2>{title}</h2><p>{message}</p>
    </div>
  )
}

export function ErrorState({ title = 'No pudimos cargar esta vista', message, retry }:
  { title?: string; message: string; retry?: () => void }) {
  return (
    <div className="page-state page-state--error" role="alert">
      <span className="page-state__icon"><Icon name="activity" /></span>
      <h2>{title}</h2><p>{message}</p>
      {retry && <button className="button button--secondary" onClick={retry}>Reintentar</button>}
    </div>
  )
}
