import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

interface SectionHeadingProps {
  /** El mismo ícono que la pestaña o el módulo al que pertenece la sección. */
  icon: IconName
  title: ReactNode
  /** Una línea que dice qué muestra la sección, en la voz del resto de la OT. */
  description?: ReactNode
  actions?: ReactNode
  /** Enlaza el `aria-labelledby` de la sección con su título. */
  id?: string
  level?: 2 | 3
  /**
   * `inset` agrega el relleno de una superficie que no lo tiene propio
   * (pestañas del detalle de OT); por defecto hereda el de la tarjeta.
   */
  variant?: 'card' | 'inset'
}

/**
 * Encabezado único de los submódulos de una OT —detalle y seguimiento—: ícono
 * del catálogo sobre el cuadro de acento suave, título de panel, descripción
 * debajo y acciones a la derecha. Una sola forma para que ningún bloque se
 * lea distinto a su vecino.
 */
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
