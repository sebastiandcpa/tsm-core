import type { ReactNode } from 'react'
import './moduleHeader.css'
import '../../styles/operations-redesign.css'

export function ModuleHeader({ title, description, id, actions, className = '' }: {
  title: string; description: string; id: string; actions?: ReactNode; className?: string
}) {
  return <header className={`page-header module-header ${className}`}>
    <div className="module-header__identity"><h1 className="page-title" id={id}>{title}</h1><p className="page-subtitle">{description}</p></div>
    {actions && <div className="module-header__actions">{actions}</div>}
  </header>
}
