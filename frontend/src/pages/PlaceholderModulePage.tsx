import { Icon } from '../components/Icon'

interface PlaceholderModulePageProps {
  title: string
  description: string
  icon: Parameters<typeof Icon>[0]['name']
  capabilities?: string[]
}

export function PlaceholderModulePage({ title, description, icon, capabilities }: PlaceholderModulePageProps) {
  return (
    <section className="page-stack placeholder-workspace" aria-labelledby="placeholder-title">
      <div className="placeholder-workspace__content surface">
        <div className="placeholder-workspace__hero">
          <div className="placeholder-workspace__icon-wrap">
            <Icon name={icon} />
          </div>
          <div>
            <h1 id="placeholder-title">{title}</h1>
            <p>{description}</p>
          </div>
        </div>
        {capabilities && capabilities.length > 0 && (
          <div className="placeholder-workspace__capabilities">
            <p className="eyebrow">Capacidades planificadas</p>
            <ul>
              {capabilities.map((cap) => <li key={cap}>{cap}</li>)}
            </ul>
          </div>
        )}
        <div className="placeholder-workspace__status">
          <span className="placeholder-status-badge">Módulo en preparación</span>
          <p>Este módulo forma parte del roadmap de TSM Core. La funcionalidad será habilitada progresivamente sin afectar los módulos operativos actuales.</p>
        </div>
      </div>
    </section>
  )
}
