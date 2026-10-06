import { Fragment } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import { formatTime } from '../presence'
import { GROUP_LABELS, type AttendanceEvent, type AttendancePerson } from '../types'

export function MovementFeed({
  events, people, onOpen, fresh,
}: {
  events: AttendanceEvent[]
  people: Map<number, AttendancePerson>
  onOpen: (personId: number, trigger: HTMLElement) => void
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
                  { }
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
