import { formatTime } from '../presence'
import { GROUP_LABELS, type AttendanceEvent, type AttendancePerson } from '../types'

/**
 * Movimientos del día, más reciente arriba. Es secundario: una columna
 * estrecha que acompaña a las zonas sin competir con ellas.
 */
export function MovementFeed({
  events, people, freshEventIds, syncedAgo, onOpen,
}: {
  events: AttendanceEvent[]
  people: Map<number, AttendancePerson>
  freshEventIds: Set<string>
  syncedAgo: string
  onOpen: (personId: number, trigger: HTMLElement) => void
}) {
  return (
    <aside className="att-feed" aria-labelledby="att-feed-title">
      <header className="att-feed__head">
        <h2 id="att-feed-title">Movimientos de hoy</h2>
        <span className="att-live"><span className="att-live__dot" aria-hidden="true" />{syncedAgo}</span>
      </header>
      {events.length === 0
        ? <p className="att-lane__empty">Sin movimientos para estos filtros.</p>
        : (
          <ol className="att-feed__list" aria-live="off">
            {events.map((event) => {
              const person = people.get(event.personId)
              if (!person) return null
              const isIn = event.eventType === 'IN'
              return (
                <li key={event.id} className={freshEventIds.has(event.id) ? 'is-fresh' : undefined}>
                  <button
                    type="button"
                    className={`att-move ${isIn ? 'is-in' : 'is-out'}`}
                    onClick={(click) => onOpen(person.id, click.currentTarget)}
                  >
                    <time className="att-move__time" dateTime={event.occurredAt}>{formatTime(event.occurredAt)}</time>
                    <span className="att-move__rail" aria-hidden="true" />
                    <span className="att-move__who">
                      <strong>{person.name}</strong>
                      <small>{GROUP_LABELS[person.group]}</small>
                    </span>
                    <span className="att-move__type">{isIn ? 'Ingreso' : 'Salida'}</span>
                  </button>
                </li>
              )
            })}
          </ol>
        )}
    </aside>
  )
}
