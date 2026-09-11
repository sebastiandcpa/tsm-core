import { EmptyState } from '../../../shared/ui/PageState'
import { StatusBadge } from '../../../shared/ui/StatusBadge'
import { formatBusinessDateTime } from '../../../shared/businessTime'
import type { OrderIncident } from '../types'

/**
 * Incidencias de producción de la OT, en solo lectura.
 *
 * La misma tarjeta para las dos superficies que las consultan. Producción por
 * OT las listaba con otro marcado y llegaba a imprimir el instante en crudo
 * (`2026-09-09T02:54:40.740349+00:00`); aquí la fecha pasa por el formateador
 * del proyecto, igual que en el resto del seguimiento.
 */
export function OrderIncidentList({ incidents }: { incidents: OrderIncident[] }) {
  return (
    <div className="workspace-communication">
      <header className="workspace-communication__heading">
        <div>
          <h3>Incidencias de producción</h3>
          <p>Consulta de solo lectura, más reciente primero.</p>
        </div>
      </header>
      {incidents.length === 0 ? (
        <EmptyState
          icon="warning"
          title="Sin incidencias"
          message="No hay incidencias de producción asociadas a esta OT."
        />
      ) : (
        <ol className="workspace-incident-list" aria-label="Incidencias de producción">
          {incidents.map((incident) => (
            <li className="workspace-incident" key={incident.id}>
              <div className="workspace-incident__topline">
                <strong>{incident.type || 'Incidencia'}</strong>
                <div>
                  {incident.severity && (
                    <span className={`workspace-severity workspace-severity--${incident.severity.toLowerCase()}`}>
                      {incident.severity}
                    </span>
                  )}
                  {incident.state && <StatusBadge status={incident.state} />}
                </div>
              </div>
              <p>{incident.description}</p>
              <dl className="workspace-incident__context">
                {incident.lot_name && <div><dt>Lote</dt><dd>{incident.lot_name}</dd></div>}
                {incident.component_code && <div><dt>Elemento</dt><dd>{incident.component_code}</dd></div>}
                {incident.process_name && <div><dt>Proceso</dt><dd>{incident.process_name}</dd></div>}
                {incident.reporter && <div><dt>Reportó</dt><dd>{incident.reporter}</dd></div>}
                <div>
                  <dt>Fecha</dt>
                  <dd>{formatBusinessDateTime(incident.reported_at) || 'No informada'}</dd>
                </div>
              </dl>
              {incident.resolution && (
                <p className="workspace-incident__resolution">
                  <strong>Resolución:</strong> {incident.resolution}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
