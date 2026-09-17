import { useMemo, useRef, useState } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import { useDialogChrome } from '../../../shared/ui/Modal'
import { initialsOf } from '../../../shared/ui/identity'
import { buildHistory } from '../mockData'
import { dayKey, formatTime, presenceMinutes } from '../presence'
import {
  GROUP_LABELS, STATUS_LABELS,
  type AttendanceDevice, type AttendanceEvent, type PresenceRow,
} from '../types'

const STATUS_CLASS = { IN_PLANT: 'is-in', LEFT: 'is-out', NO_RECORD: 'is-none' } as const

function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return hours > 0 ? `${hours} h ${String(rest).padStart(2, '0')} min` : `${rest} min`
}

function formatDay(key: string): { weekday: string; date: string } {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return {
    weekday: date.toLocaleDateString('es-PE', { weekday: 'short' }).replace('.', ''),
    date: date.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit' }),
  }
}

/**
 * Detalle de una persona sin salir de la vista: todas las marcaciones de hoy
 * (incluidas las intermedias) y las últimas jornadas.
 */
export function PersonDrawer({
  row, events, device, now, onClose, returnFocus,
}: {
  row: PresenceRow
  events: AttendanceEvent[]
  device: AttendanceDevice
  now: Date
  onClose: () => void
  returnFocus?: HTMLElement | null
}) {
  const dialog = useRef<HTMLElement>(null)
  useDialogChrome(dialog, { onClose, returnFocus })
  const { person } = row

  const today = useMemo(() => {
    const key = dayKey(now)
    return events
      .filter((event) => event.personId === person.id && dayKey(event.occurredAt) === key)
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
  }, [events, person.id, now])

  // Las jornadas anteriores no cambian mientras el cajón está abierto: se
  // calculan una vez por persona, no en cada segundo del reloj.
  const [openedAt] = useState(now)
  const history = useMemo(() => buildHistory(person, openedAt), [person, openedAt])
  const minutes = presenceMinutes(today, now)

  return (
    <div
      className="att-drawer"
      role="presentation"
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <aside
        ref={dialog}
        tabIndex={-1}
        className="att-drawer__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="att-drawer-title"
      >
        <header className="att-drawer__head">
          <span className={`att-avatar att-avatar--lg ${STATUS_CLASS[row.status]}`} aria-hidden="true">
            {initialsOf(person.name)}
          </span>
          <div className="att-drawer__who">
            <h2 id="att-drawer-title">{person.name}</h2>
            <p>{GROUP_LABELS[person.group]}{person.position ? ` · ${person.position}` : ''}</p>
            <p className="att-drawer__doc">DNI {person.document}</p>
          </div>
          <button type="button" className="att-drawer__close" onClick={onClose} aria-label="Cerrar detalle">
            <Icon name="close" />
          </button>
        </header>

        <div className="att-drawer__body">
          <div className={`att-drawer__state ${STATUS_CLASS[row.status]}`}>
            <span className="att-lane__dot" aria-hidden="true" />
            <strong>{STATUS_LABELS[row.status]}</strong>
            {row.lastEventAt && <span>desde {formatTime(row.lastEventAt)}</span>}
          </div>

          <dl className="att-drawer__pair">
            <div><dt>Ingreso</dt><dd>{row.firstIn ? formatTime(row.firstIn) : '—'}</dd></div>
            <div><dt>Salida</dt><dd className={row.lastOut ? '' : 'is-empty'}>{row.lastOut ? formatTime(row.lastOut) : '—'}</dd></div>
            <div><dt>Permanencia</dt><dd className="is-soft">{today.length ? formatDuration(minutes) : '—'}</dd></div>
          </dl>

          <section className="att-drawer__section" aria-labelledby="att-drawer-today">
            <h3 id="att-drawer-today">Hoy</h3>
            {today.length === 0
              ? <p className="att-lane__empty">Sin marcaciones registradas hoy.</p>
              : (
                <ol className="att-timeline">
                  {today.map((event) => (
                    <li key={event.id} className={event.eventType === 'IN' ? 'is-in' : 'is-out'}>
                      <time dateTime={event.occurredAt}>{formatTime(event.occurredAt)}</time>
                      <span className="att-timeline__node" aria-hidden="true" />
                      <strong>{event.eventType === 'IN' ? 'Ingreso' : 'Salida'}</strong>
                      <small>{device.name}</small>
                    </li>
                  ))}
                </ol>
              )}
          </section>

          <section className="att-drawer__section" aria-labelledby="att-drawer-history">
            <h3 id="att-drawer-history">Últimos días</h3>
            <ul className="att-history">
              {history.map((record) => {
                const day = formatDay(record.date)
                return (
                  <li key={record.date}>
                    <span className="att-history__day"><small>{day.weekday}</small>{day.date}</span>
                    {record.firstIn
                      ? <>
                          <span className="att-history__time"><small>Ingreso</small>{record.firstIn}</span>
                          <span className="att-history__time"><small>Salida</small>{record.lastOut ?? '—'}</span>
                        </>
                      : <span className="att-history__none">Sin registro</span>}
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
      </aside>
    </div>
  )
}
