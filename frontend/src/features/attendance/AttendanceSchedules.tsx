import { AttendanceSelect } from './components/AttendanceSelect'
import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { deleteJson, patchJson, postJson } from '../../shared/api/client'
import { useCan } from '../../shared/session'
import { ApiErrorNotice, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import { RowActionMenu } from '../../shared/ui/RowActionMenu'
import { Modal } from '../../shared/ui/Modal'
import { StateTag } from './AttendanceVisuals'
import { useResource } from './AttendanceViews'
import { formatHours } from './workday'

/** Un horario del catálogo, como lo publica `/api/v1/attendance/schedules`. */
export interface ScheduleDay {
  /** 0 = lunes … 6 = domingo. */
  weekday: number
  start: string
  end: string
  break_start: string | null
  break_end: string | null
  jornal_minutes: number
  crosses_midnight: boolean
}

export interface Schedule {
  id: number
  name: string
  default_scope: 'PLANT' | 'OFFICE' | null
  active: boolean
  summary: string
  assigned_people: number
  potentially_affected?: number
  days: ScheduleDay[]
}

const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const SCOPE_LABELS = { PLANT: 'Habitual de planta', OFFICE: 'Habitual de oficina' }
const plantToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

interface DraftDay {
  works: boolean
  start: string
  end: string
  hasBreak: boolean
  breakStart: string
  breakEnd: string
}

interface Draft {
  id: number | null
  name: string
  active: boolean
  defaultScope: Schedule['default_scope']
  days: DraftDay[]
}

const minutesOf = (value: string) => {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

/**
 * Jornal que calculará el servidor si no se indica otro: la franja menos el
 * refrigerio. Se muestra en el formulario para que un error de tipeo —una
 * salida a las 6:30 en vez de 18:30— se vea antes de guardar.
 */
function draftJornal(day: DraftDay): number | null {
  if (!day.start || !day.end || day.start === day.end) return null
  const span = (minutesOf(day.end) - minutesOf(day.start) + 1440) % 1440
  const rest = day.hasBreak && day.breakStart && day.breakEnd
    ? (minutesOf(day.breakEnd) - minutesOf(day.breakStart) + 1440) % 1440
    : 0
  return Math.max(0, span - rest)
}

function emptyDraft(): Draft {
  return {
    id: null, name: '', active: true, defaultScope: null,
    days: WEEKDAYS.map((_, weekday) => ({
      works: weekday < 5, start: '08:00', end: '17:00',
      hasBreak: true, breakStart: '12:00', breakEnd: '13:00',
    })),
  }
}

function toDraft(schedule: Schedule): Draft {
  const base = emptyDraft()
  return {
    id: schedule.id,
    name: schedule.name,
    active: schedule.active,
    defaultScope: schedule.default_scope,
    days: base.days.map((fallback, weekday) => {
      const day = schedule.days.find(item => item.weekday === weekday)
      return day ? {
        works: true, start: day.start, end: day.end,
        hasBreak: day.break_start !== null,
        breakStart: day.break_start ?? fallback.breakStart,
        breakEnd: day.break_end ?? fallback.breakEnd,
      } : { ...fallback, works: false }
    }),
  }
}

/**
 * Catálogo de horarios: los habituales de planta y oficina, los turnos
 * nocturnos y las excepciones de cada persona (quien entra a las 8:00, quien
 * viene el sábado sólo por la mañana). Se asignan por persona en Personal.
 */
/** Suma minutos a una hora `HH:MM`, dando la vuelta al día. */
function shiftTime(value: string, minutes: number): string {
  const [hours, mins] = (value || '00:00').split(':').map(Number)
  const total = (((hours * 60 + mins + minutes) % 1440) + 1440) % 1440
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/**
 * Hora con rueda calmada. El selector nativo del navegador saltaba varias
 * horas con un solo giro; aquí la rueda sólo actúa con el campo seleccionado
 * y cada paso mueve una hora (mitad izquierda) o cinco minutos (mitad
 * derecha). Escribir la hora sigue funcionando igual.
 */
function TimeField({ value, onValue, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & { value: string; onValue: (value: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const latest = useRef({ value, onValue })
  latest.current = { value, onValue }
  useEffect(() => {
    const input = ref.current
    if (!input) return
    let accumulated = 0
    function onWheel(event: WheelEvent) {
      if (!input || input.disabled || document.activeElement !== input) return
      event.preventDefault()
      accumulated += event.deltaY
      if (Math.abs(accumulated) < 60) return
      const direction = accumulated > 0 ? -1 : 1
      accumulated = 0
      const rect = input.getBoundingClientRect()
      const onHours = event.clientX - rect.left < rect.width / 2
      latest.current.onValue(shiftTime(latest.current.value, direction * (onHours ? 60 : 5)))
    }
    input.addEventListener('wheel', onWheel, { passive: false })
    return () => input.removeEventListener('wheel', onWheel)
  }, [])
  return <input ref={ref} type="time" step={300} value={value} onChange={event => onValue(event.target.value)} {...rest} />
}

export function AttendanceSchedules() {
  const { data, loading, error, refresh } = useResource<Schedule[]>('/api/v1/attendance/schedules')
  const canManage = useCan('attendance.manage')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const [effectiveOn, setEffectiveOn] = useState(plantToday)
  const [historicalCorrection, setHistoricalCorrection] = useState(false)
  const trigger = useRef<HTMLElement | null>(null)
  const currentSchedule = draft?.id ? data?.find(item => item.id === draft.id) : null
  const recalculatedDates = effectiveOn <= plantToday()
    ? Math.floor((Date.parse(`${plantToday()}T12:00:00Z`) - Date.parse(`${effectiveOn}T12:00:00Z`)) / 86_400_000) + 1
    : 0

  const open = (next: Draft, element: HTMLElement) => {
    trigger.current = element
    setDraft(next); setSaveError(null); setNotice(''); setEffectiveOn(plantToday()); setHistoricalCorrection(false)
  }
  const setDay = (weekday: number, patch: Partial<DraftDay>) => setDraft(current => current && {
    ...current, days: current.days.map((day, index) => index === weekday ? { ...day, ...patch } : day),
  })
  /** Al marcar un día nuevo se copia la franja del día trabajado anterior. */
  const toggleDay = (weekday: number, works: boolean) => {
    if (!draft) return
    const previous = draft.days.slice(0, weekday).reverse().find(day => day.works)
    setDay(weekday, works && previous ? { ...previous, works } : { works })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!draft) return
    setSaving(true); setSaveError(null)
    const body = {
      name: draft.name,
      active: draft.active,
      effective_on: effectiveOn,
      historical_correction: historicalCorrection,
      days: draft.days.flatMap((day, weekday) => day.works ? [{
        weekday, start: day.start, end: day.end,
        break_start: day.hasBreak ? day.breakStart : null,
        break_end: day.hasBreak ? day.breakEnd : null,
      }] : []),
    }
    try {
      if (draft.id) await patchJson(`/api/v1/attendance/schedules/${draft.id}`, body)
      else await postJson('/api/v1/attendance/schedules', body)
      setNotice(`Horario «${draft.name}» guardado desde el ${effectiveOn.split('-').reverse().join('/')}. Las jornadas anteriores conservan su regla.`)
      setDraft(null); refresh()
    } catch (reason) { setSaveError(reason as Error) } finally { setSaving(false) }
  }

  async function remove() {
    if (!draft?.id) return
    setSaving(true); setSaveError(null)
    try {
      await deleteJson(`/api/v1/attendance/schedules/${draft.id}`)
      setNotice(`Horario «${draft.name}» eliminado.`)
      setDraft(null); refresh()
    } catch (reason) { setSaveError(reason as Error) } finally { setSaving(false) }
  }

  return <section className="workspace-panel attendance-register" aria-label="Horarios de trabajo">
    <h2 className="sr-only">Horarios de trabajo</h2>
    <div className="attendance-register__intro">
      <p className="attendance-register__lead">Sin horario asignado rige el habitual del grupo. Los especiales —turno noche, otra hora de ingreso— se asignan por persona en Personal.</p>
      {canManage && <button className="button button--primary" onClick={event => open(emptyDraft(), event.currentTarget)}><Icon name="clock" size={15} />Nuevo horario</button>}
    </div>
    {notice && <p role="status" className="attendance-register__note">{notice}</p>}
    {error && <ApiErrorNotice error={error} retry={refresh} />}
    {loading && <SkeletonTable rows={4} />}
    {!loading && data && !data.length && <EmptyState title="Sin horarios registrados" message="Se aplican los horarios habituales de planta y oficina." />}
    {!!data?.length && <div className="data-table-scroll" role="region" aria-label="Lista de horarios" tabIndex={0}>
      <table className={`data-table attendance-data-table attendance-data-table--schedules${canManage ? ' attendance-data-table--with-actions' : ''}`}>
        <colgroup><col className="att-col-person" /><col className="att-col-schedule-days" /><col className="att-col-hours" /><col className="att-col-people-status" />{canManage && <col className="att-col-action" />}</colgroup>
        <thead><tr><th>Horario</th><th>Días y horas</th><th className="is-number">Personas asignadas</th><th>Estado</th>{canManage && <th>Acciones</th>}</tr></thead>
        <tbody>{data.map(schedule => <tr key={schedule.id}>
          <td className="attendance-person-name">{schedule.name}<small className="attendance-register__secondary">{schedule.default_scope ? SCOPE_LABELS[schedule.default_scope] : 'Asignado por persona'}</small></td>
          <td>{schedule.summary}{schedule.days.some(day => day.crosses_midnight) && <small className="attendance-register__secondary">Termina al día siguiente</small>}</td>
          <td className="is-number">{schedule.default_scope ? '—' : schedule.assigned_people}</td>
          <td><StateTag tone={schedule.active ? 'green' : 'neutral'}>{schedule.active ? 'Activo' : 'Inactivo'}</StateTag></td>
          {canManage && <td className="row-actions"><RowActionMenu label={schedule.name}><button className="button button--secondary" aria-label={`Editar ${schedule.name}`} onClick={event => open(toDraft(schedule), event.currentTarget)}><Icon name="edit" size={14} />Editar<span className="sr-only"> {schedule.name}</span></button></RowActionMenu></td>}
        </tr>)}</tbody>
      </table>
    </div>}
    {draft && <Modal onClose={() => setDraft(null)} returnFocus={trigger.current} busy={saving} labelledBy="attendance-schedule-editor-title" dialogClassName="attendance-editor-dialog attendance-editor-dialog--schedule">
      <header className="workspace-modal__header"><h2 id="attendance-schedule-editor-title">{draft.id ? `Editar ${draft.name}` : 'Nuevo horario'}</h2><button type="button" className="attendance-editor-dialog__close" aria-label="Cerrar formulario" disabled={saving} onClick={() => setDraft(null)}><Icon name="close" size={16} /></button></header>
      <div className="workspace-modal__body">
        <form className="attendance-person-form" onSubmit={save} aria-label="Datos del horario">
          <div className="attendance-register__filters">
            <label>Nombre<input required maxLength={80} value={draft.name} placeholder="Ej. Planta 08:00–17:00" onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
            {!draft.defaultScope && <label>Estado<AttendanceSelect label="Estado" value={String(draft.active)} onChange={value => setDraft({ ...draft, active: value === 'true' })}><option value="true">Activo</option><option value="false">Inactivo</option></AttendanceSelect></label>}
          </div>
          {draft.defaultScope && <p className="attendance-register__note">Es el {SCOPE_LABELS[draft.defaultScope].toLowerCase()}: rige a todo el grupo sin horario propio. Las jornadas anteriores a la fecha de vigencia conservan su regla.</p>}
          {draft.id && <div className="attendance-register__filters"><label>Vigente desde<input type="date" required min={historicalCorrection ? undefined : plantToday()} value={effectiveOn} onChange={event => setEffectiveOn(event.target.value)} /></label><label className="attendance-timesheet__toggle"><input type="checkbox" checked={historicalCorrection} onChange={event => setHistoricalCorrection(event.target.checked)} />Corregir un periodo anterior</label></div>}
          {draft.id && currentSchedule && <p className="attendance-register__note">Antes de guardar: hasta {currentSchedule.potentially_affected ?? currentSchedule.assigned_people} personas pueden usar este horario. {recalculatedDates > 0 ? `Se ${recalculatedDates === 1 ? 'recalculará 1 fecha' : `recalcularán ${recalculatedDates} fechas`} desde el ${effectiveOn.split('-').reverse().join('/')} hasta hoy; las anteriores conservan su regla.` : `Entrará en vigor el ${effectiveOn.split('-').reverse().join('/')}; no recalcula fechas anteriores.`} Las asignaciones personales pueden reducir el alcance real.</p>}
          {draft.id && historicalCorrection && <p className="attendance-register__note">La corrección recalcula jornadas desde la fecha indicada. El sistema impide cambios que afecten tareos aprobados o cerrados.</p>}
          <table className="attendance-schedule-days">
            <thead><tr><th>Día</th><th>Horario</th><th>Refrigerio</th><th className="is-number">Jornal</th></tr></thead>
            <tbody>{draft.days.map((day, weekday) => {
              const jornal = day.works ? draftJornal(day) : null
              const overnight = day.works && !!day.end && !!day.start && day.end <= day.start
              return <tr key={weekday} className={day.works ? undefined : 'is-off'}>
                <th scope="row"><label className="attendance-schedule-days__day"><input type="checkbox" checked={day.works} onChange={event => toggleDay(weekday, event.target.checked)} />{WEEKDAYS[weekday]}</label></th>
                <td>{day.works
                  ? <span className="attendance-time-range">
                    <TimeField aria-label={`Entrada del ${WEEKDAYS[weekday]}`} required value={day.start} onValue={value => setDay(weekday, { start: value })} />
                    <span className="attendance-time-range__to" aria-hidden="true">a</span>
                    <TimeField aria-label={`Salida del ${WEEKDAYS[weekday]}`} required value={day.end} onValue={value => setDay(weekday, { end: value })} />
                    {overnight && <em className="attendance-time-range__next">+1 día</em>}
                  </span>
                  : <span className="attendance-schedule-days__off">Descanso</span>}</td>
                <td>{day.works && <span className="attendance-schedule-days__break">
                  <label className="attendance-switch"><input type="checkbox" aria-label={`Refrigerio el ${WEEKDAYS[weekday]}`} checked={day.hasBreak} onChange={event => setDay(weekday, { hasBreak: event.target.checked })} /><span aria-hidden="true" /></label>
                  {day.hasBreak
                    ? <span className="attendance-time-range attendance-time-range--quiet">
                      <TimeField aria-label={`Inicio de refrigerio del ${WEEKDAYS[weekday]}`} required value={day.breakStart} onValue={value => setDay(weekday, { breakStart: value })} />
                      <span className="attendance-time-range__to" aria-hidden="true">a</span>
                      <TimeField aria-label={`Fin de refrigerio del ${WEEKDAYS[weekday]}`} required value={day.breakEnd} onValue={value => setDay(weekday, { breakEnd: value })} />
                    </span>
                    : <span className="attendance-schedule-days__off">Sin refrigerio</span>}
                </span>}</td>
                <td className="is-number">{day.works ? (jornal === null ? '—' : formatHours(jornal)) : '—'}</td>
              </tr>
            })}</tbody>
          </table>
          <p className="attendance-register__note">Lo trabajado después de la salida se evalúa como hora extra. Un día sin horario programado es descanso; sus marcaciones se calculan aparte.</p>
          {saveError && <ApiErrorNotice error={saveError} />}
          <div className="attendance-register__pagination">
            <button className="button button--primary" disabled={saving || !draft.days.some(day => day.works)}>{saving ? 'Guardando…' : 'Guardar horario'}</button>
            <button type="button" className="button button--secondary" disabled={saving} onClick={() => setDraft(null)}>Cancelar</button>
            {draft.id && !draft.defaultScope && <button type="button" className="button button--secondary" disabled={saving} onClick={() => void remove()}>Eliminar horario</button>}
          </div>
        </form>
      </div>
    </Modal>}
  </section>
}
