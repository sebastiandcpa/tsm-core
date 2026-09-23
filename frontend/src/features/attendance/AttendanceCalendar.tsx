import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { deleteJson, getJson, postJson } from '../../shared/api/client'
import { useCan } from '../../shared/session'
import { ApiErrorNotice } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import { AttendanceHeading } from './AttendanceGlyph'
import type { DailyStatus } from './AttendanceVisuals'

/**
 * Calendario del mes: feriados y actividad de cada día.
 *
 * Es la vista que pide el trabajo de RR. HH.: qué días no se trabaja, qué días
 * quedaron con jornadas por revisar, y marcar un feriado donde corresponde. Las
 * mismas fechas se ven en el histórico como filas; aquí se ven como mes, que es
 * como se piensa un calendario laboral.
 *
 * El feriado que se marca aquí es el que usan los reportes para separar el
 * trabajo en día no laborable. Los domingos no hacen falta: ya no tienen
 * jornada programada por regla.
 */

interface Holiday { date: string; name: string }

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

/** Hoy en hora de planta, como `AAAA-MM-DD`. */
const plantToday = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())

const key = (year: number, month: number, day: number) =>
  `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`

/** Lunes = 0. `getDay()` cuenta desde el domingo y aquí la semana empieza el lunes. */
const weekIndex = (date: Date) => (date.getDay() + 6) % 7

function monthLabel(year: number, month: number): string {
  const label = new Date(year, month, 1).toLocaleDateString('es-PE', { month: 'long', year: 'numeric' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

function longDay(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  const label = new Date(year, month - 1, day).toLocaleDateString('es-PE', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export function AttendanceCalendar() {
  const canManage = useCan('attendance.manage')
  const today = plantToday()
  const [year, setYear] = useState(() => Number(today.slice(0, 4)))
  const [month, setMonth] = useState(() => Number(today.slice(5, 7)) - 1)
  const [holidays, setHolidays] = useState<Holiday[] | null>(null)
  const [daily, setDaily] = useState<DailyStatus[]>([])
  const [selected, setSelected] = useState(today)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)

  const first = new Date(year, month, 1)
  const days = new Date(year, month + 1, 0).getDate()
  const from = key(year, month, 1)
  const to = key(year, month, days)

  useEffect(() => {
    let alive = true
    getJson<{ data: Holiday[] }>('/api/v1/attendance/report/holidays')
      .then(response => { if (alive) setHolidays(response.data) })
      .catch(reason => { if (alive) { setHolidays([]); setError(reason as Error) } })
    return () => { alive = false }
  }, [reload])

  // La actividad sólo existe hasta hoy: un mes futuro se dibuja con sus
  // feriados y sin cifras, en vez de pedir al servidor un rango imposible.
  const until = to > today ? today : to
  useEffect(() => {
    if (from > today) { setDaily([]); return }
    let alive = true
    const params = new URLSearchParams({ from, to: until, page: '1', page_size: '1' })
    getJson<{ data: { daily?: DailyStatus[] } }>(`/api/v1/attendance/history?${params}`)
      .then(response => { if (alive) setDaily(response.data.daily || []) })
      .catch(() => { if (alive) setDaily([]) })
    return () => { alive = false }
  }, [from, until, today, reload])

  const holidayByDay = useMemo(
    () => new Map((holidays || []).map(item => [item.date, item])),
    [holidays],
  )
  const activityByDay = useMemo(
    () => new Map(daily.map(item => [item.date, item])),
    [daily],
  )

  const cells = useMemo(() => {
    const blanks = weekIndex(first)
    return [
      ...Array.from({ length: blanks }, () => null),
      ...Array.from({ length: days }, (_, index) => key(year, month, index + 1)),
    ]
  }, [first, days, year, month])

  const monthHolidays = (holidays || []).filter(item => item.date >= from && item.date <= to)
  const selectedHoliday = holidayByDay.get(selected)
  const selectedActivity = activityByDay.get(selected)
  const selectedInMonth = selected >= from && selected <= to

  function go(step: number) {
    const moved = new Date(year, month + step, 1)
    setYear(moved.getFullYear())
    setMonth(moved.getMonth())
    setNotice('')
  }

  async function saveHoliday(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError(null); setNotice('')
    try {
      await postJson('/api/v1/attendance/report/holidays', { date: selected, name: name.trim() })
      setName(''); setNotice(`${longDay(selected)} queda como feriado.`); setReload(value => value + 1)
    } catch (reason) { setError(reason as Error) } finally { setBusy(false) }
  }

  async function removeHoliday() {
    setBusy(true); setError(null); setNotice('')
    try {
      await deleteJson(`/api/v1/attendance/report/holidays/${selected}`)
      setNotice(`${longDay(selected)} vuelve a contarse como día normal.`); setReload(value => value + 1)
    } catch (reason) { setError(reason as Error) } finally { setBusy(false) }
  }

  const activeDays = daily.filter(day => day.date >= from && day.date <= to && day.total > 0).length
  const monthReview = daily
    .filter(day => day.date >= from && day.date <= to)
    .reduce((total, day) => total + day.incomplete + day.no_record, 0)

  return <section className="workspace-panel attendance-register attendance-calendar-panel" aria-label="Calendario de asistencia">
    <header className="panel-header attendance-register__head">
      <AttendanceHeading glyph="calendario" tone="alt">Calendario</AttendanceHeading>
    </header>

    {/* La banda del mes: aquí el color sí manda, porque es la pieza que ordena
        toda la vista y la que se busca primero al entrar. */}
    <div className="attendance-calendar__band">
      <div className="attendance-calendar__month">
        <button type="button" onClick={() => go(-1)} aria-label="Mes anterior"><Icon name="chevronLeft" size={16} /></button>
        <strong aria-live="polite">{monthLabel(year, month)}</strong>
        <button type="button" onClick={() => go(1)} aria-label="Mes siguiente"><Icon name="chevron" size={16} /></button>
        <button type="button" className="attendance-calendar__now" onClick={() => {
          setYear(Number(today.slice(0, 4))); setMonth(Number(today.slice(5, 7)) - 1); setSelected(today)
        }}>Hoy</button>
      </div>
      <p className="attendance-calendar__summary">
        <span><strong>{monthHolidays.length}</strong> {monthHolidays.length === 1 ? 'feriado' : 'feriados'}</span>
        <span><strong>{activeDays}</strong> {activeDays === 1 ? 'día con marcaciones' : 'días con marcaciones'}</span>
        <span className={monthReview > 0 ? 'is-review' : undefined}><strong>{monthReview}</strong> por revisar</span>
      </p>
    </div>

    <p className="attendance-register__note">
      Feriados del calendario laboral y actividad de cada día. Los domingos ya no tienen jornada
      programada por regla, así que no hace falta marcarlos.
      {canManage ? ' Elige un día para marcarlo o quitarlo.' : ' La edición corresponde al administrador del sistema.'}
    </p>

    {error && <ApiErrorNotice error={error} />}
    {notice && <p className="attendance-register__note" role="status">{notice}</p>}

    <div className="attendance-calendar">
      <div className="attendance-calendar__grid" role="grid" aria-label={`Días de ${monthLabel(year, month)}`}>
        {WEEKDAYS.map(day => <span key={day} className="attendance-calendar__weekday" role="columnheader">{day}</span>)}
        {cells.map((iso, index) => {
          if (!iso) return <span key={`blank-${index}`} className="attendance-calendar__blank" />
          const holiday = holidayByDay.get(iso)
          const activity = activityByDay.get(iso)
          const review = activity ? activity.incomplete + activity.no_record : 0
          const sunday = weekIndex(new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8)))) === 6
          const classes = ['attendance-calendar__day']
          if (holiday) classes.push('is-holiday')
          if (sunday) classes.push('is-sunday')
          if (iso === today) classes.push('is-today')
          if (iso === selected) classes.push('is-selected')
          return (
            <button
              key={iso}
              type="button"
              role="gridcell"
              className={classes.join(' ')}
              aria-pressed={iso === selected}
              aria-label={[
                longDay(iso),
                holiday ? `feriado: ${holiday.name}` : '',
                activity ? `${activity.total} jornadas` : '',
                review ? `${review} por revisar` : '',
              ].filter(Boolean).join(', ')}
              onClick={() => { setSelected(iso); setName(holiday?.name || ''); setNotice('') }}
            >
              <span className="attendance-calendar__number">{Number(iso.slice(8))}</span>
              {holiday && <span className="attendance-calendar__holiday">{holiday.name}</span>}
              {activity && <span className="attendance-calendar__counts">
                {activity.total} jornadas
                {review > 0 && <em>{review} por revisar</em>}
              </span>}
              {/* La proporción del día de un vistazo. Repite lo que ya dice el
                  texto de arriba, así que va oculta a la lectura asistida. */}
              {activity && activity.total > 0 && (
                <span className="attendance-calendar__meter" aria-hidden="true">
                  {activity.complete > 0 && <span className="is-complete" style={{ flexGrow: activity.complete }} />}
                  {review > 0 && <span className="is-review" style={{ flexGrow: review }} />}
                  {activity.total - activity.complete - review > 0 && (
                    <span className="is-rest" style={{ flexGrow: activity.total - activity.complete - review }} />
                  )}
                </span>
              )}
            </button>
          )
        })}
      </div>

      <aside className="attendance-calendar__detail" aria-label="Día seleccionado">
        <h3>{longDay(selected)}</h3>
        {!selectedInMonth && <p className="attendance-register__note">Pertenece a otro mes.</p>}
        {selectedHoliday
          ? <p className="attendance-calendar__badge">Feriado · {selectedHoliday.name}</p>
          : <p className="attendance-register__note">Día laborable según el horario de cada grupo.</p>}

        {selectedActivity
          ? <dl className="attendance-calendar__figures">
              <div><dt>Jornadas</dt><dd>{selectedActivity.total}</dd></div>
              <div className="is-complete"><dt>Completas</dt><dd>{selectedActivity.complete}</dd></div>
              <div className={selectedActivity.incomplete ? 'is-review' : undefined}><dt>Incompletas</dt><dd>{selectedActivity.incomplete}</dd></div>
              <div className={selectedActivity.no_record ? 'is-review' : undefined}><dt>Sin registro</dt><dd>{selectedActivity.no_record}</dd></div>
            </dl>
          : <p className="attendance-register__note">Sin jornadas registradas para este día.</p>}

        {canManage && selectedInMonth && (selectedHoliday
          ? <button type="button" className="button button--secondary" disabled={busy} onClick={() => void removeHoliday()}>
              {busy ? 'Guardando…' : 'Quitar feriado'}
            </button>
          : <form className="attendance-calendar__form" onSubmit={saveHoliday}>
              <label>Nombre del feriado
                <input required maxLength={120} value={name} placeholder="Ej.: Santa Rosa de Lima"
                  onChange={event => setName(event.target.value)} />
              </label>
              <button className="button button--secondary" disabled={busy}>{busy ? 'Guardando…' : 'Marcar feriado'}</button>
            </form>)}
      </aside>
    </div>

    <p className="attendance-register__note attendance-calendar__legend">
      <span className="is-holiday" aria-hidden="true" />Feriado
      <span className="is-sunday" aria-hidden="true" />Domingo
      <span className="is-today" aria-hidden="true" />Hoy
      {' · '}{monthHolidays.length === 1 ? '1 feriado este mes' : `${monthHolidays.length} feriados este mes`}
    </p>
  </section>
}
