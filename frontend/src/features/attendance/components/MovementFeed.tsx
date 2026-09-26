import { Fragment } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import { formatTime } from '../presence'
import { GROUP_LABELS, type AttendanceEvent, type AttendancePerson } from '../types'

/**
 * Las marcaciones del día en orden inverso.
 *
 * Responde a una pregunta distinta de la tabla: no «cómo está el turno» sino
 * «qué acaba de pasar en la puerta». Por eso es una columna estrecha y no una
 * segunda tabla: acompaña sin competir.
 *
 * La hora encabeza cada tramo en vez de repetirse en cada fila: la puerta se
 * mueve a ráfagas —la entrada de la mañana, la salida de las seis— y el corte
 * por hora es justamente lo que deja ver esas ráfagas.
 */
export function MovementFeed({
  events, people, onOpen, fresh,
}: {
  events: AttendanceEvent[]
  people: Map<number, AttendancePerson>
  onOpen: (personId: number, trigger: HTMLElement) => void
  /** Marcaciones que acaban de llegar: se resaltan unos segundos aquí mismo,
      en vez de repetirse en un aviso flotante. */
  fresh?: Set<string>
}) {
  if (events.length === 0) {
    return <p className="panel-note attendance-feed__empty">Todavía no hay marcaciones hoy.</p>
  }
  let lastHour = ''
  return (
    <ol className="attendance-feed">
      {events.map((event) => {
        const person = people.get(event.personId)
        if (!person) return null
        const isIn = event.eventType === 'IN'
        const time = formatTime(event.occurredAt)
        const hour = time.slice(0, 2)
        const opensHour = hour !== lastHour
        lastHour = hour
        return (
          <Fragment key={event.id}>
            {opensHour && (
              <li className="attendance-feed__hour" aria-hidden="true"><span>{hour}:00</span></li>
            )}
            <li>
              <button
                type="button"
                className={`attendance-move ${isIn ? 'is-in' : 'is-out'}${fresh?.has(event.id) ? ' is-fresh' : ''}`}
                onClick={(click) => onOpen(person.id, click.currentTarget)}
              >
                <time className="attendance-move__time" dateTime={event.occurredAt}>{time}</time>
                <span className="attendance-move__rail" aria-hidden="true" />
                <span className="attendance-move__who">
                  <strong>{person.name}</strong>
                  <small>{GROUP_LABELS[person.group]}</small>
                </span>
                <span className="attendance-move__type">
                  {/* Hacia dentro o hacia fuera de la puerta. */}
                  <Icon name={isIn ? 'enter' : 'logout'} size={12} />
                  {isIn ? 'Ingreso' : 'Salida'}
                </span>
              </button>
            </li>
          </Fragment>
        )
      })}
    </ol>
  )
}
