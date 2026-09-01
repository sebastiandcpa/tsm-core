import { legacyUrl } from '../api/client'
import { Icon } from '../components/Icon'

type IconName = Parameters<typeof Icon>[0]['name']

interface PlaceholderModulePageProps {
  title: string
  description: string
  icon: IconName
  legacyPath?: string
  legacyLabel?: string
}

export function PlaceholderModulePage({
  title, description, icon, legacyPath, legacyLabel,
}: PlaceholderModulePageProps) {
  return (
    <section className="placeholder-page" aria-labelledby="placeholder-title">
      <div className="placeholder-panel surface">
        <span className="placeholder-panel__icon"><Icon name={icon} /></span>
        <p className="module-state">Módulo preparado</p>
        <h1 id="placeholder-title">{title}</h1>
        <p>{description}</p>
        <span className="status-badge status-badge--neutral">Funcionalidad pendiente</span>
        {legacyPath && <a className="button button--secondary" href={legacyUrl(legacyPath)}>{legacyLabel || 'Abrir módulo actual'}<Icon name="external" /></a>}
      </div>
    </section>
  )
}
