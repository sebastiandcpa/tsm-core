import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'

export function DashboardPage() {
  return (
    <section className="page-stack dashboard-page" aria-labelledby="dashboard-title">
      <header className="dashboard-header">
        <div>
          <h1 id="dashboard-title">Panel de control</h1>
          <p>Vista general de operaciones de TSM Core.</p>
        </div>
      </header>

      <div className="dashboard-grid">
        <div className="dashboard-modules surface">
          <header className="dashboard-section-header">
            <h2>Módulos activos</h2>
          </header>
          <div className="dashboard-module-links">
            <Link to="/orders" className="dashboard-module-card">
              <Icon name="orders" />
              <div>
                <strong>Órdenes de Trabajo</strong>
                <span>Gestión y seguimiento de OTs</span>
              </div>
              <Icon name="chevron" />
            </Link>
            <Link to="/production" className="dashboard-module-card">
              <Icon name="factory" />
              <div>
                <strong>Producción</strong>
                <span>Ejecución y seguimiento operativo</span>
              </div>
              <Icon name="chevron" />
            </Link>
            <Link to="/production/tracking" className="dashboard-module-card">
              <Icon name="activity" />
              <div>
                <strong>Seguimiento</strong>
                <span>Monitoreo transversal de producción</span>
              </div>
              <Icon name="chevron" />
            </Link>
          </div>
        </div>

        <div className="dashboard-analytics surface">
          <header className="dashboard-section-header">
            <h2>Analítica operacional</h2>
            <span className="dashboard-soon-badge">Próximamente</span>
          </header>
          <div className="dashboard-empty-analytics">
            <Icon name="report" />
            <p>Los indicadores operacionales se habilitarán progresivamente conforme se consolide el contrato de métricas del sistema.</p>
          </div>
        </div>
      </div>
    </section>
  )
}
