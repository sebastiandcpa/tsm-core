import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { deleteJson, getJson, postJson } from '../../shared/api/client'
import { useCan } from '../../shared/session'
import { ApiErrorNotice } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import type { DailyStatus } from './AttendanceVisuals'
import { GROUP_LABELS, GROUP_ORDER } from './types'
import { useAttendancePreference } from './useAttendancePreference'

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
    if (from > today) { setDaily([]); setActivityError(null); return }
    let alive = true
    setActivityLoading(true); setActivityError(null)
    const params = new URLSearchParams({ from, to: until, group, page: '1', page_size: '1' })
    getJson<{ data: { daily?: DailyStatus[] } }>(`/api/v1/attendance/history?${params}`)
      .then(response => { if (alive) setDaily(response.data.daily || []) })
      .catch(reason => { if (alive) { setDaily([]); setActivityError(reason as Error) } })
      .finally(() => { if (alive) setActivityLoading(false) })
    return () => { alive = false }
  }, [from, until, today, reload, group])

  useEffect(() => {
    if (selected > today) { setSelectedRows([]); return }
    let alive = true
    const params = new URLSearchParams({ from: selected, to: selected, group, page_size: '100' })
    getJson<{ data: { rows: { person_id: number; name: string; status: string; issues: string[] }[] } }>(`/api/v1/attendance/history?${params}`)
      .then(response => { if (alive) setSelectedRows(response.data.rows.filter(row => row.issues.length || row.status === 'NO_RECORD')) })
      .catch(() => { if (alive) setSelectedRows([]) })
    return () => { alive = false }
  }, [selected, group, reload, today])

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

  const activeDays = daily.filter(day => day.date >= from && day.date <= to && (day.with_marks ?? day.total) > 0).length
  const scheduledDays = daily.filter(day => day.date >= from && day.date <= to && day.total - day.unscheduled > 0).length
  const monthReview = daily
    .filter(day => day.date >= from && day.date <= to)
    .reduce((total, day) => total + (day.to_review ?? day.incomplete + day.no_record), 0)

  return <section className="workspace-panel attendance-register attendance-calendar-panel" aria-label="Calendario de asistencia">
    <h2 className="sr-only">Calendario de asistencia</h2>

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
        <span><strong>{scheduledDays}</strong> {scheduledDays === 1 ? 'día programado' : 'días programados'}</span>
        <span><strong>{activeDays}</strong> {activeDays === 1 ? 'día con marcaciones' : 'días con marcaciones'}</span>
        <span className={monthReview > 0 ? 'is-review' : undefined}><strong>{monthReview}</strong> por revisar</span>
      </p>
    </div>
    <div className="attendance-register__filters"><label>Grupo<select value={group} onChange={event => setGroup(event.target.value)}><option value="">Todos los grupos</option>{GROUP_ORDER.map(value => <option key={value} value={value}>{GROUP_LABELS[value]}</option>)}</select></label></div>

    <p className="attendance-register__note">
      Feriados del calendario laboral y actividad de cada día. Los domingos ya no tienen jornada
      programada por regla, así que no hace falta marcarlos.
      {canManage ? ' Elige un día para marcarlo o quitarlo.' : ' La edición corresponde al administrador del sistema.'}
    </p>

    {error && <ApiErrorNotice error={error} />}
    {activityError && <ApiErrorNotice error={activityError} retry={() => setReload(value => value + 1)} />}
    {activityLoading && <p className="attendance-register__note" role="status">Cargando actividad del mes…</p>}
    {notice && <p className="attendance-register__note" role="status">{notice}</p>}

    <div className="attendance-calendar">
      <div className="attendance-calendar__grid" role="grid" aria-label={`Días de ${monthLabel(year, month)}`}>
        {WEEKDAYS.map(day => <span key={day} className="attendance-calendar__weekday" role="columnheader">{day}</span>)}
        {cells.map((iso, index) => {
          if (!iso) return <span key={`blank-${index}`} className="attendance-calendar__blank" />
          const holiday = holidayByDay.get(iso)
          const activity = activityByDay.get(iso)
          const review = activity ? (activity.to_review ?? activity.incomplete + activity.no_record) : 0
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
              <div className={(selectedActivity.to_review ?? selectedActivity.incomplete + selectedActivity.no_record) ? 'is-review' : undefined}><dt>Por revisar</dt><dd>{selectedActivity.to_review ?? selectedActivity.incomplete + selectedActivity.no_record}</dd></div>
              <div className={selectedActivity.no_record ? 'is-review' : undefined}><dt>Sin registro</dt><dd>{selectedActivity.no_record}</dd></div>
            </dl>
          : <p className="attendance-register__note">{activityLoading ? 'Cargando actividad del día…' : activityError ? 'No se pudo consultar la actividad de este día.' : 'Sin jornadas registradas para este día.'}</p>}
        {!!selectedRows.length && <div><h4>Personas por revisar</h4><ul>{selectedRows.map(row => <li key={row.person_id}>{row.name} · {row.status === 'NO_RECORD' ? 'Sin registro' : row.issues.join(', ')}</li>)}</ul>{onOpenDay && <button type="button" className="button button--secondary" onClick={() => onOpenDay(selected)}>Ver incidencias del día</button>}</div>}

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
