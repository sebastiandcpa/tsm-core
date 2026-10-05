import { AttendanceSelect } from './components/AttendanceSelect'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { deleteJson, getJson, postJson } from '../../shared/api/client'
import { useCan } from '../../shared/session'
import { ApiErrorNotice } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import type { DailyStatus } from './AttendanceVisuals'
import { ATTENDANCE_ISSUE_LABELS, GROUP_LABELS, GROUP_ORDER, type AttendanceGroup } from './types'
import { useAttendancePreference } from './useAttendancePreference'
import { Segmented } from './AttendanceViews'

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
interface BirthdayPerson { id: number; name: string; group: AttendanceGroup; birth_date: string }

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

/** `27/09` */
const shortDay = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`

function longDay(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  const label = new Date(year, month - 1, day).toLocaleDateString('es-PE', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export function AttendanceCalendar({ onOpenDay }: { onOpenDay?: (day: string) => void }) {
  const canManage = useCan('attendance.manage')
  const today = plantToday()
  const [year, setYear] = useAttendancePreference('calendar.year', () => Number(today.slice(0, 4)))
  const [month, setMonth] = useAttendancePreference('calendar.month', () => Number(today.slice(5, 7)) - 1)
  const [holidays, setHolidays] = useState<Holiday[] | null>(null)
  const [daily, setDaily] = useState<DailyStatus[]>([])
  const [activityError, setActivityError] = useState<Error | null>(null)
  const [activityLoading, setActivityLoading] = useState(false)
  const [group, setGroup] = useAttendancePreference('calendar.group', '')
  const [selectedRows, setSelectedRows] = useState<{ person_id: number; name: string; status: string; issues: string[] }[]>([])
  const [selected, setSelected] = useAttendancePreference('calendar.selected', today)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)
  const [view, setView] = useAttendancePreference<'activity' | 'birthdays'>('calendar.view', 'activity')
  const [people, setPeople] = useState<BirthdayPerson[]>([])

  const first = new Date(year, month, 1)
  const days = new Date(year, month + 1, 0).getDate()
  const from = key(year, month, 1)
  const to = key(year, month, days)
  const futureMonth = from > today

  useEffect(() => {
    if (selected < from || selected > to) {
      setSelected(key(year, month, Math.min(Number(selected.slice(8)) || 1, days)))
    }
  }, [selected, from, to, year, month, days, setSelected])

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
    if (futureMonth) { setDaily([]); setActivityError(null); setActivityLoading(false); return }
    let alive = true
    setActivityLoading(true); setActivityError(null)
    const params = new URLSearchParams({ from, to: until, group, page: '1', page_size: '1' })
    getJson<{ data: { daily?: DailyStatus[] } }>(`/api/v1/attendance/history?${params}`)
      .then(response => { if (alive) setDaily(response.data.daily || []) })
      .catch(reason => { if (alive) { setDaily([]); setActivityError(reason as Error) } })
      .finally(() => { if (alive) setActivityLoading(false) })
    return () => { alive = false }
  }, [from, until, reload, group, futureMonth])

  useEffect(() => {
    if (selected < from || selected > to) { setSelectedRows([]); return }
    if (selected > today) { setSelectedRows([]); return }
    let alive = true
    const params = new URLSearchParams({ from: selected, to: selected, group, page_size: '100' })
    getJson<{ data: { rows: { person_id: number; name: string; status: string; issues: string[] }[] } }>(`/api/v1/attendance/history?${params}`)
      .then(response => { if (alive) setSelectedRows(response.data.rows.filter(row => row.issues.length || row.status === 'NO_RECORD')) })
      .catch(() => { if (alive) setSelectedRows([]) })
    return () => { alive = false }
  }, [selected, from, to, group, reload, today])

  // El padrón trae la fecha de cumpleaños; sólo cuentan los activos.
  useEffect(() => {
    let alive = true
    getJson<{ data: unknown }>('/api/v1/attendance/people')
      .then(response => {
        if (!alive) return
        const list = Array.isArray(response.data) ? response.data as (BirthdayPerson & { active: boolean })[] : []
        setPeople(list.filter(person => person.active && person.birth_date))
      })
      .catch(() => { if (alive) setPeople([]) })
    return () => { alive = false }
  }, [])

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
    const filled = [
      ...Array.from({ length: blanks }, () => null),
      ...Array.from({ length: days }, (_, index) => key(year, month, index + 1)),
    ]
    // La última semana se completa: sin esto el fondo de la cuadrícula asoma
    // como un bloque gris después del último día.
    return [...filled, ...Array.from({ length: (7 - filled.length % 7) % 7 }, () => null)]
  }, [first, days, year, month])

  const monthHolidays = (holidays || []).filter(item => item.date >= from && item.date <= to)
  const selectedHoliday = holidayByDay.get(selected)
  const selectedActivity = activityByDay.get(selected)
  const selectedInMonth = selected >= from && selected <= to

  function go(step: number) {
    const moved = new Date(year, month + step, 1)
    setYear(moved.getFullYear())
    setMonth(moved.getMonth())
    setSelected(key(moved.getFullYear(), moved.getMonth(), Math.min(Number(selected.slice(8)) || 1, new Date(moved.getFullYear(), moved.getMonth() + 1, 0).getDate())))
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

  const activeDays = daily.filter(day => day.date >= from && day.date <= to && (day.with_marks ?? day.total) > 0).length
  const scheduledDays = daily.filter(day => day.date >= from && day.date <= to && day.total - day.unscheduled > 0).length
  const monthReview = daily
    .filter(day => day.date >= from && day.date <= to)
    .reduce((total, day) => total + (day.to_review ?? day.incomplete + day.no_record), 0)

  // Cumpleaños: de todo el personal activo, sin filtro de grupo ni categoría.
  // Un 29 de febrero se celebra el 28 cuando el año no es bisiesto.
  const birthdaysByDay = useMemo(() => {
    const byDay = new Map<string, BirthdayPerson[]>()
    const monthKey = String(month + 1).padStart(2, '0')
    for (const person of people) {
      const [, birthMonth, birthDay] = (person.birth_date || '').split('-')
      if (birthMonth !== monthKey) continue
      const day = Math.min(Number(birthDay), days)
      const iso = key(year, month, day)
      byDay.set(iso, [...(byDay.get(iso) || []), person])
    }
    for (const list of byDay.values()) list.sort((left, right) => left.name.localeCompare(right.name, 'es'))
    return byDay
  }, [people, year, month, days])
  const monthBirthdays = useMemo(
    () => Array.from(birthdaysByDay.entries()).sort(([left], [right]) => left.localeCompare(right))
      .flatMap(([iso, list]) => list.map(person => ({ iso, person }))),
    [birthdaysByDay],
  )
  const nextBirthday = useMemo(() => {
    const [thisYear] = today.split('-').map(Number)
    let best: { iso: string; person: BirthdayPerson } | null = null
    for (const person of people) {
      const [, birthMonth, birthDay] = (person.birth_date || '').split('-')
      if (!birthMonth) continue
      let iso = `${thisYear}-${birthMonth}-${birthDay}`
      if (iso < today) iso = `${thisYear + 1}-${birthMonth}-${birthDay}`
      if (!best || iso < best.iso) best = { iso, person }
    }
    return best
  }, [people, today])
  const selectedBirthdays = birthdaysByDay.get(selected) || []
  const birthdayView = view === 'birthdays'

  return <section className="workspace-panel attendance-register attendance-calendar-panel" aria-label="Calendario de asistencia">
    <h2 className="sr-only">Calendario de asistencia</h2>

    <header className="attendance-calendar__head">
      <div className="attendance-calendar__month">
        <button type="button" onClick={() => go(-1)} aria-label="Mes anterior"><Icon name="chevronLeft" size={16} /></button>
        <strong aria-live="polite">{monthLabel(year, month)}</strong>
        <button type="button" onClick={() => go(1)} aria-label="Mes siguiente"><Icon name="chevron" size={16} /></button>
        <button type="button" className="attendance-calendar__now" onClick={() => {
          setYear(Number(today.slice(0, 4))); setMonth(Number(today.slice(5, 7)) - 1); setSelected(today)
        }}>Hoy</button>
      </div>
      <Segmented label="Ver" value={view} onChange={setView} options={[
        { value: 'activity', label: 'Asistencia' },
        { value: 'birthdays', label: 'Cumpleaños', count: monthBirthdays.length },
      ]} />
    </header>

    <div className="attendance-calendar__meta">
      {birthdayView
        ? <p className="attendance-calendar__meta-text">
            <strong>{monthBirthdays.length}</strong> cumpleaños en {monthLabel(year, month).toLowerCase()}.
            {nextBirthday && <> Próximo: <strong>{nextBirthday.person.name}</strong>, {shortDay(nextBirthday.iso)}{nextBirthday.iso === today ? ' (hoy)' : ''}.</>}
            <span> Solo personal activo con fecha registrada en Personal.</span>
          </p>
        : <>
            {futureMonth && <p className="attendance-calendar__future-note" role="status">
              Este mes aún no ocurre. Las marcaciones aparecerán cuando lleguen sus fechas.
            </p>}
            <dl className="attendance-inline-figures" aria-label="Resumen del mes">
              <div><dt>Feriados</dt><dd>{monthHolidays.length}</dd></div>
              <div><dt>Días programados</dt><dd>{futureMonth ? '—' : scheduledDays}</dd></div>
              <div><dt>Con marcaciones</dt><dd>{futureMonth ? '—' : activeDays}</dd></div>
              <div className={monthReview > 0 ? 'is-attention' : undefined}><dt>Por revisar</dt><dd>{futureMonth ? '—' : monthReview}</dd></div>
            </dl>
            <label className="attendance-calendar__group">Grupo<AttendanceSelect label="Grupo" value={group} onChange={value => setGroup(value)}><option value="">Todos los grupos</option>{GROUP_ORDER.map(value => <option key={value} value={value}>{GROUP_LABELS[value]}</option>)}</AttendanceSelect></label>
          </>}
    </div>

    {error && <ApiErrorNotice error={error} />}
    {!birthdayView && activityError && <ApiErrorNotice error={activityError} retry={() => setReload(value => value + 1)} />}
    {notice && <p className="attendance-register__notice" role="status">{notice}</p>}

    <div className="attendance-calendar">
      <div className={`attendance-calendar__grid${birthdayView ? ' is-birthdays' : ''}`} role="grid" aria-label={`Días de ${monthLabel(year, month)}`} aria-busy={activityLoading}>
        {WEEKDAYS.map(day => <span key={day} className="attendance-calendar__weekday" role="columnheader">{day}</span>)}
        {cells.map((iso, index) => {
          if (!iso) return <span key={`blank-${index}`} className="attendance-calendar__blank" />
          const holiday = holidayByDay.get(iso)
          const activity = activityByDay.get(iso)
          const birthdays = birthdaysByDay.get(iso) || []
          const review = activity ? (activity.to_review ?? activity.incomplete + activity.no_record) : 0
          const sunday = weekIndex(new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8)))) === 6
          const classes = ['attendance-calendar__day']
          if (holiday) classes.push('is-holiday')
          if (sunday) classes.push('is-sunday')
          if (iso === today) classes.push('is-today')
          if (iso === selected) classes.push('is-selected')
          if (birthdays.length) classes.push('has-birthday')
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
                !birthdayView && activity ? `${activity.total} jornadas` : '',
                !birthdayView && review ? `${review} por revisar` : '',
                birthdays.length ? `cumpleaños de ${birthdays.map(person => person.name).join(', ')}` : '',
              ].filter(Boolean).join(', ')}
              onClick={() => { setSelected(iso); setName(holiday?.name || ''); setNotice('') }}
            >
              <span className="attendance-calendar__number">{Number(iso.slice(8))}</span>
              {holiday && <span className="attendance-calendar__holiday">{holiday.name}</span>}
              {birthdayView
                ? !!birthdays.length && <span className="attendance-calendar__birthdays">
                    {birthdays.slice(0, 2).map(person => <span key={person.id}>{person.name}</span>)}
                    {birthdays.length > 2 && <em>+{birthdays.length - 2} más</em>}
                  </span>
                : <>
                    {activity && <span className="attendance-calendar__counts">
                      {activity.with_marks ?? activity.total} con marcaciones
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
                  </>}
            </button>
          )
        })}
      </div>

      <aside className="attendance-calendar__detail" aria-label="Día seleccionado">
        <h3>{longDay(selected)}</h3>
        {!selectedInMonth && <p className="attendance-register__note">Pertenece a otro mes.</p>}
        {selectedHoliday
          ? <p className="attendance-calendar__badge">Feriado · {selectedHoliday.name}</p>
          : !birthdayView && <p className="attendance-register__note">Día laborable según el horario de cada grupo.</p>}

        {birthdayView ? <>
          <div className="attendance-calendar__people attendance-calendar__people--birthdays">
            <h4>Cumpleaños de este día <span>{selectedBirthdays.length}</span></h4>
            {selectedBirthdays.length
              ? <ul>{selectedBirthdays.map(person => <li key={person.id}><span>{person.name}</span><small>{GROUP_LABELS[person.group]}</small></li>)}</ul>
              : <p className="attendance-register__note">Nadie cumple años este día.</p>}
          </div>
          <div className="attendance-calendar__people attendance-calendar__people--month">
            <h4>En {monthLabel(year, month).split(' ')[0].toLowerCase()} <span>{monthBirthdays.length}</span></h4>
            {monthBirthdays.length
              ? <ol>{monthBirthdays.map(({ iso, person }) => <li key={person.id} className={iso === today ? 'is-today' : undefined}>
                  <button type="button" onClick={() => setSelected(iso)}>
                    <time dateTime={iso}>{Number(iso.slice(8))}</time>
                    <span>{person.name}<span className="attendance-calendar__birthday-date"> — <time dateTime={iso}>{new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long', timeZone: 'America/Lima' }).format(new Date(`${iso}T12:00:00-05:00`))}</time></span><small>{GROUP_LABELS[person.group]}</small></span>
                  </button>
                </li>)}</ol>
              : <p className="attendance-register__note">Nadie del personal activo cumple años este mes.</p>}
          </div>
        </> : <>
          {selectedActivity
            ? <dl className="attendance-calendar__figures">
                <div><dt>Jornadas</dt><dd>{selectedActivity.total}</dd></div>
                <div className="is-complete"><dt>Completas</dt><dd>{selectedActivity.complete}</dd></div>
                <div className={(selectedActivity.to_review ?? selectedActivity.incomplete + selectedActivity.no_record) ? 'is-review' : undefined}><dt>Por revisar</dt><dd>{selectedActivity.to_review ?? selectedActivity.incomplete + selectedActivity.no_record}</dd></div>
                <div className={selectedActivity.no_record ? 'is-review' : undefined}><dt>Sin registro</dt><dd>{selectedActivity.no_record}</dd></div>
              </dl>
            : <p className="attendance-register__note">{selected > today ? 'Esta fecha aún no llega; todavía no hay marcaciones.' : activityLoading ? 'Cargando actividad del día…' : activityError ? 'No se pudo consultar la actividad de este día.' : 'Sin jornadas registradas para este día.'}</p>}
          {!!selectedBirthdays.length && <p className="attendance-calendar__birthday-note">Cumpleaños: {selectedBirthdays.map(person => person.name).join(', ')}</p>}
          {!!selectedRows.length && <div className="attendance-calendar__people">
            <h4>Por revisar <span>{selectedRows.length}</span></h4>
            <ul>{selectedRows.map(row => <li key={row.person_id}>
              <span>{row.name}</span>
              <small>{row.status === 'NO_RECORD' && !row.issues.length
                ? ATTENDANCE_ISSUE_LABELS.NO_RECORD
                : row.issues.map(issue => ATTENDANCE_ISSUE_LABELS[issue] || issue).join(' · ')}</small>
            </li>)}</ul>
            {onOpenDay && <button type="button" className="button button--secondary" onClick={() => onOpenDay(selected)}>Ver en Incidencias</button>}
          </div>}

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
        </>}
      </aside>
    </div>

    <p className="attendance-register__note attendance-calendar__legend">
      <span className="is-holiday" aria-hidden="true" />Feriado
      <span className="is-sunday" aria-hidden="true" />Domingo
      <span className="is-today" aria-hidden="true" />Hoy
      <span className="is-birthday" aria-hidden="true" />Cumpleaños
      {' · '}{birthdayView ? 'Elige un día para ver quién cumple años.' : `Elige un día para ver quién queda por revisar${canManage ? ' o para marcarlo como feriado' : ''}. Los domingos no necesitan marcarse.`}
    </p>
  </section>
}
