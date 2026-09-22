import { memo } from 'react'
import { initialsOf } from '../../../shared/ui/identity'
import { formatTime } from '../presence'
import { formatHours, type WorkdayHours } from '../workday'
import {
  GROUP_LABELS, STATUS_LABELS,
  type PresenceRow, type PresenceStatus,
} from '../types'

const STATUS_TONE: Record<PresenceStatus, string> = {
  IN_PLANT: 'is-in',
  LEFT: 'is-out',
  NO_RECORD: 'is-none',
}

/**
 * El padrón del día, en la misma tabla operativa que el resto del sistema.
 *
 * Cada fila muestra el ingreso inicial, la salida vigente y cómo se reparte el
 * tiempo entre jornal y horas suplementarias. Las marcaciones intermedias
 * —refrigerio, salidas de trámite— viven en el detalle, porque en la fila
 * competirían con el dato que se busca de un vistazo. La salida queda vacía
 * mientras la persona siga dentro: es información, no un hueco.
 *
 * Memoizada y alimentada con un reloj de minutos: las horas se muestran en
 * minutos, así que redibujar el padrón entero una vez por segundo sólo
 * gastaría trabajo.
 */
export const PresenceTable = memo(function PresenceTable({
  rows, hours, onOpen,
}: {
  rows: PresenceRow[]
  /** Jornal y H.S. ya calculados por la página, indexados por persona. */
  hours: Map<number, WorkdayHours>
  onOpen: (personId: number, trigger: HTMLElement) => void
}) {
  return (
    <div className="data-table-scroll">
      <table className="data-table attendance-table">
        <thead>
          <tr>
            <th scope="col">Personal</th>
            <th scope="col">Grupo</th>
            <th scope="col" className="is-time">Ingreso</th>
            <th scope="col" className="is-time">Salida</th>
            <th scope="col" className="is-time">Jornal</th>
            <th scope="col" className="is-time">H. S.</th>
            <th scope="col" className="col-status">Estado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const worked = hours.get(row.person.id)
            const late = worked?.lateMinutes || 0
            const overtime = worked?.overtimeMinutes || 0
            return (
              <tr key={row.person.id} className={STATUS_TONE[row.status]}>
                <th scope="row">
                  <button
                    type="button"
                    className="attendance-identity"
                    aria-label={`${row.person.name}. Ver detalle de asistencia`}
                    onClick={(event) => onOpen(row.person.id, event.currentTarget)}
                  >
                    <span className="attendance-identity__mark" aria-hidden="true">
                      {initialsOf(row.person.name)}
                    </span>
                    <span>
                      <strong>{row.person.name}</strong>
                      <small>{row.person.position || `Empleado ${row.person.hikvisionPersonId}`}</small>
                    </span>
                  </button>
                </th>
                <td><span className="chip">{GROUP_LABELS[row.person.group]}</span></td>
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
                <td className="is-time is-soft">
                  {worked && worked.jornalMinutes > 0
                    ? formatHours(worked.jornalMinutes)
                    : <span className="is-empty">—</span>}
                </td>
                <td className="is-time">
                  {overtime > 0
                    ? <strong className="attendance-overtime">{formatHours(overtime)}</strong>
                    : <span className="is-empty">—</span>}
                </td>
                <td className="col-status">
                  <span className={`attendance-state ${STATUS_TONE[row.status]}`}>
                    <span className="attendance-state__dot" aria-hidden="true" />
                    {STATUS_LABELS[row.status]}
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
