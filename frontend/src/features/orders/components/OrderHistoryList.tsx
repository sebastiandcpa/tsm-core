import { Icon } from '../../../shared/ui/Icon'
import { EmptyState } from '../../../shared/ui/PageState'
import { formatBusinessDateTime } from '../../../shared/businessTime'
import type { WorkspaceEvent } from '../types'

/**
 * Historial de auditoría de la OT.
 *
 * Vive aquí, y no dentro de una página, porque lo pintan dos superficies: el
 * Centro de actividad del espacio de trabajo de la OT y el de Producción por
 * OT. Antes cada una tenía su propia lista y se veían distintas —una con línea
 * de tiempo e icono, la otra una lista plana— pese a mostrar exactamente los
 * mismos eventos.
 */
export function OrderHistoryList({ events }: { events: WorkspaceEvent[] }) {
  const ordered = [...events].sort((left, right) => right.id - left.id)

  return (
    <div className="workspace-communication">
      <header className="workspace-communication__heading">
        <div>
          <h3>Historial de la OT</h3>
          <p>Registro de auditoría de solo lectura, más reciente primero.</p>
        </div>
      </header>
      {ordered.length === 0 ? (
        <EmptyState
          icon="activity"
          title="Sin historial"
          message="Aún no hay movimientos de auditoría registrados para esta OT."
        />
      ) : (
        <ol className="workspace-timeline" aria-label="Historial de auditoría">
          {ordered.map((event) => (
            <li key={event.id} className="workspace-timeline__item">
              <span className="workspace-timeline__marker" aria-hidden="true"><Icon name="activity" /></span>
              <div>
                <strong>{event.mensaje}</strong>
                <small>
                  {event.usuario_nombre || 'Sistema'}
                  {' · '}
                  {event.fecha || formatBusinessDateTime(event.fecha_creacion) || 'Fecha no informada'}
                </small>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
