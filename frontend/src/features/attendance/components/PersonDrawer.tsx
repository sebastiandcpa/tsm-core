import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import { useCan } from '../../../shared/session'
import { useDialogChrome } from '../../../shared/ui/Modal'
import { initialsOf } from '../../../shared/ui/identity'
import { getPersonHistory } from '../api'
import { deviceLabel } from '../device'
import { dayKey, formatTime } from '../presence'
import { formatHours, shiftShape, workdayHours } from '../workday'
import { ShiftBar, ShiftScale, shiftAxis } from '../AttendanceVisuals'
import { JustifyForm } from './JustifyForm'
import {
  ATTENDANCE_JUSTIFY_PERMISSION, GROUP_LABELS, JUSTIFICATION_LABELS, STATUS_LABELS,
  type AttendanceDayRecord, type AttendanceDevice, type AttendanceEvent, type PresenceRow,
} from '../types'

const STATUS_CLASS = {
  IN_PLANT: 'is-in', LEFT: 'is-out', NO_RECORD: 'is-none', JUSTIFIED: 'is-justified',
} as const

const HISTORY_DAYS = 5
const HISTORY_AXIS = ['06:00', '12:00', '18:00', '00:00', '06:00']

function historyPosition(day: string, timestamp: string): number {
  const start = Date.parse(`${day}T06:00:00-05:00`)
  return Math.max(0, Math.min(100, (Date.parse(timestamp) - start) / 864_000))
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
 * —incluidas las intermedias que la tabla resume— y las últimas jornadas, que
 * el servidor calcula sobre el histórico real.
 */
export function PersonDrawer({
  row, events, devices, now, day, onChanged, onClose, returnFocus,
}: {
  row: PresenceRow
  events: AttendanceEvent[]
  devices: Map<number, AttendanceDevice>
  now: Date
  /** Jornada mostrada, `AAAA-MM-DD`: es la que se justifica. */
  day: string
  /** Se llama cuando la justificación cambió y el tablero debe releerse. */
  onChanged: () => void
  onClose: () => void
  returnFocus?: HTMLElement | null
}) {
  const canJustify = useCan(ATTENDANCE_JUSTIFY_PERMISSION)
  const [justifying, setJustifying] = useState(false)
  const dialog = useRef<HTMLElement>(null)
  useDialogChrome(dialog, { onClose, returnFocus })
  const { person } = row

  const today = useMemo(() => {
    const key = dayKey(now)
    return events
      .filter((event) => event.personId === person.id && dayKey(event.occurredAt) === key)
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
    // `now` cambia cada segundo; sólo interesa el cambio de jornada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, person.id, dayKey(now)])

  const [history, setHistory] = useState<AttendanceDayRecord[] | null>(null)
  const [historyError, setHistoryError] = useState(false)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    setHistory(null)
    setHistoryError(false)
    getPersonHistory(person.id, HISTORY_DAYS, controller.signal)
      .then((rows) => { if (active) setHistory(rows) })
      .catch((reason) => {
        if (!active || (reason instanceof DOMException && reason.name === 'AbortError')) return
        setHistoryError(true)
      })
    return () => { active = false; controller.abort() }
  }, [person.id])

  // Jornal y horas extras con el horario del grupo (ver `workday.ts`).
  const worked = workdayHours(today, person.group, now, now)
  const shape = shiftShape(today, person.group, now, now)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const axis = shiftAxis(nowMinutes)

  return (
    <div
      className="attendance-drawer"
      role="presentation"
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <aside
        ref={dialog}
        tabIndex={-1}
        className="attendance-drawer__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="attendance-drawer-title"
      >
        <header className="attendance-drawer__head">
          <span className={`attendance-avatar ${STATUS_CLASS[row.status]}`} aria-hidden="true">
            {initialsOf(person.name)}
          </span>
          <div className="attendance-drawer__who">
            <h2 id="attendance-drawer-title">{person.name}</h2>
            <p>{GROUP_LABELS[person.group]}{person.position ? ` · ${person.position}` : ''}</p>
            <p className="attendance-drawer__meta">
              Empleado {person.hikvisionPersonId}
              {person.document ? ` · DNI ${person.document}` : ''}
            </p>
          </div>
          <button
            type="button"
            className="attendance-drawer__close"
            onClick={onClose}
            aria-label="Cerrar detalle"
          ><Icon name="close" /></button>
        </header>

        <div className="attendance-drawer__body">
          <div className={`attendance-drawer__state ${STATUS_CLASS[row.status]}`}>
            <span className="attendance-state__dot" aria-hidden="true" />
            <strong>{STATUS_LABELS[row.status]}</strong>
            {row.lastEventAt && <span>desde {formatTime(row.lastEventAt)}</span>}
          </div>

          {/* La misma barra de la tabla, con su eje: el detalle abre desde
              una fila y conviene que lo primero que se vea sea lo mismo que
              se estaba mirando. */}
          <div className="attendance-drawer__shift">
            <ShiftScale axis={axis} />
            <ShiftBar
              axis={axis}
              shape={shape}
              now={nowMinutes}
              label={`Jornada de ${person.name}`}
            />
          </div>

          <dl className="attendance-drawer__pair">
            <div><dt>Ingreso</dt><dd>{row.firstIn ? formatTime(row.firstIn) : '—'}</dd></div>
            <div><dt>Salida</dt><dd>{row.lastOut ? formatTime(row.lastOut) : '—'}</dd></div>
            <div><dt>Jornal</dt><dd>{formatHours(worked.jornalMinutes)}</dd></div>
            <div>
              <dt>Horas extras</dt>
              <dd className={worked.overtimeMinutes > 0 ? 'attendance-overtime' : undefined}>
                {formatHours(worked.overtimeMinutes)}
              </dd>
            </div>
          </dl>

          {/* El motivo, cuando la jornada ya está explicada: es lo primero
              que se busca al abrir a alguien que no marcó. */}
          {row.justification && (
            <div className="attendance-drawer__excuse">
              <strong>{JUSTIFICATION_LABELS[row.justification.reason]}</strong>
              {row.justification.note && <p>{row.justification.note}</p>}
              <small>
                {row.justification.manual
                  ? `Horas cargadas a mano: ${formatHours(row.justification.jornalMinutes)} de jornal`
                  : 'Sin horas cargadas'}
                {row.justification.registeredBy ? ` · ${row.justification.registeredBy}` : ''}
              </small>
            </div>
          )}

          {canJustify && (justifying
            ? <JustifyForm
                personId={person.id}
                personName={person.name}
                day={day}
                current={row.justification}
                onDone={() => { setJustifying(false); onChanged() }}
              />
            : <button
                type="button"
                className="button button--secondary attendance-drawer__justify"
                onClick={() => setJustifying(true)}
              >{row.justification ? 'Cambiar el motivo' : 'Justificar la jornada'}</button>)}

          {/* El horario aplicado va junto a las cifras: una hora extra que
              nadie puede explicar no sirve para decidir nada. */}
          <p className="attendance-drawer__rule">
            {worked.schedule.label}
            {!worked.scheduled && ' · hoy sin jornal programado: todo cuenta como hora extra'}
            {worked.lateMinutes > 0 && ` · ingresó ${formatHours(worked.lateMinutes)} tarde`}
          </p>

          <section className="attendance-drawer__section" aria-labelledby="attendance-drawer-today">
            <h3 id="attendance-drawer-today">Marcaciones de hoy</h3>
            {today.length === 0
              ? <p className="panel-note">Sin marcaciones registradas hoy.</p>
              : (
                <ol className="attendance-timeline">
                  {today.map((event) => (
                    <li key={event.id} className={event.eventType === 'IN' ? 'is-in' : 'is-out'}>
                      <time dateTime={event.occurredAt}>{formatTime(event.occurredAt)}</time>
                      <span className="attendance-timeline__node" aria-hidden="true" />
                      <strong>{event.eventType === 'IN' ? 'Ingreso' : 'Salida'}</strong>
                      <small>{(() => {
                        const device = devices.get(event.deviceId)
                        return device ? deviceLabel(device) : 'Terminal'
                      })()}</small>
                    </li>
                  ))}
                </ol>
              )}
          </section>

          <section className="attendance-drawer__section" aria-labelledby="attendance-drawer-history">
            <h3 id="attendance-drawer-history">Últimas jornadas</h3>
            {historyError && <p className="panel-note">No se pudo consultar el historial.</p>}
            {!historyError && history === null && <p className="panel-note">Consultando historial…</p>}
            {!historyError && history !== null && history.length === 0 && (
              <p className="panel-note">Todavía no hay jornadas anteriores registradas.</p>
            )}
            {!historyError && history !== null && history.length > 0 && (
              <ul className="attendance-history">
                {history.map((record) => {
                  const day = formatDay(record.date)
                  const start = record.firstIn ? historyPosition(record.date, record.firstIn) : 0
                  const end = record.lastOut ? historyPosition(record.date, record.lastOut) : start
                  return (
                    <li key={record.date}>
                      <span className="attendance-history__day">
                        <small>{day.weekday}</small>{day.date}
                      </span>
                      <div className="attendance-history__journey" aria-label={record.firstIn
                        ? `Primera marcación ${formatTime(record.firstIn)}${record.lastOut ? `, última ${formatTime(record.lastOut)}` : ', sin salida registrada'}`
                        : 'Sin marcaciones registradas'}>
                        <div className="attendance-history__axis" aria-hidden="true">{HISTORY_AXIS.map((tick, index) => <span key={index}>{tick}</span>)}</div>
                        <div className="attendance-history__track" aria-hidden="true">
                          {record.firstIn && <span className="attendance-history__range" style={{ left: `${start}%`, width: `${Math.max(end - start, 0)}%` }} />}
                          {record.firstIn && <span className="attendance-history__marker" style={{ left: `${start}%` }} />}
                          {record.lastOut && <span className="attendance-history__marker is-out" style={{ left: `${end}%` }} />}
                        </div>
                      </div>
                      {record.firstIn
                        ? <>
                            <span className="attendance-history__time">
                              <small>Ingreso</small>{formatTime(record.firstIn)}
                            </span>
                            <span className="attendance-history__time">
                              <small>Salida</small>
                              {record.lastOut ? formatTime(record.lastOut) : '—'}
                            </span>
                          </>
                        : <span className="attendance-history__none">Sin registro</span>}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </aside>
    </div>
  )
}
