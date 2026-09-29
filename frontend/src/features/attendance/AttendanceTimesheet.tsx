import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { deleteJson, patchJson, postJson, putJson } from '../../shared/api/client'
import { useCan } from '../../shared/session'
import { ApiErrorNotice, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import { Modal } from '../../shared/ui/Modal'
import { JustifyForm } from './components/JustifyForm'
import { initialsOf } from '../../shared/ui/identity'
import { InsightStrip } from './AttendanceVisuals'
import { useResource } from './AttendanceViews'
import { useAttendancePreference } from './useAttendancePreference'
import {
  ATTENDANCE_JUSTIFY_PERMISSION, GROUP_LABELS, GROUP_ORDER, JUSTIFICATION_LABELS,
  type AttendanceGroup, type AttendanceJustification, type JustificationReason,
} from './types'

/** Estado de una celda, como lo resuelve `services/attendance_timesheet.py`. */
type CellState = 'OK' | 'LATE' | 'OPEN' | 'OFF' | 'REVIEW' | 'NO_RECORD' | 'JUSTIFIED' | 'ADJUSTED' | 'RESOLVED'

/** Horas que RR. HH. fijó a mano para ese día, con lo que decía el cálculo. */
interface TimesheetAdjustment {
  jornal_minutes: number
  overtime_minutes: number
  calculated_jornal_minutes: number
  calculated_overtime_minutes: number
  note: string
  updated_by: string | null
  updated_at: string | null
}

interface TimesheetCell {
  jornal_minutes: number
  overtime_minutes: number
  special_minutes: number
  late_minutes: number
  /** Jornal que pide su horario ese día; 0 si no le tocaba trabajar. */
  goal_minutes: number
  first_in: string | null
  last_out: string | null
  issues: string[]
  scheduled: boolean
  holiday: boolean
  provisional: boolean
  manual: boolean
  state: CellState
  justification: {
    reason: JustificationReason; note: string; jornal_minutes: number; overtime_minutes: number
    registered_by: string | null
  } | null
  adjustment: TimesheetAdjustment | null
  adjustment_history?: { action: 'SAVE' | 'RESET'; jornal_minutes: number | null; overtime_minutes: number | null; note: string; changed_by: string | null; created_at: string }[]
}

interface TimesheetPerson {
  person_id: number
  code: string
  name: string
  group: AttendanceGroup
  active: boolean
  payroll_type: 'PLANILLA' | 'RHP' | null
  days: Record<string, TimesheetCell>
  totals: { jornal_minutes: number; overtime_minutes: number; special_minutes: number }
  review: number
}

interface Timesheet {
  from: string
  to: string
  days: { date: string; weekday: number; sunday: boolean; holiday: boolean }[]
  people: TimesheetPerson[]
  summary: { people: number; to_review: number; cells_to_review: number; jornal_minutes: number; overtime_minutes: number; special_minutes: number }
  period: { status: 'DRAFT' | 'REVIEW' | 'APPROVED' | 'CLOSED'; updated_at: string | null; snapshot_available: boolean }
}

type Period = 'week' | 'fortnight' | 'custom'

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const ISSUES: Record<string, string> = {
  MISSING_IN: 'Falta ingreso', MISSING_OUT: 'Falta salida', REPEATED_IN: 'Ingresos consecutivos',
  OUT_BEFORE_IN: 'Salida antes del ingreso', LATE: 'Ingreso tardío',
  DUPLICATE_MARK: 'Marcación duplicada', INACTIVE_MARK: 'Marcación recibida durante baja', NO_RECORD: 'Sin registro por verificar',
}
/** Lo que se escribe en la celda de una jornada justificada, como en la hoja. */
const REASON_CODES: Record<JustificationReason, string> = {
  OBRA: 'Obra', COMISION: 'Com.', PERMISO: 'P', VACACIONES: 'V', DESCANSO_MEDICO: 'DM', FALTA: 'F', OTRO: 'Otro',
}

/** Hoy en hora de planta, `AAAA-MM-DD`. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const shift = (key: string, days: number) => {
  const date = new Date(`${key}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
const earlier = (a: string, b: string) => (a < b ? a : b)

/**
 * Rango de la quincena en curso: del 1 al 15, o del 16 a fin de mes. Nunca
 * pasa de hoy: lo que no ha ocurrido no tiene marcaciones que leer.
 */
export function fortnightRange(key: string): [string, string] {
  const [year, month, day] = key.split('-').map(Number)
  const first = `${key.slice(0, 8)}${day <= 15 ? '01' : '16'}`
  const last = day <= 15 ? `${key.slice(0, 8)}15` : new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
  return [first, earlier(last, key)]
}

export function weekRange(key: string): [string, string] {
  const weekday = (new Date(`${key}T12:00:00Z`).getUTCDay() + 6) % 7
  return [shift(key, -weekday), key]
}

/** `8` / `7.5` / `0.5`: horas como las escribe el tareo, sin ceros de más. */
export function hoursOf(minutes: number): string {
  if (!minutes) return ''
  return String(Math.round((minutes / 60) * 100) / 100)
}

const clock = (value: string | null) => value ? new Date(value).toLocaleTimeString('es-PE', {
  timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false,
}) : '—'
const shortDate = (key: string) => `${key.slice(8)}/${key.slice(5, 7)}`

function describe(person: TimesheetPerson, date: string, cell: TimesheetCell | undefined): string {
  const weekday = WEEKDAYS[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7]
  const parts = [`${person.name} · ${weekday} ${shortDate(date)}`]
  if (!cell) return `${parts[0]} · sin jornada`
  if (cell.justification) parts.push(`${JUSTIFICATION_LABELS[cell.justification.reason]}${cell.justification.note ? `: ${cell.justification.note}` : ''}`)
  if (cell.first_in || cell.last_out) parts.push(`Ingreso ${clock(cell.first_in)} · Salida ${clock(cell.last_out)}`)
  if (cell.state === 'NO_RECORD') parts.push('Sin marcaciones en un día programado')
  if (cell.state === 'RESOLVED') parts.push('Incidencia resuelta o descartada')
  for (const issue of cell.issues) parts.push(issue === 'LATE' ? `Ingreso tardío · ${cell.late_minutes} min` : ISSUES[issue] || issue)
  if (cell.adjustment) {
    parts.push(`Ajustado a mano${cell.adjustment.updated_by ? ` por ${cell.adjustment.updated_by}` : ''}${cell.adjustment.note ? `: ${cell.adjustment.note}` : ''}`)
  }
  if (cell.manual) parts.push('Horas cargadas a mano')
  if (cell.provisional) parts.push('Jornada en curso')
  return parts.join(' · ')
}

/**
 * Texto de la celda de jornal: la cifra, o lo que la reemplaza. Domingo y
 * feriado no llevan jornal: lo trabajado va en H.S. y suma al dominical, como
 * en la hoja.
 */
function jornalText(cell: TimesheetCell | undefined, special: boolean): string {
  if (!cell) return ''
  if (cell.adjustment) return special ? '' : hoursOf(cell.jornal_minutes) || '0'
  if (cell.justification && !cell.jornal_minutes) return REASON_CODES[cell.justification.reason]
  if (cell.state === 'NO_RECORD') return 's/m'
  if (cell.state === 'RESOLVED' && !cell.first_in && !cell.last_out) return 'rev.'
  return special ? '' : hoursOf(cell.jornal_minutes)
}

/**
 * Estados que la leyenda deja filtrar. Pulsar uno o varios deja a la vista
 * sólo a quienes los tienen y apaga el resto de celdas: RR. HH. va directo a
 * lo que tiene que corregir.
 */
const FOCUSABLE: { state: CellState; label: string }[] = [
  { state: 'REVIEW', label: 'Marcaciones incompletas' },
  { state: 'NO_RECORD', label: 'Sin marcaciones (s/m)' },
  { state: 'LATE', label: 'Ingreso tardío' },
  { state: 'OPEN', label: 'En curso' },
  { state: 'JUSTIFIED', label: 'Justificada' },
  { state: 'ADJUSTED', label: 'Ajustada a mano' },
  { state: 'RESOLVED', label: 'Revisada' },
]

const minutesFromHours = (value: string) => Math.round(Math.max(0, Number(value.replace(',', '.')) || 0) * 60)

/**
 * Horas del día en el tareo. Muestra lo que marcó el terminal, el motivo que
 * alguien registró y deja fijar las horas que se pagan ese día. Las
 * marcaciones no se tocan: el ajuste se guarda al lado y se puede deshacer.
 */
function DayHoursEditor({ person, date, cell, special, onDone }: {
  person: TimesheetPerson
  date: string
  cell: TimesheetCell | undefined
  special: boolean
  onDone: () => void
}) {
  const current = cell?.adjustment
  const calculatedJornal = current ? current.calculated_jornal_minutes : cell?.jornal_minutes ?? 0
  const calculatedExtra = current ? current.calculated_overtime_minutes : (special ? cell?.special_minutes : cell?.overtime_minutes) ?? 0
  const [jornal, setJornal] = useState(hoursOf(current ? current.jornal_minutes : calculatedJornal) || '0')
  const [extra, setExtra] = useState(hoursOf(current ? current.overtime_minutes : calculatedExtra) || '0')
  const [note, setNote] = useState(current?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [justifying, setJustifying] = useState(false)
  const url = `/api/v1/attendance/people/${person.person_id}/timesheet/${date}`
  const goal = cell?.goal_minutes || 480

  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError(null)
    try {
      await putJson(url, { jornal_minutes: minutesFromHours(jornal), overtime_minutes: minutesFromHours(extra), note })
      onDone()
    } catch (reason) { setError(reason as Error) } finally { setBusy(false) }
  }

  async function reset() {
    setBusy(true); setError(null)
    try { await deleteJson(url); onDone() } catch (reason) { setError(reason as Error) } finally { setBusy(false) }
  }

  if (justifying) {
    return <JustifyForm personId={person.person_id} personName={person.name} day={date}
      current={cell?.justification ? {
        personId: person.person_id, day: date, reason: cell.justification.reason, note: cell.justification.note,
        jornalMinutes: cell.justification.jornal_minutes, overtimeMinutes: cell.justification.overtime_minutes,
        manual: cell.manual, registeredBy: cell.justification.registered_by, updatedAt: null,
      } as AttendanceJustification : undefined}
      onDone={onDone} />
  }

  return <form className="attendance-day-hours" onSubmit={save} aria-label={`Horas del día de ${person.name}`}>
    <section>
      <h3>Lo que marcó el terminal</h3>
      <dl className="attendance-day-hours__facts">
        <div><dt>Ingreso</dt><dd>{clock(cell?.first_in ?? null)}</dd></div>
        <div><dt>Salida</dt><dd>{clock(cell?.last_out ?? null)}</dd></div>
        <div><dt>Jornal calculado</dt><dd>{hoursOf(calculatedJornal) || '0'}</dd></div>
        <div><dt>{special ? 'Dominical calculado' : 'H.S. calculadas'}</dt><dd>{hoursOf(calculatedExtra) || '0'}</dd></div>
      </dl>
      {!!cell?.issues.length && <p className="attendance-day-hours__issues">{cell.issues.map(issue => ISSUES[issue] || issue).join(' · ')}</p>}
      {cell?.state === 'NO_RECORD' && <p className="attendance-day-hours__issues">Sin marcaciones en un día programado.</p>}
    </section>
    <section>
      <h3>Motivo registrado</h3>
      {cell?.justification
        ? <p className="attendance-day-hours__reason"><strong>{JUSTIFICATION_LABELS[cell.justification.reason]}</strong>{cell.justification.note && <> · «{cell.justification.note}»</>}{cell.justification.registered_by && <small> · {cell.justification.registered_by}</small>}</p>
        : <p className="attendance-register__note">Nadie registró un motivo para este día.</p>}
      <button type="button" className="button button--secondary" onClick={() => setJustifying(true)}>{cell?.justification ? 'Cambiar motivo' : 'Registrar motivo'}</button>
    </section>
    <section>
      <h3>Horas para el tareo</h3>
      <div className="attendance-register__filters">
        <label>Jornal (h)<input inputMode="decimal" type="number" min="0" max="24" step="0.5" value={jornal} onChange={event => setJornal(event.target.value)} /></label>
        <label>{special ? 'Dominical (h)' : 'H.S. (h)'}<input inputMode="decimal" type="number" min="0" max="24" step="0.5" value={extra} onChange={event => setExtra(event.target.value)} /></label>
      </div>
      <div className="attendance-day-hours__quick">
        {!special && <button type="button" className="button button--secondary" onClick={() => { setJornal(hoursOf(goal)); setExtra('0') }}>Jornal completo ({hoursOf(goal)} h)</button>}
        <button type="button" className="button button--secondary" onClick={() => { setJornal('0'); setExtra('0') }}>Sin horas</button>
      </div>
      <label className="attendance-day-hours__note">Nota<textarea required maxLength={500} rows={2} value={note} placeholder="Por qué se ajusta. Lo lee quien revise el tareo." onChange={event => setNote(event.target.value)} /></label>
      {current && <p className="attendance-register__note">Ajustado{current.updated_by ? ` por ${current.updated_by}` : ''}{current.updated_at ? ` el ${new Date(current.updated_at).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' })}` : ''}. Las marcaciones del terminal no cambian.</p>}
      {!!cell?.adjustment_history?.length && <details><summary>Historial de cambios de horas ({cell.adjustment_history.length})</summary><ol>{cell.adjustment_history.map((change, index) => <li key={`${change.created_at}-${index}`}>{change.action === 'RESET' ? 'Se retiró el ajuste' : `Jornal ${hoursOf(change.jornal_minutes || 0) || '0'} h · Extras ${hoursOf(change.overtime_minutes || 0) || '0'} h`} · {change.note} · {change.changed_by || 'Usuario no disponible'} · {new Date(change.created_at).toLocaleString('es-PE', { timeZone: 'America/Lima' })}</li>)}</ol></details>}
    </section>
    {error && <ApiErrorNotice error={error} />}
    <div className="attendance-register__pagination">
      <button className="button button--primary" disabled={busy || !note.trim()}>{busy ? 'Guardando…' : 'Guardar horas'}</button>
      {current && <button type="button" className="button button--secondary" disabled={busy} onClick={() => void reset()}>Volver a lo calculado</button>}
      <button type="button" className="button button--secondary" disabled={busy} onClick={onDone}>Cancelar</button>
    </div>
  </form>
}

/**
 * Dar de baja o volver a activar desde el tareo. La baja no borra nada: saca a
 * la persona del tablero y conserva las marcaciones. Una nueva marcación no
 * anula la baja manual.
 */
function PersonStatus({ person, onDone }: { person: TimesheetPerson; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [reason, setReason] = useState('')
  const [effectiveOn, setEffectiveOn] = useState(today)
  async function toggle() {
    if (!reason.trim()) return
    setBusy(true); setError(null)
    try {
      await patchJson(`/api/v1/attendance/people/${person.person_id}`, { active: !person.active, status_reason: reason.trim(), effective_on: effectiveOn })
      onDone()
    } catch (reason) { setError(reason as Error) } finally { setBusy(false) }
  }
  return <div className="attendance-person-status">
    <div className="attendance-person-status__who">
      <span className={`attendance-avatar ${person.active ? 'is-in' : 'is-none'}`} aria-hidden="true">{initialsOf(person.name)}</span>
      <div>
        <strong>{person.name}</strong>
        <span className="attendance-person-status__chips">
          <span>Código {person.code}</span>
          {person.payroll_type && <span>{person.payroll_type === 'PLANILLA' ? 'Planilla' : 'Recibo por honorarios'}</span>}
          <span className={person.active ? 'is-active' : 'is-inactive'}>{person.active ? 'Activo' : 'Inactivo'}</span>
        </span>
      </div>
    </div>
    <ul className="attendance-person-status__facts">
      {person.active ? <>
        <li>Deja de aparecer en <strong>Hoy</strong> y en los días del tareo en que no marque.</li>
        <li>Su historial y las horas ya trabajadas <strong>se conservan</strong>.</li>
        <li>Una marcación nueva se conserva para revisión, sin reactivarla.</li>
      </> : <>
        <li>No aparece en <strong>Hoy</strong> ni en los días en que no marcó.</li>
        <li>Su historial se conserva y sólo se reactiva manualmente.</li>
      </>}
    </ul>
    <label>Vigente desde<input type="date" max={today()} value={effectiveOn} onChange={event => setEffectiveOn(event.target.value)} /></label>
    <label>Motivo<textarea required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>
    {error && <ApiErrorNotice error={error} />}
    <div className="attendance-person-status__actions">
      <button type="button" className="button button--secondary" disabled={busy} onClick={onDone}>Cancelar</button>
      <button type="button" className={`button ${person.active ? 'button--danger' : 'button--primary'}`} disabled={busy || !reason.trim()} onClick={() => void toggle()}>{busy ? 'Guardando…' : person.active ? 'Desactivar persona' : 'Reactivar persona'}</button>
    </div>
  </div>
}

/**
 * Tareo: una fila por persona y, por cada día, su jornal y sus horas extras,
 * con los totales al final —horas normales, extras y dominical— como la hoja
 * que RR. HH. llenaba a mano. Todo sale de las marcaciones con el horario de
 * cada persona. Lo que no cuadra se pinta para revisarlo: RR. HH. sólo mira
 * esas celdas.
 */
export function AttendanceTimesheet() {
  const canJustify = useCan(ATTENDANCE_JUSTIFY_PERMISSION)
  const canApprove = useCan('attendance.approve')
  const canManage = useCan('attendance.manage')
  const [managing, setManaging] = useState<TimesheetPerson | null>(null)
  const [group, setGroup] = useAttendancePreference('timesheet.group', 'PRODUCTION')
  // Por defecto, la semana en curso; el rango se puede cambiar a mano.
  const [period, setPeriod] = useAttendancePreference<Period>('timesheet.period', 'week')
  const [range, setRange] = useAttendancePreference<[string, string]>('timesheet.range', () => weekRange(today()))
  useEffect(() => {
    const linkedDay = new URLSearchParams(window.location.search).get('attendance_day')
    if (linkedDay && /^\d{4}-\d{2}-\d{2}$/.test(linkedDay)) {
      setPeriod('custom'); setRange([linkedDay, linkedDay])
      const url = new URL(window.location.href); url.searchParams.delete('attendance_day')
      window.history.replaceState(window.history.state, '', url)
    }
  }, [])
  const choosePeriod = (next: Period) => {
    setPeriod(next)
    if (next === 'week') setRange(weekRange(today()))
    if (next === 'fortnight') setRange(fortnightRange(today()))
  }
  // Las fechas se escriben primero y se aplican juntas: elegir «Desde» no
  // debe recargar la tabla antes de haber elegido «Hasta».
  const [draft, setDraft] = useState<[string, string]>(range)
  useEffect(() => { setDraft(range) }, [range])
  const pending = draft[0] !== range[0] || draft[1] !== range[1]
  const draftValid = !!draft[0] && !!draft[1] && draft[0] <= draft[1] && draft[1] <= today()
  const applyDates = () => { if (draftValid) { setPeriod('custom'); setRange(draft) } }
  const [search, setSearch] = useAttendancePreference('timesheet.search', '')
  const [onlyReview, setOnlyReview] = useAttendancePreference('timesheet.onlyReview', false)
  const [includeInactive, setIncludeInactive] = useAttendancePreference('timesheet.inactive', false)
  const [focus, setFocus] = useState<CellState[]>([])
  const toggleFocus = (state: CellState) =>
    setFocus(current => current.includes(state) ? current.filter(item => item !== state) : [...current, state])
  const [editing, setEditing] = useState<{ person: TimesheetPerson; date: string; cell: TimesheetCell | undefined; special: boolean } | null>(null)
  const [periodBusy, setPeriodBusy] = useState(false)
  const [periodError, setPeriodError] = useState<Error | null>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const expandButton = useRef<HTMLButtonElement | null>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    if (!expanded) return
    const desktop = window.matchMedia('(min-width: 1201px)')
    const onResize = () => { if (!desktop.matches) setExpanded(false) }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('.workspace-modal')) {
        setExpanded(false)
        requestAnimationFrame(() => expandButton.current?.focus())
      }
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    desktop.addEventListener('change', onResize)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      desktop.removeEventListener('change', onResize)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [expanded])

  const [from, to] = range
  const params = new URLSearchParams({ from, to, group, include_inactive: String(includeInactive) })
  const { data, loading, error, refresh } = useResource<Timesheet>(`/api/v1/attendance/timesheet?${params}`)

  const query = search.trim().toLocaleLowerCase()
  const people = useMemo(() => (data?.people || []).filter(person =>
    (!onlyReview || person.review > 0)
    && (!focus.length || Object.values(person.days).some(cell => focus.includes(cell.state)))
    && (!query || `${person.name} ${person.code}`.toLocaleLowerCase().includes(query))), [data, onlyReview, focus, query])
  const counts = useMemo(() => {
    const totals = new Map<CellState, number>()
    for (const person of data?.people || []) for (const cell of Object.values(person.days)) totals.set(cell.state, (totals.get(cell.state) || 0) + 1)
    return totals
  }, [data])

  const summary = data?.summary
  const periodStatus = data?.period?.status || 'DRAFT'
  const nextAction = periodStatus === 'DRAFT' ? 'REVIEW' : periodStatus === 'REVIEW' ? 'APPROVE' : periodStatus === 'APPROVED' ? 'CLOSE' : null
  const canAdvancePeriod = nextAction === 'REVIEW' ? canJustify : canApprove
  const periodLabels = { DRAFT: 'Borrador', REVIEW: 'En revisión', APPROVED: 'Aprobado', CLOSED: 'Cerrado' }
  async function advancePeriod() {
    if (!nextAction) return
    setPeriodBusy(true); setPeriodError(null)
    try {
      await postJson('/api/v1/attendance/timesheet/period', { from, to, group, action: nextAction })
      refresh()
    } catch (reason) { setPeriodError(reason as Error) } finally { setPeriodBusy(false) }
  }
  const visibleTotals = useMemo(() => people.reduce((total, person) => ({
    people: total.people + 1,
    toReview: total.toReview + Number(person.review > 0),
    cellsToReview: total.cellsToReview + person.review,
    manualDays: total.manualDays + Object.values(person.days).filter(cell => cell.adjustment !== null || cell.manual).length,
    jornal: total.jornal + person.totals.jornal_minutes,
    overtime: total.overtime + person.totals.overtime_minutes,
    special: total.special + person.totals.special_minutes,
  }), { people: 0, toReview: 0, cellsToReview: 0, manualDays: 0, jornal: 0, overtime: 0, special: 0 }), [people])
  const editable = (cell: TimesheetCell | undefined) => canJustify && periodStatus !== 'APPROVED' && periodStatus !== 'CLOSED' && !!cell && cell.state !== 'OFF'

  return <section className={`workspace-panel attendance-register attendance-timesheet-panel${expanded ? ' attendance-timesheet-panel--expanded' : ''}`} aria-label="Tareo">
    <h2 className="sr-only">Tareo</h2>
    {data && <div className="attendance-register__intro"><p className="attendance-register__note">Periodo: <strong>{periodLabels[periodStatus]}</strong>{data.period?.updated_at ? ` · Actualizado ${new Date(data.period.updated_at).toLocaleString('es-PE', { timeZone: 'America/Lima' })}` : ''}. La aprobación conserva una versión de las horas revisadas.{periodStatus === 'REVIEW' && !!summary?.cells_to_review && <> Quedan <strong>{summary.cells_to_review} {summary.cells_to_review === 1 ? 'jornada pendiente' : 'jornadas pendientes'} de {summary.to_review} {summary.to_review === 1 ? 'persona' : 'personas'}</strong>. Revísalas en Incidencias para habilitar la aprobación.</>}</p>{canAdvancePeriod && nextAction && <button type="button" className="button button--secondary" disabled={periodBusy || (nextAction === 'APPROVE' && !!summary?.to_review)} onClick={() => void advancePeriod()}>{periodBusy ? 'Guardando…' : nextAction === 'REVIEW' ? 'Enviar a revisión' : nextAction === 'APPROVE' ? 'Aprobar tareo' : 'Cerrar periodo'}</button>}</div>}
    {periodError && <ApiErrorNotice error={periodError} />}
    <div className="attendance-register__filters attendance-register__filters--bar">
      <label>Grupo<select value={group} onChange={event => setGroup(event.target.value)}>
        {GROUP_ORDER.map(item => <option key={item} value={item}>{GROUP_LABELS[item]}</option>)}
        <option value="">Todos los grupos</option>
      </select></label>
      <label>Periodo<select value={period} onChange={event => choosePeriod(event.target.value as Period)}>
        <option value="week">Esta semana</option>
        <option value="fortnight">Quincena en curso</option>
        <option value="custom">Fechas elegidas</option>
      </select></label>
      <label>Desde<input type="date" value={draft[0]} max={draft[1] || today()} onChange={event => setDraft([event.target.value, draft[1]])} onKeyDown={event => { if (event.key === 'Enter') applyDates() }} /></label>
      <label>Hasta<input type="date" value={draft[1]} min={draft[0]} max={today()} onChange={event => setDraft([draft[0], event.target.value])} onKeyDown={event => { if (event.key === 'Enter') applyDates() }} /></label>
      <button type="button" className="button button--primary attendance-timesheet__apply" disabled={!pending || !draftValid} onClick={applyDates}>Aplicar</button>
      <label>Buscar personal<input type="search" value={search} placeholder="Nombre o código" onChange={event => setSearch(event.target.value)} /></label>
      <label className="attendance-timesheet__toggle"><input type="checkbox" checked={onlyReview} onChange={event => setOnlyReview(event.target.checked)} />Mostrar solo incidencias</label>
      <label className="attendance-timesheet__toggle"><input type="checkbox" checked={includeInactive} onChange={event => setIncludeInactive(event.target.checked)} />Incluir inactivos</label>
      <button className="button button--secondary attendance-register__refresh" onClick={refresh} disabled={loading}><Icon name="refresh" size={15} />Actualizar</button>
      <button ref={expandButton} type="button" className="button button--secondary attendance-timesheet__expand" aria-label={expanded ? 'Reducir tabla' : 'Ampliar tabla'} title={expanded ? 'Reducir tabla (Esc)' : 'Ampliar tabla'} aria-pressed={expanded} onClick={() => setExpanded(value => !value)}><Icon name={expanded ? 'collapse' : 'expand'} size={16} /></button>
    </div>
    {error && <ApiErrorNotice error={error} retry={refresh} />}
    {loading && <SkeletonTable rows={8} />}
    {!loading && summary && <InsightStrip label="Resumen de filas visibles" items={[
      { label: 'Personas', value: visibleTotals.people, hint: `${shortDate(from)} al ${shortDate(to)}` },
      { label: 'Por revisar', value: visibleTotals.toReview, hint: `${visibleTotals.cellsToReview} días`, tone: visibleTotals.toReview ? 'amber' : undefined },
      { label: 'Jornadas manuales', value: visibleTotals.manualDays, hint: 'Horas ingresadas o ajustadas a mano' },
      { label: 'Horas normales', value: hoursOf(visibleTotals.jornal) || '0' },
      { label: 'Horas extras', value: hoursOf(visibleTotals.overtime) || '0', tone: 'blue' },
      { label: 'Dominical', value: hoursOf(visibleTotals.special) || '0' },
    ]} />}
    {!!data?.people.length && <div className="attendance-timesheet__legend" role="group" aria-label="Filtrar por estado del día">
      <span className="attendance-timesheet__legend-title">Ver solo:</span>
      {FOCUSABLE.map(item => <button type="button" key={item.state} aria-pressed={focus.includes(item.state)} onClick={() => toggleFocus(item.state)}>
        <i className={`is-${item.state.toLowerCase().replace('_', '-')}`} aria-hidden="true" />{item.label}<strong>{counts.get(item.state) || 0}</strong>
      </button>)}
      <span className="attendance-timesheet__legend-static"><i className="is-special" aria-hidden="true" />Domingo o feriado</span>
      {!!focus.length && <button type="button" className="attendance-timesheet__legend-clear" onClick={() => setFocus([])}>Ver todo</button>}
    </div>}
    {!!data?.people.length && <p className="attendance-register__note attendance-timesheet__detail-note">J = horas de jornal; H.S. = horas suplementarias. Los días sin marcación son pendientes de verificar, no ausencias confirmadas.</p>}
    {!loading && data && !people.length && <EmptyState title={onlyReview ? 'Nada por revisar' : 'Sin personal para mostrar'} message={onlyReview ? 'Todas las jornadas del periodo cuadran.' : 'Cambia el grupo, el periodo o la búsqueda.'} />}
    {!!people.length && data && <div className="attendance-timesheet" role="region" aria-label="Tabla de tareo" tabIndex={0}>
      <table className="attendance-timesheet__table">
        <thead>
          <tr>
            <th rowSpan={2} scope="col" className="attendance-timesheet__who">Colaborador</th>
            {data.days.map(day => <th key={day.date} colSpan={2} scope="colgroup" className={day.sunday || day.holiday ? 'is-special' : undefined}>
              <span>{WEEKDAYS[day.weekday]}</span>{shortDate(day.date)}{day.holiday && <small>Feriado</small>}
            </th>)}
            <th rowSpan={2} scope="col" className="is-total">H. normal</th>
            <th rowSpan={2} scope="col" className="is-total">H. extras</th>
            <th rowSpan={2} scope="col" className="is-total">Dominical</th>
          </tr>
          <tr>{data.days.map(day => <Fragment key={day.date}><th scope="col" className="is-sub">J</th><th scope="col" className="is-sub">H.S.</th></Fragment>)}</tr>
        </thead>
        <tbody>{people.map((person, index) => <Fragment key={person.person_id}>
          {(index === 0 || people[index - 1].payroll_type !== person.payroll_type) && <tr className="attendance-timesheet__block">
            <th scope="rowgroup" colSpan={data.days.length * 2 + 4}>{person.payroll_type === 'PLANILLA' ? 'Planilla' : person.payroll_type === 'RHP' ? 'Recibo por honorarios' : 'Sin modalidad'}</th>
          </tr>}
          <tr className={person.review ? 'has-review' : undefined}>
          <th scope="row" className="attendance-timesheet__who">
            {canManage
              ? <button type="button" className="attendance-timesheet__name" aria-label={`Estado de ${person.name}`} onClick={event => { trigger.current = event.currentTarget; setManaging(person) }}>{person.name}</button>
              : <span>{person.name}</span>}
            <small>{!person.active && <strong className="attendance-timesheet__inactive">Inactivo · </strong>}{person.review ? `${person.review} por revisar · ` : ''}Código {person.code}</small>
          </th>
          {data.days.map(day => {
            const cell = person.days[day.date]
            const special = day.sunday || day.holiday
            const label = describe(person, day.date, cell)
            const focused = !!cell && focus.includes(cell.state)
            const dimmed = focus.length > 0 && !focused
            const className = `is-${(cell?.state || 'OFF').toLowerCase().replace('_', '-')}${cell?.issues.length ? ' is-pending' : ''}${special ? ' is-special' : ''}${dimmed ? ' is-dim' : ''}${focused ? ' is-focused' : ''}`
            const content = <>{jornalText(cell, special)}</>
            return <Fragment key={day.date}>
              <td className={className} title={label}>{editable(cell)
                ? <button type="button" aria-label={label} onClick={event => { trigger.current = event.currentTarget; setEditing({ person, date: day.date, cell, special }) }}>{content}</button>
                : content}</td>
              <td className={`${className} is-extra`} title={label}>{hoursOf((special ? cell?.special_minutes : cell?.overtime_minutes) || 0)}</td>
            </Fragment>
          })}
          <td className="is-total">{hoursOf(person.totals.jornal_minutes)}</td>
          <td className="is-total">{hoursOf(person.totals.overtime_minutes)}</td>
          <td className="is-total">{hoursOf(person.totals.special_minutes)}</td>
        </tr>
        </Fragment>)}</tbody>
      </table>
    </div>}

    {managing && <Modal onClose={() => setManaging(null)} returnFocus={trigger.current} labelledBy="attendance-timesheet-person" dialogClassName="attendance-editor-dialog">
      <header className="workspace-modal__header"><h2 id="attendance-timesheet-person">{managing.name}</h2><button type="button" className="attendance-editor-dialog__close" aria-label="Cerrar formulario" onClick={() => setManaging(null)}><Icon name="close" size={16} /></button></header>
      <div className="workspace-modal__body"><PersonStatus person={managing} onDone={() => { setManaging(null); refresh() }} /></div>
    </Modal>}
    {editing && <Modal onClose={() => setEditing(null)} returnFocus={trigger.current} labelledBy="attendance-timesheet-day" dialogClassName="attendance-editor-dialog">
      <header className="workspace-modal__header"><h2 id="attendance-timesheet-day">{editing.person.name} · {WEEKDAYS[(new Date(`${editing.date}T12:00:00Z`).getUTCDay() + 6) % 7]} {shortDate(editing.date)}</h2><button type="button" className="attendance-editor-dialog__close" aria-label="Cerrar formulario" onClick={() => setEditing(null)}><Icon name="close" size={16} /></button></header>
      <div className="workspace-modal__body">
        <DayHoursEditor person={editing.person} date={editing.date} cell={editing.cell} special={editing.special}
          onDone={() => { setEditing(null); refresh() }} />
      </div>
    </Modal>}
  </section>
}
