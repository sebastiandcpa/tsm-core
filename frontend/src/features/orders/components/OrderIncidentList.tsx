import { EmptyState } from '../../../shared/ui/PageState'
import { StatusBadge } from '../../../shared/ui/StatusBadge'
import { formatBusinessDateTime } from '../../../shared/businessTime'
import type { OrderIncident } from '../types'
import { OrderReader } from './OrderReader'

/**
 * Incidencias de producción de la OT, en solo lectura.
 *
 * La misma tarjeta para las dos superficies que las consultan; el título lo
 * pone cada superficie (encabezado de la pestaña o pestaña del cajón). Producción por
 * OT las listaba con otro marcado y llegaba a imprimir el instante en crudo
 * (`2026-09-09T02:54:40.740349+00:00`); aquí la fecha pasa por el formateador
 * del proyecto, igual que en el resto del seguimiento.
 */
export function OrderIncidentList({ incidents, presentation = 'list' }: { incidents: OrderIncident[]; presentation?: 'list' | 'cases' }) {
  function incidentContent(incident: OrderIncident) {
    return <>
      <div className="workspace-incident__topline">
        <strong>{incident.type || 'Incidencia'}</strong>
        <div>{incident.severity && <span className={`workspace-severity workspace-severity--${incident.severity.toLowerCase()}`}>{incident.severity}</span>}{incident.state && <StatusBadge status={incident.state} />}</div>
      </div>
      <p>{incident.description}</p>
      <dl className="workspace-incident__context">
        {incident.lot_name && <div><dt>Lote</dt><dd>{incident.lot_name}</dd></div>}
        {incident.component_code && <div><dt>Elemento</dt><dd>{incident.component_code}</dd></div>}
        {incident.process_name && <div><dt>Proceso</dt><dd>{incident.process_name}</dd></div>}
        {incident.reporter && <div><dt>Reportó</dt><dd>{incident.reporter}</dd></div>}
        <div><dt>Fecha</dt><dd>{formatBusinessDateTime(incident.reported_at) || 'No informada'}</dd></div>
      </dl>
      {incident.resolution && <p className="workspace-incident__resolution"><strong>Resolución:</strong> {incident.resolution}</p>}
    </>
  }
  if (presentation === 'cases' && incidents.length) return <OrderReader label="Seleccionar incidencia" className="ot-incident-reader" items={incidents.map((incident) => ({
    id: incident.id, label: incident.type || 'Incidencia', icon: 'warning',
    meta: <>{incident.lot_name || 'Sin lote'} · {formatBusinessDateTime(incident.reported_at) || 'Fecha no informada'}</>,
    content: <article className="workspace-incident ot-case-sheet">{incidentContent(incident)}</article>,
  }))} />
  return (
    <div className="workspace-communication">
      {incidents.length === 0 ? (
        <EmptyState
          icon={null}
          title="Sin incidencias"
          message="No hay incidencias de producción asociadas a esta OT."
        />
      ) : (
        <ol className="workspace-incident-list" aria-label="Incidencias de producción">
          {incidents.map((incident) => (
            <li className="workspace-incident" key={incident.id}>
              {incidentContent(incident)}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
