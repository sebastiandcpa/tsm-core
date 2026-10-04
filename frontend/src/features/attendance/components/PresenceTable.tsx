import { memo } from 'react'
import { dayKey, formatTime } from '../presence'
import { formatHours, type ShiftShape, type WorkdayHours } from '../workday'
import { ShiftBar, ShiftScale, type ShiftAxis } from '../AttendanceVisuals'
import {
  GROUP_LABELS, JUSTIFICATION_LABELS, STATUS_LABELS,
  type PresenceRow, type PresenceStatus,
} from '../types'

const STATUS_TONE: Record<PresenceStatus, string> = {
  IN_PLANT: 'is-in',
  LEFT: 'is-out',
  NO_RECORD: 'is-none',
  JUSTIFIED: 'is-justified',
}

/** Lo que la barra dice en palabras, para quien no la ve. */
function shiftSummary(row: PresenceRow, worked: WorkdayHours | undefined): string {
  if (!row.firstIn) return 'Sin marcaciones hoy'
  const parts = [`Ingreso ${formatTime(row.firstIn)}`]
  parts.push(row.lastOut ? `salida ${formatTime(row.lastOut)}` : 'sigue dentro')
  if (worked && worked.jornalMinutes > 0) parts.push(`${formatHours(worked.jornalMinutes)} de jornal`)
  if (worked && worked.overtimeMinutes > 0) parts.push(`${formatHours(worked.overtimeMinutes)} extras`)
  if (worked && (worked.specialMinutes || 0) > 0) parts.push(`${formatHours(worked.specialMinutes || 0)} de domingo o feriado`)
  return parts.join(', ')
}

/**
 * El personal del día, en la misma tabla operativa que el resto del sistema.
 *
 * Además de las cifras, cada fila dibuja su jornada sobre un reloj común: es
 * lo que convierte una lista de horas en un turno que se lee de un vistazo
 * —quién entró tarde, quién sigue dentro, quién se quedó después de la hora—.
 * Las marcaciones intermedias —refrigerio, salidas de trámite— viven en el
 * detalle; en la fila competirían con el dato que se busca de un vistazo.
 *
 * Memoizada y alimentada con un reloj de minutos: las horas se muestran en
 * minutos, así que redibujar la tabla entera una vez por segundo sólo
 * gastaría trabajo.
 */
export const PresenceTable = memo(function PresenceTable({
  rows, hours, shapes, axis, nowMinutes, onOpen, previousDay,
}: {
  rows: PresenceRow[]
  /** Jornal y horas extras ya calculados por la página, por persona. */
  hours: Map<number, WorkdayHours>
  /** Tramos de la jornada por persona, para la barra. */
  shapes: Map<number, ShiftShape>
  /** Ventana de reloj común a todas las filas. */
  axis: ShiftAxis
  nowMinutes: number
  onOpen: (personId: number, trigger: HTMLElement) => void
  previousDay: { date: string; exits: Map<number, string>; status: string }
}) {
  return (
    <div className="data-table-scroll" role="region" aria-label="Tabla de personal de la jornada" tabIndex={0}>
      <table className="data-table attendance-table attendance-table--approved">
        <colgroup><col className="attendance-presence-col--person" /><col span={2} className="attendance-presence-col--time" /><col className="attendance-presence-col--shift" /><col className="attendance-presence-col--previous" /><col className="attendance-presence-col--status" /></colgroup>
        <thead>
          <tr>
            <th scope="col">Personal</th>
            <th scope="col" className="is-time">Ingreso</th>
            <th scope="col" className="is-time">Salida</th>
            <th scope="col" className="col-shift">Jornada<ShiftScale axis={axis} /></th>
            <th scope="col" className="is-time col-previous" title={`Última salida de la jornada del ${previousDay.date}`}>Salida de ayer<small>{previousDay.date.slice(8)}/{previousDay.date.slice(5, 7)}</small></th>
            <th scope="col" className="col-status">Estado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const worked = hours.get(row.person.id)
            const shape = shapes.get(row.person.id)
            const late = worked?.lateMinutes || 0
            const overtime = worked?.overtimeMinutes || 0
            const previousExit = previousDay.exits.get(row.person.id)
            return (
              <tr key={row.person.id} className={STATUS_TONE[row.status]}>
                <th scope="row">
                  <button
                    type="button"
                    className="attendance-identity"
                    aria-label={`${row.person.name}. Ver detalle de asistencia`}
                    onClick={(event) => onOpen(row.person.id, event.currentTarget)}
                  >
                    <span className="attendance-identity__text"><strong>{row.person.name}</strong>
                    <small>
                      {GROUP_LABELS[row.person.group]}
                      {row.person.position ? ` · ${row.person.position}` : ''}
                    </small></span>
                  </button>
                </th>
                <td className="is-time">
                  {row.firstIn
                    ? <span className={late ? 'attendance-late' : undefined}>
                        {formatTime(row.firstIn)}
                        {late > 0 && <small>{`${formatHours(late)} tarde`}</small>}
                      </span>
                    : <span className="is-empty">—</span>}
                </td>
                <td className="is-time">
                  {row.lastOut ? formatTime(row.lastOut) : <span className="is-empty">—</span>}
                </td>
                <td className="col-shift">
                  <span className="attendance-row-scale"><ShiftScale axis={axis} /></span>
                  {shape && (
                    <ShiftBar
                      axis={axis}
                      shape={shape}
                      now={nowMinutes}
                      label={shiftSummary(row, worked)}
                    />
                  )}
                  <span className="attendance-shift-hours"><span>Jornal <strong>{worked && worked.jornalMinutes > 0 ? formatHours(worked.jornalMinutes) : '—'}</strong></span>{overtime > 0 && <span className="attendance-overtime">Extras {formatHours(overtime)}</span>}</span>
                </td>
                <td className="is-time col-previous">
                  {previousExit ? <><strong>{formatTime(previousExit)}</strong>{dayKey(previousExit) !== previousDay.date && <small>{dayKey(previousExit).slice(8)}/{dayKey(previousExit).slice(5, 7)}</small>}</>
                    : <span className="attendance-previous-empty">{previousDay.status === 'loading' ? 'Cargando…' : previousDay.status === 'error' ? 'No disponible' : 'Sin salida'}</span>}
                </td>
                <td className="col-status">
                  {/* Con motivo registrado, el estado ES el motivo: quien se
                      fue a obra no es un «sin registro» que alguien deba ir a
                      averiguar. La nota viaja en el título. */}
                  <span
                    className={`attendance-state ${STATUS_TONE[row.status]}`}
                    title={row.justification?.note || undefined}
                  >
                    <span className="attendance-state__dot" aria-hidden="true" />
                    {row.justification
                      ? JUSTIFICATION_LABELS[row.justification.reason]
                      : STATUS_LABELS[row.status]}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
})
