import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

interface SectionHeadingProps {
  icon: IconName
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  id?: string
  level?: 2 | 3
  variant?: 'card' | 'inset'
}

export function SectionHeading({
  icon, title, description, actions, id, level = 2, variant = 'card',
}: SectionHeadingProps) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <header className={`section-title${variant === 'inset' ? ' section-title--inset' : ''}`}>
      <span className="section-title__icon" aria-hidden="true"><Icon name={icon} /></span>
      <div className="section-title__text">
        <Heading id={id}>{title}</Heading>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="section-title__actions">{actions}</div>}
    </header>
  )
}
