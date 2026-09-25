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
function historyAxis(record: AttendanceDayRecord) {
  const midnight = Date.parse(`${record.date}T00:00:00-05:00`)
  const minute = (stamp: string | null) => stamp ? (Date.parse(stamp) - midnight) / 60_000 : null
  const first = minute(record.firstIn)
  const last = minute(record.lastOut)
  const night = first !== null && first >= 16 * 60
  const early = first !== null && first < 6 * 60
  const extended = !night && last !== null && last > 22 * 60
  const from = night ? 16 * 60 : early ? 4 * 60 : 6 * 60
  const to = night ? 30 * 60 : extended ? 24 * 60 : 22 * 60
  const ticks = night ? [16, 20, 24, 30] : early ? [4, 8, 12, 16, 20, 22] : extended ? [6, 12, 18, 24] : [6, 10, 14, 18, 22]
  const place = (value: number | null) => Math.max(0, Math.min(100, ((value ?? from) - from) / (to - from) * 100))
  return { ticks, place, start: place(first), end: place(last) }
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

  // Las marcaciones de su jornada, que de madrugada puede ser la de ayer.
  const workday = person.schedule?.workday ?? day
  const today = useMemo(() => events
    .filter((event) => event.personId === person.id && (event.workday ?? dayKey(event.occurredAt)) === workday)
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)), [events, person.id, workday])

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

  // Jornal y horas extras con el horario de la persona (ver `workday.ts`).
  const boardDay = useMemo(() => new Date(`${day}T12:00:00`), [day])
  const worked = workdayHours(today, person.schedule ?? person.group, boardDay, now)
  const shape = shiftShape(today, person.schedule ?? person.group, boardDay, now)
  const nowMinutes = Math.round((now.getTime() - new Date(`${day}T00:00:00`).getTime()) / 60_000)
  const axis = shiftAxis(nowMinutes, [shape])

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
              Código {person.hikvisionPersonId}
              {person.document ? ` · DNI ${person.document}` : ''}
            </p>
          </div>
          <div className={`attendance-drawer__state ${STATUS_CLASS[row.status]}`}>
            <span className="attendance-state__dot" aria-hidden="true" />
            <strong>{STATUS_LABELS[row.status]}</strong>
            {row.lastEventAt && <span>desde {formatTime(row.lastEventAt)}</span>}
          </div>
          <button
            type="button"
            className="attendance-drawer__close"
            onClick={onClose}
            aria-label="Cerrar detalle"
          ><Icon name="close" /></button>
        </header>

        <div className="attendance-drawer__body">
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
            {(worked.specialMinutes || 0) > 0 && <div><dt>Domingo / feriado</dt><dd>{formatHours(worked.specialMinutes || 0)}</dd></div>}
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
                day={workday}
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
            {worked.label}
            {!worked.scheduled && (worked.specialMinutes || 0) > 0 && ' · domingo o feriado trabajado: horas separadas del jornal y las extras'}
            {!worked.scheduled && !(worked.specialMinutes || 0) && ' · hoy sin jornal programado: lo trabajado se evalúa como hora extra'}
            {worked.lateMinutes > 0 && ` · ingresó ${formatHours(worked.lateMinutes)} tarde`}
          </p>

          <div className="attendance-drawer__sections">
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
                  const axis = historyAxis(record)
                  return (
                    <li key={record.date}>
                      <span className="attendance-history__day">
                        <small>{day.weekday}</small>{day.date}
                      </span>
                      {record.firstIn
                        ? <>
                            <span className="attendance-history__time">
                              <small>Ingreso</small>{formatTime(record.firstIn)}
                            </span>
                            <div className="attendance-history__journey" aria-label={`Primera marcación ${formatTime(record.firstIn)}${record.lastOut ? `, última ${formatTime(record.lastOut)}` : ', sin salida registrada'}`}>
                              <div className="attendance-history__axis" aria-hidden="true">{axis.ticks.map(tick => <span key={tick} style={{ left: `${axis.place(tick * 60)}%` }}>{String(tick % 24).padStart(2, '0')}:00</span>)}</div>
                              <div className="attendance-history__track" aria-hidden="true">
                                {record.lastOut && <span className="attendance-history__range" style={{ left: `${axis.start}%`, width: `${Math.max(axis.end - axis.start, 0)}%` }} />}
                                <span className="attendance-history__marker" style={{ left: `${axis.start}%` }} />
                                {record.lastOut && <span className="attendance-history__marker is-out" style={{ left: `${axis.end}%` }} />}
                              </div>
                            </div>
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
        </div>
      </aside>
    </div>
  )
}
