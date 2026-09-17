import { initialsOf } from '../../../shared/ui/identity'
import { formatTime } from '../presence'
import { GROUP_LABELS, STATUS_LABELS, type PresenceRow, type PresenceStatus } from '../types'

const STATUS_CLASS: Record<PresenceStatus, string> = {
  IN_PLANT: 'is-in',
  LEFT: 'is-out',
  NO_RECORD: 'is-none',
}

const EMPTY_COPY: Record<PresenceStatus, string> = {
  IN_PLANT: 'Nadie dentro de planta en este momento.',
  LEFT: 'Nadie se ha retirado todavía.',
  NO_RECORD: 'Todo el personal ya registró su ingreso.',
}

function TimeCell({ label, value, kind }: { label: string; value: string | null; kind: 'in' | 'out' }) {
  return (
    <span className={`att-time att-time--${kind}${value ? '' : ' is-empty'}`}>
      <span className="att-time__label">{label}</span>
      <span className="att-time__value">
        {value ? formatTime(value) : <span aria-label="sin marcación">—</span>}
      </span>
    </span>
  )
}

/**
 * Una zona de estado: lista vertical compacta. Cada persona muestra siempre
 * Ingreso y Salida; la salida queda vacía mientras la persona siga dentro.
 */
export function PresenceLane({
  status, rows, freshIds, onOpen, single, filtered,
}: {
  status: PresenceStatus
  rows: PresenceRow[]
  freshIds: Set<number>
  onOpen: (personId: number, trigger: HTMLElement) => void
  single: boolean
  /** Con filtros activos el vacío no dice nada del día, sólo de la búsqueda. */
  filtered: boolean
}) {
  const headingId = `att-lane-${status}`
  return (
    <section className={`att-lane ${STATUS_CLASS[status]}`} aria-labelledby={headingId}>
      <header className="att-lane__head">
        <span className="att-lane__dot" aria-hidden="true" />
        <h2 id={headingId}>{STATUS_LABELS[status]}</h2>
        <span className="att-lane__count" aria-label={`${rows.length} personas`}>{rows.length}</span>
      </header>

      {rows.length === 0
        ? <p className="att-lane__empty">{filtered ? 'Nadie en este estado con los filtros actuales.' : EMPTY_COPY[status]}</p>
        : (
          <ul className={`att-lane__list${single ? ' is-wide' : ''}`}>
            {rows.map((row) => (
              <li key={row.person.id} className={freshIds.has(row.person.id) ? 'is-fresh' : undefined}>
                <button
                  type="button"
                  className="att-person"
                  onClick={(event) => onOpen(row.person.id, event.currentTarget)}
                  aria-label={`${row.person.name}, ${GROUP_LABELS[row.person.group]}. Ver detalle`}
                >
                  <span className="att-avatar" aria-hidden="true">{initialsOf(row.person.name)}</span>
                  <span className="att-person__id">
                    <strong>{row.person.name}</strong>
                    {/* Las marcaciones intermedias viven en el detalle: la fila
                        muestra sólo el ingreso inicial y la salida final. */}
                    <small><span className="att-person__group">{GROUP_LABELS[row.person.group]}</span></small>
                  </span>
                  <TimeCell label="Ingreso" value={row.firstIn} kind="in" />
                  <TimeCell label="Salida" value={row.lastOut} kind="out" />
                </button>
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}
