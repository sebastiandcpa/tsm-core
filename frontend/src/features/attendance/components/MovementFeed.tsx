import { formatTime } from '../presence'
import { GROUP_LABELS, type AttendanceEvent, type AttendancePerson } from '../types'

/**
 * Las marcaciones del día en orden inverso.
 *
 * Responde a una pregunta distinta de la tabla: no «cómo está el turno» sino
 * «qué acaba de pasar en la puerta». Por eso es una columna estrecha y no una
 * segunda tabla: acompaña sin competir.
 */
export function MovementFeed({
  events, people, onOpen,
}: {
  events: AttendanceEvent[]
  people: Map<number, AttendancePerson>
  onOpen: (personId: number, trigger: HTMLElement) => void
}) {
  if (events.length === 0) {
    return <p className="panel-note attendance-feed__empty">Todavía no hay marcaciones hoy.</p>
  }
  return (
    <ol className="attendance-feed">
      {events.map((event) => {
        const person = people.get(event.personId)
        if (!person) return null
        const isIn = event.eventType === 'IN'
        return (
          <li key={event.id}>
            <button
              type="button"
              className={`attendance-move ${isIn ? 'is-in' : 'is-out'}`}
              onClick={(click) => onOpen(person.id, click.currentTarget)}
            >
              <time className="attendance-move__time" dateTime={event.occurredAt}>
                {formatTime(event.occurredAt)}
              </time>
              <span className="attendance-move__rail" aria-hidden="true" />
              <span className="attendance-move__who">
                <strong>{person.name}</strong>
                <small>{GROUP_LABELS[person.group]}</small>
              </span>
              <span className="attendance-move__type">{isIn ? 'Ingreso' : 'Salida'}</span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}
