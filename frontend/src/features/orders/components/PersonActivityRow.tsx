import { StatusBadge } from '../../../shared/ui/StatusBadge'
import type { PersonOperationalState, WorkspacePerson } from '../types'
import { OrderChapter } from './OrderReader'


const STATE_LABELS: Record<PersonOperationalState, string> = {
  EN_EJECUCION: 'En ejecución',
  PAUSADO: 'Pausado',
  ASIGNADO: 'Asignado',
  SIN_SESION_ACTIVA: 'Sin sesión activa',
  SIN_REGISTRO: 'Sin registro',
}

const timeFormatter = new Intl.DateTimeFormat('es-PE', {
  hour: '2-digit', minute: '2-digit',
})
const dateTimeFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
})

function parse(value?: string | null): Date | null {
  if (!value) return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function startLabel(value?: string | null): string | null {
  const parsed = parse(value)
  return parsed ? timeFormatter.format(parsed) : null
}

function elapsedLabel(value?: string | null): string | null {
  const parsed = parse(value)
  if (!parsed) return null
  const minutes = Math.floor((Date.now() - parsed.getTime()) / 60000)
  if (minutes < 0) return null
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return `${hours} h ${String(minutes % 60).padStart(2, '0')} min`
}

function positionName(person: WorkspacePerson): string {
  const position = person.principal_position
  if (typeof position === 'string') return position
  if (position && typeof position === 'object') {
    return position.name || position.nombre || ''
  }
  return person.position_name || person.position || ''
}

export function PersonActivityRow({ person, animated = false, showProcesses = true }: {
  person: WorkspacePerson; animated?: boolean; showProcesses?: boolean
}) {
  const state = person.operational_state ?? 'SIN_REGISTRO'
  const session = person.current_session ?? null
  const started = startLabel(session?.started_at)
  const elapsed = session?.state === 'ABIERTA' ? elapsedLabel(session.started_at) : null
  const lastEnd = parse(person.last_session_end)
  const roles = person.roles ?? []
  const elements = person.elements ?? []
  const currentWork = [session?.component_code, showProcesses ? session?.process_name : null].filter(Boolean).join(' · ')

  return (
    <article className="workspace-row workspace-person">
      <span className="workspace-person__avatar" aria-hidden="true">
        {person.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
      </span>

      <div className="workspace-person__identity">
        <strong>{person.name}</strong>
        <small>{positionName(person) || 'Sin puesto principal informado'}</small>
        {roles.length > 0 && (
          <span className="workspace-person__roles">
            {roles.map((role) => (
              <b key={role} className={`workspace-person__role is-${role.toLowerCase()}`}>{role}</b>
            ))}
          </span>
        )}
      </div>

      <div className="workspace-person__state">
        <StatusBadge status={STATE_LABELS[state]} />
        {session && started && (
          <small>
            {session.state === 'ABIERTA' ? 'Desde' : 'Pausada desde'} {started}
            {elapsed && ` · ${elapsed}`}
          </small>
        )}
        {!session && lastEnd && (
          <small>Última sesión: {dateTimeFormatter.format(lastEnd)}</small>
        )}
      </div>

      <div className="workspace-person__work">
        {currentWork && <small className="workspace-person__current">{currentWork}</small>}
        {showProcesses && <span>{person.assignment_context || person.processes || 'Sin proceso asignado'}</span>}
        <small>
          {person.component_count ?? 0} elementos · {person.lot_count ?? 0} lotes
          {(person.session_count ?? 0) > 0 && ` · ${person.session_count} sesiones`}
        </small>
        { }
        {person.recorded_units_attributable && (
          <small className="workspace-person__units">
            {person.recorded_units} unidades registradas en sus sesiones
          </small>
        )}
      </div>

      {elements.length > 0 && animated ? <OrderChapter className="workspace-person__detail" title="Ver actividad">
        <ul className="workspace-person__elements">{elements.map((element) => <li key={element.id}><strong>{element.code}</strong>{showProcesses && <span>{element.processes || 'Sin proceso'}</span>}{element.lot && <small>{element.lot}</small>}</li>)}</ul>
      </OrderChapter> : elements.length > 0 && (
        <details className="workspace-person__detail">
          <summary>Ver actividad</summary>
          <ul className="workspace-person__elements">
            {elements.map((element) => (
              <li key={element.id}>
                <strong>{element.code}</strong>
                {showProcesses && <span>{element.processes || 'Sin proceso'}</span>}
                {element.lot && <small>{element.lot}</small>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  )
}
