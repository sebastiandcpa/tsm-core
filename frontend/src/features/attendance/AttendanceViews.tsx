import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { deleteJson, getJson, patchJson, postJson, putJson } from '../../shared/api/client'
import { useCan } from '../../shared/session'
import { ApiErrorNotice, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import { ContextFilterPanel } from '../../shared/ui/ContextFilterPanel'
import { RowActionMenu } from '../../shared/ui/RowActionMenu'
import { Modal, useDialogChrome } from '../../shared/ui/Modal'
import { initialsOf } from '../../shared/ui/identity'
import { JustifyForm } from './components/JustifyForm'
import { PersonHistory } from './components/PersonHistory'
import { pollWhileVisible } from './polling'
import {
  ATTENDANCE_DEVICES_PERMISSION, ATTENDANCE_JUSTIFY_PERMISSION,
  GROUP_LABELS, GROUP_ORDER, JUSTIFICATION_LABELS,
  type AttendanceGroup, type AttendanceJustification, type JustificationReason,
} from './types'
import { formatHours, SCHEDULES, type ShiftShape } from './workday'
import { InsightStrip, ShiftBar, ShiftScale, shiftAxis, StateTag, type DailyStatus, type Insight, type VisualTone } from './AttendanceVisuals'
import type { Schedule } from './AttendanceSchedules'
import { useAttendancePreference } from './useAttendancePreference'

export type AttendanceView = 'today' | 'timesheet' | 'history' | 'calendar' | 'people' | 'schedules' | 'devices' | 'incidents' | 'exports'
export const ATTENDANCE_VIEWS: [AttendanceView, string][] = [
  ['today', 'Hoy'], ['timesheet', 'Tareo'], ['history', 'Histórico'], ['calendar', 'Calendario'], ['exports', 'Reportes'],
  ['people', 'Personal'], ['schedules', 'Horarios'], ['devices', 'Terminales'], ['incidents', 'Incidencias'],
]
/** Las cinco áreas aprobadas conservan los enlaces de las nueve vistas. */
export const ATTENDANCE_AREAS: { id: 'day' | 'payroll' | 'history' | 'incidents' | 'setup'; label: string; views: AttendanceView[] }[] = [
  { id: 'day', label: 'Jornada', views: ['today', 'calendar'] },
  { id: 'payroll', label: 'Planilla', views: ['timesheet', 'exports'] },
  { id: 'history', label: 'Histórico', views: ['history'] },
  { id: 'incidents', label: 'Incidencias', views: ['incidents'] },
  { id: 'setup', label: 'Configuración', views: ['people', 'schedules', 'devices'] },
]
interface Person {
  id: number; name: string; hikvision_person_id: string; document: string
  group: AttendanceGroup; position: string | null; active: boolean; last_event_at: string | null
  inactive_since: string | null; inactive_reason: string
  report_company: string; report_contract: string; shift_assignments: ShiftAssignment[]
  payroll_type: 'PLANILLA' | 'RHP' | null; worker_category: 'OBRERO' | 'EMPLEADO' | 'VIGILANTE' | null
  birth_date: string | null
  /** Horario que le rige hoy: el asignado o el habitual de su grupo. */
  current_schedule: string
}
interface ShiftAssignment { id: number; schedule_id: number; schedule_name: string; starts_on: string; ends_on: string | null }
interface Device {
  id: number; name: string; model: string; location: string; active: boolean; paired: boolean
  status: 'ONLINE' | 'OFFLINE'; last_seen_at: string | null; last_event_at: string | null
  sync_requested_at: string | null; sync_completed_at: string | null
  sync_created_count?: number | null; sync_updated_count?: number | null
  agent_status: string | null; agent_reported_at: string | null
}
interface DayRow {
  date: string; person_id: number; name: string; group: AttendanceGroup
  first_in: string | null; last_out: string | null; jornal_minutes: number
  overtime_minutes: number; late_minutes: number; status: string; issues: string[]; provisional: boolean
  mark_status?: string
  justification: { reason: JustificationReason; note: string; jornal_minutes: number; overtime_minutes: number } | null
  manual_hours: boolean
  compliance?: 'NOT_SCHEDULED' | 'PENDING' | 'BELOW_EXPECTED' | 'LATE' | 'MET'
  schedule: string; scheduled?: boolean; schedule_start?: string; schedule_end?: string
  expected_minutes: number; raw_issues: string[]
  approved_jornal_minutes: number; approved_overtime_minutes: number
  adjustment: { note: string; updated_at: string | null } | null
  marks: { id: string; occurred_at: string; event_type: 'IN' | 'OUT'; source: string; device_name?: string | null; duplicate: boolean; inactive_at_ingest?: boolean }[]
  incident_resolutions: Record<string, { status: string; note: string; reviewed_by: string | null; updated_at: string | null }>
}
interface Report { rows: DayRow[]; total: number; page: number; page_size: number
  facets?: { total: number; statuses: Record<string, number>; issues: Record<string, number> }
  summary?: { statuses: Record<string, number>; issues: Record<string, number>; people: number; expected_minutes?: number; calculated_minutes?: number; timesheet_minutes?: number }
  daily?: DailyStatus[]
  people_summary?: { person_id: number; name: string; group: AttendanceGroup; days: number; expected_minutes: number; calculated_jornal_minutes: number; approved_jornal_minutes: number; approved_overtime_minutes: number; to_review: number }[]
}
const STATES: Record<string, string> = {
  NO_RECORD: 'Sin registro', UNSCHEDULED: 'Sin jornada programada', OPEN: 'En curso',
  COMPLETE: 'Marcaciones completas', INCOMPLETE: 'Marcaciones incompletas', JUSTIFIED: 'Justificada',
}
const HISTORY_STATUS_ORDER = ['COMPLETE', 'OPEN', 'INCOMPLETE', 'NO_RECORD', 'JUSTIFIED', 'UNSCHEDULED'] as const
const COMPLIANCE: Record<string, string> = {
  NOT_SCHEDULED: 'Sin jornada prevista', PENDING: 'Por verificar',
  BELOW_EXPECTED: 'Menos horas de las previstas', LATE: 'Ingreso tardío', MET: 'Horas previstas cubiertas',
}
const ISSUES: Record<string, string> = {
  MISSING_IN: 'Falta ingreso', MISSING_OUT: 'Falta salida', REPEATED_IN: 'Ingresos consecutivos',
  OUT_BEFORE_IN: 'Salida anterior al ingreso', DUPLICATE_MARK: 'Marcación duplicada',
  LATE: 'Ingreso tardío', NO_RECORD: 'Sin registro por verificar', INACTIVE_MARK: 'Marcación recibida durante baja',
}
const ISSUE_TABLE_LABELS: Record<string, string> = {
  REPEATED_IN: 'Ingresos repetidos', OUT_BEFORE_IN: 'Salida anterior',
  DUPLICATE_MARK: 'Duplicada', NO_RECORD: 'Sin registro', INACTIVE_MARK: 'Marca de inactivo',
}
const ISSUE_HINTS: Record<string, string> = {
  MISSING_OUT: 'Salida pendiente', LATE: 'Fuera de tolerancia', NO_RECORD: 'Por verificar',
}
const HISTORY_STATUS_HINTS: Record<string, string> = {
  COMPLETE: 'Ingreso y salida registrados', OPEN: 'Jornada en curso',
  INCOMPLETE: 'Marcación pendiente', NO_RECORD: 'Por verificar',
  JUSTIFIED: 'Con motivo registrado', UNSCHEDULED: 'Sin jornada prevista',
}
const DIAGNOSTICS: Record<string, string> = {
  CONNECTED: 'Equipo conectado', UNREACHABLE: 'Equipo sin conexión: revisar red o alimentación',
  AUTH_FAILED: 'Revisar usuario y contraseña del equipo', CLOCK_ERROR: 'Corregir el reloj del equipo',
  SYNC_ERROR: 'No se pudo sincronizar el personal',
}
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const recentStart = () => { const day = new Date(`${today()}T12:00:00Z`); day.setUTCDate(day.getUTCDate() - 6); return day.toISOString().slice(0, 10) }
const stamp = (value: string | null, clockOnly = false) => value ? new Date(value).toLocaleString('es-PE', {
  timeZone: 'America/Lima', ...(clockOnly ? {} : { day: '2-digit', month: '2-digit', year: 'numeric' }),
  hour: '2-digit', minute: '2-digit', hour12: false,
}) : '—'
const PAYROLL_LABELS = { PLANILLA: 'Planilla', RHP: 'Recibo por honorarios' }
const CATEGORY_LABELS = { OBRERO: 'Obrero', EMPLEADO: 'Empleado', VIGILANTE: 'Vigilante' }
const birthday = (value: string | null) => value ? `${value.slice(8)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : ''
const pendingSync = (device: Device) => Boolean(device.sync_requested_at && (!device.sync_completed_at || device.sync_completed_at < device.sync_requested_at))
const syncExpired = (device: Device) => pendingSync(device) && Date.now() - new Date(device.sync_requested_at!).getTime() >= 10 * 60_000
const syncFailed = (device: Device) => device.agent_status === 'SYNC_ERROR' && pendingSync(device) && Boolean(device.agent_reported_at && device.agent_reported_at >= device.sync_requested_at!)
const syncLabel = (device: Device) => syncFailed(device) ? 'Fallida'
  : syncExpired(device) ? 'Vencida'
  : pendingSync(device) ? device.agent_reported_at && device.agent_reported_at >= device.sync_requested_at! ? 'En proceso' : 'Pendiente'
  : device.sync_completed_at ? 'Completada' : 'Sin solicitud'
const stateTone = (status: string): VisualTone => status === 'COMPLETE' ? 'green'
  : status === 'OPEN' ? 'blue' : status === 'UNSCHEDULED' ? 'neutral'
  : status === 'JUSTIFIED' ? 'violet' : 'amber'

export function useResource<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const abort = new AbortController()
    let inFlight = false
    setData(null); setLoading(true); setError(null)
    async function load() {
      if (inFlight) return
      inFlight = true
      try {
        const response = await getJson<{ data: T }>(path, abort.signal)
        if (!abort.signal.aborted) { setData(response.data); setError(null) }
      } catch (reason) {
        if (!abort.signal.aborted) setError(reason instanceof Error ? reason : new Error('No se pudieron cargar los datos.'))
      } finally { inFlight = false; if (!abort.signal.aborted) setLoading(false) }
    }
    void load()
    const stopPolling = pollWhileVisible(() => { void load() }, 30_000)
    return () => { abort.abort(); stopPolling() }
  }, [path, version])
  return { data, error, loading, refresh: () => setVersion(value => value + 1) }
}


function GroupSelect({ value, onChange, counts }: { value: string; onChange: (value: string) => void; counts?: Record<string, number> }) {
  return <label>Grupo<select value={value} onChange={event => onChange(event.target.value)}>
    <option value="">Todos los grupos</option>
    {GROUP_ORDER.map(group => <option key={group} value={group}>{GROUP_LABELS[group]}{counts ? ` (${counts[group] || 0})` : ''}</option>)}
  </select></label>
}

/**
 * Opciones excluyentes a la vista, cada una con su conteo. Sustituye a un
 * select cuando esconder la opción era el problema: nadie encontraba a los
 * inactivos detrás de «Estado: Activos».
 */
export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string; count?: number }[]; onChange: (value: T) => void
}) {
  return <div className="attendance-filter-group">
    <span aria-hidden="true">{label}</span>
    <div className="attendance-segmented" role="group" aria-label={label}>
      {options.map(option => <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
        {option.label}{option.count !== undefined && <span className="attendance-segmented__count">{option.count}</span>}
      </button>)}
    </div>
  </div>
}

const RESOLUTION_LABELS: Record<string, string> = {
  PENDING: 'Pendiente', REVIEW: 'En revisión', RESOLVED: 'Resuelta', DISMISSED: 'Descartada',
}
const shortDate = (key: string) => key.split('-').reverse().join('/')
interface ReportShift { shape: ShiftShape; pendingMinute: number | null }

function reportShift(row: DayRow, now: Date): ReportShift {
  const midnight = Date.parse(`${row.date}T00:00:00-05:00`)
  const minute = (value: string) => (Date.parse(value) - midnight) / 60_000
  const schedule = row.schedule || ''
  const scheduled = row.scheduled ?? !schedule.toLowerCase().includes('sin jornada')
  const usual = SCHEDULES[row.group] || SCHEDULES.PRODUCTION
  const fallbackTimes = schedule.match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/)
  const start = fallbackTimes ? Number(fallbackTimes[1]) * 60 + Number(fallbackTimes[2]) : usual.start
  const end = fallbackTimes ? Number(fallbackTimes[3]) * 60 + Number(fallbackTimes[4]) : usual.end
  const window = scheduled ? {
    from: row.schedule_start ? minute(row.schedule_start) : start,
    to: row.schedule_end ? minute(row.schedule_end) : end <= start ? end + 1440 : end,
  } : null
  const marks = (row.marks || []).filter(mark => !mark.duplicate).map(mark => ({
    at: minute(mark.occurred_at), kind: mark.event_type,
  })).sort((a, b) => a.at - b.at)
  if (!marks.length) {
    if (row.first_in) marks.push({ at: minute(row.first_in), kind: 'IN' })
    if (row.last_out) marks.push({ at: minute(row.last_out), kind: 'OUT' })
  }
  const bands: ShiftShape['bands'] = []
  const addBand = (from: number, to: number) => {
    if (to <= from) return
    const cut = window ? Math.min(Math.max(window.to, from), to) : from
    if (cut > from) bands.push({ from, to: cut, kind: 'JORNAL' })
    if (to > cut) bands.push({ from: cut, to, kind: 'EXTRA' })
  }
  let opened: number | null = null
  let pendingMinute: number | null = null
  for (const mark of marks) {
    if (mark.kind === 'IN') {
      opened = mark.at
      pendingMinute = mark.at
    } else if (opened !== null) {
      addBand(opened, mark.at)
      opened = null
      pendingMinute = null
    } else {
      pendingMinute = mark.at
    }
  }
  const currentOpen = opened !== null && row.date === today() && row.provisional
  if (currentOpen && opened !== null) {
    addBand(opened, (now.getTime() - midnight) / 60_000)
    pendingMinute = null
  }
  return { shape: { bands, window, open: currentOpen }, pendingMinute }
}

/** La consulta y la revisión muestran la misma evidencia, sin recalcular ni alterar marcas. */
function DayEvidence({ row: detail }: { row: DayRow }) {
  return <>
        <dl className="attendance-detail__facts">
          <div><dt>Horario</dt><dd>{detail.schedule}</dd></div>
          <div><dt>Marcaciones</dt><dd>{STATES[detail.mark_status || detail.status] || detail.mark_status || detail.status}</dd></div>
          <div><dt>Previstas</dt><dd>{formatHours(detail.expected_minutes || 0)}</dd></div>
          <div><dt>Calculadas</dt><dd>{formatHours(detail.jornal_minutes)}</dd></div>
          <div><dt>Para tareo</dt><dd>{formatHours(detail.approved_jornal_minutes ?? detail.jornal_minutes)} + {formatHours(detail.approved_overtime_minutes ?? detail.overtime_minutes)} extras</dd></div>
          {detail.compliance && <div><dt>Cumplimiento</dt><dd>{COMPLIANCE[detail.compliance]}</dd></div>}
        </dl>
        {(detail.justification || detail.adjustment) && <section>
          <h3>Motivos registrados</h3>
          {detail.justification && <p><strong>{JUSTIFICATION_LABELS[detail.justification.reason]}</strong>{detail.justification.note && <> · {detail.justification.note}</>}</p>}
          {detail.adjustment && <p><strong>Horas ajustadas en el tareo</strong> · {detail.adjustment.note}</p>}
        </section>}
        {!!(detail.raw_issues || detail.issues).length && <section>
          <h3>Incidencias</h3>
          <ul className="attendance-detail__list">{(detail.raw_issues || detail.issues).map(issue => {
            const resolution = detail.incident_resolutions?.[issue]
            return <li key={issue}>
              <span>{ISSUES[issue] || issue}</span>
              {resolution
                ? <small>{RESOLUTION_LABELS[resolution.status] || resolution.status} · {resolution.note} · {resolution.reviewed_by || 'Sin responsable'} · {stamp(resolution.updated_at)}</small>
                : <small>Pendiente</small>}
            </li>
          })}</ul>
        </section>}
        <section>
          <h3>Marcaciones originales</h3>
          {detail.marks?.length
            ? <table className="attendance-detail__marks"><thead><tr><th>Hora</th><th>Sentido</th><th>Origen</th><th><span className="sr-only">Observación</span></th></tr></thead><tbody>
              {detail.marks.map(mark => <tr key={mark.id}>
                <td>{stamp(mark.occurred_at, true)}</td>
                <td>{mark.event_type === 'IN' ? 'Ingreso' : 'Salida'}</td>
                <td>{mark.source === 'DEVICE' ? mark.device_name || 'Terminal' : 'Manual'}</td>
                <td>{[mark.duplicate && 'Duplicada', mark.inactive_at_ingest && 'Recibida durante la baja'].filter(Boolean).join(' · ')}</td>
              </tr>)}
            </tbody></table>
            : <p className="attendance-register__note">Sin marcaciones este día.</p>}
        </section>
  </>
}

export function AttendanceReport({ incidents = false, onOpenTimesheet }: { incidents?: boolean; onOpenTimesheet?: (date: string) => void }) {
  const canJustify = useCan(ATTENDANCE_JUSTIFY_PERMISSION)
  const [justifying, setJustifying] = useState<DayRow | null>(null)
  const justifyTrigger = useRef<HTMLElement | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [animateCase, setAnimateCase] = useState(false)
  const prefix = incidents ? 'incidents' : 'history'
  const [from, setFrom] = useAttendancePreference(`${prefix}.from`, recentStart)
  const [to, setTo] = useAttendancePreference(`${prefix}.to`, today)
  const [group, setGroup] = useAttendancePreference(`${prefix}.group`, '')
  const [search, setSearch] = useAttendancePreference(`${prefix}.search`, '')
  const [status, setStatus] = useAttendancePreference(`${prefix}.status`, '')
  const [includeInactive, setIncludeInactive] = useAttendancePreference(`${prefix}.inactive`, false)
  const [payrollType, setPayrollType] = useAttendancePreference(`${prefix}.payroll`, '')
  const [company, setCompany] = useAttendancePreference(`${prefix}.company`, '')
  useEffect(() => {
    const day = new URLSearchParams(window.location.search).get('attendance_day')
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
      setFrom(day); setTo(day); setPage(1)
      const url = new URL(window.location.href); url.searchParams.delete('attendance_day')
      window.history.replaceState(window.history.state, '', url)
    }
  }, [])
  const [detail, setDetail] = useState<DayRow | null>(null)
  const detailTrigger = useRef<HTMLElement | null>(null)
  const [resolving, setResolving] = useState<{ row: DayRow; issue: string } | null>(null)
  const resolutionTrigger = useRef<HTMLElement | null>(null)
  const [resolutionStatus, setResolutionStatus] = useState('REVIEW')
  const [resolutionNote, setResolutionNote] = useState('')
  const [resolutionBusy, setResolutionBusy] = useState(false)
  const [resolutionError, setResolutionError] = useState<Error | null>(null)
  const [page, setPage] = useState(1)
  const params = new URLSearchParams({ from, to, group, search, payroll_type: payrollType, company, include_inactive: String(includeInactive), page: String(page), page_size: incidents ? '100' : '50',
    ...(incidents ? { incidents: 'true', issue: status } : { status }) })
  const { data, loading, error, refresh } = useResource<Report>(`/api/v1/attendance/history?${params}`)
  const [lastFacets, setLastFacets] = useState<NonNullable<Report['facets']> | null>(null)
  useEffect(() => {
    if (data) setLastFacets(data.facets ?? {
      total: data.total, statuses: data.summary?.statuses || {}, issues: data.summary?.issues || {},
    })
  }, [data])
  const change = (setter: (value: string) => void) => (value: string) => { setter(value); setPage(1) }
  const title = incidents ? 'Incidencias por revisar' : 'Histórico de asistencia'
  const summary = data?.summary
  const statusCounts = summary?.statuses || {}
  const issueCounts = summary?.issues || {}
  const facetStatuses = data?.facets?.statuses || lastFacets?.statuses || statusCounts
  const facetIssues = data?.facets?.issues || lastFacets?.issues || issueCounts
  const facetTotal = data?.facets?.total ?? lastFacets?.total ?? data?.total ?? 0
  const reportShifts = useMemo(() => {
    const now = new Date()
    const shifts = new Map<string, ReportShift>()
    for (const row of data?.rows || []) shifts.set(`${row.date}-${row.person_id}`, reportShift(row, now))
    return shifts
  }, [data?.rows])
  const reportAxis = useMemo(() => shiftAxis(0, Array.from(reportShifts.values(), item => item.pendingMinute === null
    ? item.shape
    : { ...item.shape, bands: [...item.shape.bands, { from: item.pendingMinute, to: item.pendingMinute + 1, kind: 'JORNAL' as const }] })), [reportShifts])
  const insightItems: Insight[] = incidents ? [
    { label: 'Jornadas por revisar', value: facetTotal, hint: 'Del periodo seleccionado', dot: 'neutral', selected: !status, onClick: () => change(setStatus)('') },
    ...Object.entries(ISSUES).filter(([key]) => (facetIssues[key] || 0) > 0 || key === status).map(([key, label]) => ({
      label, value: facetIssues[key] || 0, hint: ISSUE_HINTS[key] || 'Requiere revisión', dot: key === 'LATE' ? 'blue' as const : 'amber' as const,
      selected: status === key, onClick: () => change(setStatus)(status === key ? '' : key),
    })),
  ] : [
    { label: 'Jornadas', value: facetTotal, hint: 'Del periodo seleccionado', dot: 'neutral', selected: !status, onClick: () => change(setStatus)('') },
    ...HISTORY_STATUS_ORDER.filter(key => (facetStatuses[key] || 0) > 0 || key === status).map(key => ({
      label: STATES[key], value: facetStatuses[key] || 0, hint: HISTORY_STATUS_HINTS[key],
      dot: (key === 'COMPLETE' ? 'green' : key === 'OPEN' ? 'blue' : key === 'JUSTIFIED' ? 'violet' : key === 'UNSCHEDULED' ? 'neutral' : 'amber') as Insight['dot'],
      selected: status === key, onClick: () => change(setStatus)(status === key ? '' : key),
    })),
  ]
  const issueTags = (row: DayRow) => <div className="attendance-tag-list">{row.issues.map(issue => issue === 'LATE'
    ? <span className="attendance-tag attendance-tag--late" key={issue} title={ISSUES[issue]} aria-label={`Ingreso tardío${row.late_minutes > 0 ? `, ${row.late_minutes} minutos` : ''}`}><Icon name="clock" size={14} />Tardío{row.late_minutes > 0 && <strong>{row.late_minutes} min</strong>}</span>
    : <span key={issue} title={ISSUES[issue] || issue}><StateTag tone="amber">{ISSUE_TABLE_LABELS[issue] || ISSUES[issue] || issue}</StateTag></span>)}</div>
  function startResolution(row: DayRow, issue: string, trigger?: HTMLElement) {
    if (trigger) resolutionTrigger.current = trigger
    setResolving({ row, issue })
    setResolutionStatus(row.incident_resolutions?.[issue]?.status || 'REVIEW')
    setResolutionNote(row.incident_resolutions?.[issue]?.note || '')
    setResolutionError(null)
  }
  async function saveResolution(event: FormEvent) {
    event.preventDefault()
    if (!resolving) return
    setResolutionBusy(true); setResolutionError(null)
    try {
      await putJson(`/api/v1/attendance/people/${resolving.row.person_id}/incidents/${resolving.row.date}/${resolving.issue}`, {
        status: resolutionStatus, note: resolutionNote.trim(),
      })
      setResolving(null); refresh()
    } catch (reason) { setResolutionError(reason as Error) } finally { setResolutionBusy(false) }
  }
  return <>
    {!error && (data || lastFacets) && <InsightStrip label={incidents ? 'Filtrar incidencias' : 'Filtrar histórico'} className="attendance-report-summary" items={insightItems} busy={loading} />}
    <section className={`workspace-panel attendance-register attendance-report-panel${incidents ? ' attendance-report-panel--incidents' : ''}`} aria-label={title}>
    <h2 className="sr-only">{title}</h2>
    <div className="attendance-register__intro"><p className="attendance-register__lead">{incidents
      ? 'Abre una jornada para comparar el horario y sus marcaciones. «Sin registro» todavía necesita verificación.'
      : 'Una fila por persona y día, hasta 31 días. Las horas del día en curso son provisionales.'}</p>
      {!incidents && <button type="button" className="button button--secondary attendance-register__refresh attendance-register__refresh--desktop" onClick={refresh} disabled={loading}><Icon name="refresh" size={15} />Actualizar</button>}
    </div>
    {incidents ? <div className="attendance-case-toolbar">
      <label>Buscar personal<input type="search" value={search} placeholder="Nombre, documento o código" onChange={event => change(setSearch)(event.target.value)} /></label>
      <ContextFilterPanel context="Incidencias" active={Boolean(group || company || payrollType || includeInactive || from !== recentStart() || to !== today())}>
        <div className="attendance-case-filter-fields">
      <label>Desde<input type="date" value={from} max={to} onChange={event => change(setFrom)(event.target.value)} /></label>
      <label>Hasta<input type="date" value={to} min={from} max={today()} onChange={event => change(setTo)(event.target.value)} /></label>
      <GroupSelect value={group} onChange={change(setGroup)} />
      <details className="attendance-extra-filters"><summary>Más filtros{(payrollType || company || includeInactive) ? ' · activos' : ''}</summary>
        <div className="attendance-extra-filters__fields">
          <label>Modalidad<select value={payrollType} onChange={event => change(setPayrollType)(event.target.value)}><option value="">Todas</option><option value="PLANILLA">Planilla</option><option value="RHP">Recibo por honorarios</option></select></label>
          <label>Empresa<input type="search" value={company} onChange={event => change(setCompany)(event.target.value)} placeholder="Empresa exacta" /></label>
          <label className="attendance-timesheet__toggle"><input type="checkbox" checked={includeInactive} onChange={event => { setIncludeInactive(event.target.checked); setPage(1) }} />Incluir inactivos</label>
        </div>
      </details>
        </div>
      </ContextFilterPanel>
      <span className="attendance-case-toolbar__period">{shortDate(from)} — {shortDate(to)}</span>
      <button type="button" className="button button--secondary attendance-case-toolbar__refresh" onClick={refresh} disabled={loading} aria-label="Actualizar incidencias"><Icon name="refresh" size={16} />Actualizar</button>
    </div> : <>
    <div className="attendance-register__filters attendance-register__filters--bar">
      <label>Desde<input type="date" value={from} max={to} onChange={event => change(setFrom)(event.target.value)} /></label>
      <label>Hasta<input type="date" value={to} min={from} max={today()} onChange={event => change(setTo)(event.target.value)} /></label>
      <label>Buscar personal<input type="search" value={search} placeholder="Nombre, documento o código" onChange={event => change(setSearch)(event.target.value)} /></label>
      <GroupSelect value={group} onChange={change(setGroup)} />
      <details className="attendance-extra-filters"><summary>Más filtros{(payrollType || company || includeInactive) ? ' · activos' : ''}</summary>
        <div className="attendance-extra-filters__fields">
          <label>Modalidad<select value={payrollType} onChange={event => change(setPayrollType)(event.target.value)}><option value="">Todas</option><option value="PLANILLA">Planilla</option><option value="RHP">Recibo por honorarios</option></select></label>
          <label>Empresa<input type="search" value={company} onChange={event => change(setCompany)(event.target.value)} placeholder="Empresa exacta" /></label>
          <label className="attendance-timesheet__toggle"><input type="checkbox" checked={includeInactive} onChange={event => { setIncludeInactive(event.target.checked); setPage(1) }} />Incluir inactivos</label>
        </div>
      </details>
      <button type="button" className="button button--secondary attendance-register__refresh attendance-register__refresh--compact" onClick={refresh} disabled={loading}><Icon name="refresh" size={15} />Actualizar</button>
    </div>
    </>}
    {error && <ApiErrorNotice error={error} retry={refresh} />}
    {loading && <SkeletonTable rows={6} />}
    {!loading && data && !data.rows.length && <EmptyState title={status ? 'Sin jornadas para este filtro' : incidents ? 'Sin incidencias en este rango' : 'Sin jornadas para mostrar'} message={status ? 'Selecciona otro indicador o pulsa el actual para ver todas las jornadas.' : 'Prueba otro rango de fechas o cambia los filtros.'} />}
    {incidents && !loading && !!data?.rows.length && <div className="attendance-case-list" role="list" aria-label="Jornadas con incidencias">
      <div className="attendance-case-list__labels" aria-hidden="true"><span>Fecha</span><span>Personal</span><span>Por revisar</span><span>Entrada</span><span>Salida</span><span>Acciones</span></div>
      {data.rows.map(row => {
        const key = `${row.date}-${row.person_id}`
        const opened = expanded === key
        const detailId = `attendance-case-${key}`
        return <article key={key} className={`attendance-case${opened ? ' is-open' : ''}`} role="listitem" aria-label={`${row.name} · ${shortDate(row.date)}`}>
          <div className="attendance-case__row">
            <time className="attendance-case__date" dateTime={row.date}>{shortDate(row.date)}</time>
            <div className="attendance-case__person"><div><strong>{row.name}</strong><small>{GROUP_LABELS[row.group]}</small></div></div>
            <div className="attendance-case__issue">{issueTags(row)}{row.provisional && <small>Jornada en curso · datos provisionales</small>}</div>
            <div className="attendance-case__mark attendance-case__mark--in"><small>Entrada</small>{stamp(row.first_in, true)}</div>
            <div className="attendance-case__mark attendance-case__mark--out"><small>Salida</small>{stamp(row.last_out, true)}</div>
            <button type="button" className="button button--secondary attendance-case__toggle" aria-expanded={opened} aria-controls={detailId}
              aria-label={`${opened ? 'Cerrar' : 'Revisar'} jornada de ${row.name} el ${shortDate(row.date)}`}
              onClick={event => { setAnimateCase(event.detail > 0); setExpanded(opened ? null : key) }}>
              {opened ? 'Cerrar' : 'Revisar'}<Icon name={opened ? 'chevronUp' : 'chevronDown'} size={14} />
            </button>
          </div>
          {opened && <div id={detailId} className={`attendance-case__detail attendance-detail${animateCase ? ' is-entering' : ''}`}>
            <div className="attendance-case__context"><h3>Verifica las marcaciones</h3><p>{row.issues.includes('NO_RECORD') ? 'Todavía no hay marcaciones: comprueba el motivo antes de confirmar una falta.' : 'Compara las marcaciones con el horario. Los registros originales se conservan.'}</p></div>
            <DayEvidence row={row} />
            <div className="attendance-case__actions">
              {canJustify && !!row.issues.length && <button type="button" className="button button--primary" aria-label={`Revisar las incidencias de ${row.name} el ${shortDate(row.date)}`} onClick={event => startResolution(row, row.issues[0], event.currentTarget)}>Registrar revisión</button>}
              {canJustify && <button type="button" className="button button--secondary" aria-label={`Justificar la jornada de ${row.name} el ${shortDate(row.date)}`} onClick={event => { justifyTrigger.current = event.currentTarget; setJustifying(row) }}>Justificar</button>}
              {onOpenTimesheet && <button type="button" className="button button--secondary" onClick={() => onOpenTimesheet(row.date)}>Abrir este día en Tareo<Icon name="forward" size={14} /></button>}
            </div>
          </div>}
        </article>
      })}
    </div>}
    {!incidents && !!data?.rows.length && <div className="data-table-scroll attendance-report-table" role="region" aria-label={title} tabIndex={0}>
      <table className={`data-table attendance-data-table attendance-data-table--history${canJustify ? ' attendance-data-table--with-actions' : ''}`}>
        <colgroup><col className="att-col-date" /><col className="att-col-person" /><col className="att-col-shift attendance-report-shift" /><col className="att-col-time" /><col className="att-col-time" /><col className="att-col-hours" /><col className="att-col-hours" /><col className="att-col-status" />{canJustify && <col className="att-col-action" />}</colgroup>
        <thead><tr><th>Fecha</th><th>Personal</th><th className="attendance-report-shift">Jornada<ShiftScale axis={reportAxis} /></th><th className="is-number">Ingreso</th><th className="is-number">Salida</th><th className="is-number">Jornal</th><th className="is-number">H. extras</th><th>{incidents ? 'Por revisar' : 'Estado'}</th>{canJustify && <th>Acciones</th>}</tr></thead>
        <tbody>{data.rows.map(row => {
          const differs = row.approved_jornal_minutes !== row.jornal_minutes
          const compliance = row.compliance === 'BELOW_EXPECTED' || row.compliance === 'LATE' ? COMPLIANCE[row.compliance] : ''
          const visual = reportShifts.get(`${row.date}-${row.person_id}`)
          return <tr key={`${row.date}-${row.person_id}`}>
            <td><time className="attendance-date" dateTime={row.date}>{shortDate(row.date)}</time></td>
            <td className="attendance-person-name">
              <button type="button" className="attendance-name-button" aria-label={`Ver detalle de ${row.name} el ${shortDate(row.date)}`}
                onClick={event => { detailTrigger.current = event.currentTarget; setDetail(row) }}>{row.name}</button>
              <small className="attendance-register__secondary">{GROUP_LABELS[row.group]} · {row.schedule}</small>
            </td>
            <td className="attendance-report-shift">{visual && <span className="attendance-report-shift__visual">
              <ShiftBar axis={reportAxis} shape={visual.shape}
                now={row.date === today() ? (Date.now() - Date.parse(`${row.date}T00:00:00-05:00`)) / 60_000 : -1}
                label={row.first_in ? `Ingreso ${stamp(row.first_in, true)}; ${visual.shape.open ? 'jornada en curso' : row.last_out ? `salida ${stamp(row.last_out, true)}` : 'salida sin confirmar'}` : row.last_out ? `Salida ${stamp(row.last_out, true)} sin ingreso confirmado` : 'Sin marcaciones; se muestra el horario previsto'} />
              {visual.pendingMinute !== null && <span className="attendance-report-shift__pending" aria-hidden="true"
                style={{ left: `${Math.max(0, Math.min(100, (visual.pendingMinute - reportAxis.from) / (reportAxis.to - reportAxis.from) * 100))}%` }} />}
            </span>}</td>
            <td className="is-number">{stamp(row.first_in, true)}</td>
            <td className="is-number">{stamp(row.last_out, true)}</td>
            <td className="is-number">
              {formatHours(row.approved_jornal_minutes)}
              {row.provisional && <abbr className="attendance-provisional" title="Jornada en curso: la cifra todavía puede cambiar">prov.</abbr>}
              {row.manual_hours && <abbr className="attendance-provisional" title="Horas cargadas a mano al justificar la jornada, no leídas del terminal">a mano</abbr>}
              {differs && <small className="attendance-register__secondary">Calculado {formatHours(row.jornal_minutes)}</small>}
            </td>
            <td className="is-number">{formatHours(row.approved_overtime_minutes)}</td>
            <td className="attendance-status-cell">
              {incidents
                ? issueTags(row)
                : <div className="attendance-tag-list">
                  <StateTag tone={stateTone(row.mark_status || row.status)}>{STATES[row.mark_status || row.status] || row.mark_status || row.status}</StateTag>
                  {row.justification && <StateTag tone="violet">{JUSTIFICATION_LABELS[row.justification.reason]}</StateTag>}
                </div>}
              {!incidents && compliance && <small className="attendance-register__secondary">{compliance}</small>}
            </td>
            {canJustify && <td className="row-actions"><div className="attendance-report-actions">
              <button type="button" className="button button--secondary button--compact" onClick={(event) => { justifyTrigger.current = event.currentTarget; setJustifying(row) }} aria-label={`Justificar la jornada de ${row.name}`}>Justificar</button>
              {incidents && !!row.issues.length && <button type="button" className="button button--secondary button--compact" aria-label={`Revisar las incidencias de ${row.name}`} onClick={() => startResolution(row, row.issues[0])}>Revisar</button>}
            </div></td>}
          </tr>
        })}</tbody>
      </table>
    </div>}
    {data && data.total > 0 && <footer className="attendance-register__pagination" aria-label="Paginación">
      <span role="status">{data.total} jornadas · Página {page} de {Math.max(1, Math.ceil(data.total / data.page_size))}</span>
      <button className="button button--secondary" disabled={page === 1 || loading} onClick={() => setPage(value => value - 1)}>Anterior</button>
      <button className="button button--secondary" disabled={page * data.page_size >= data.total || loading} onClick={() => setPage(value => value + 1)}>Siguiente</button>
    </footer>}
    {detail && <Modal onClose={() => setDetail(null)} returnFocus={detailTrigger.current} labelledBy="attendance-day-detail-title" dialogClassName="attendance-editor-dialog">
      <header className="workspace-modal__header"><h2 id="attendance-day-detail-title">{detail.name} · {shortDate(detail.date)}</h2><button type="button" className="attendance-editor-dialog__close" aria-label="Cerrar detalle" onClick={() => setDetail(null)}><Icon name="close" size={16} /></button></header>
      <div className="workspace-modal__body attendance-detail">
        <DayEvidence row={detail} />
        {(onOpenTimesheet || canJustify) && <div className="attendance-register__pagination">
            {canJustify && <button type="button" className="button button--secondary" onClick={() => { const row = detail; justifyTrigger.current = detailTrigger.current; setDetail(null); setJustifying(row) }}>Justificar</button>}
            {canJustify && incidents && !!detail.issues.length && <button type="button" className="button button--secondary" onClick={() => { const row = detail; resolutionTrigger.current = detailTrigger.current; setDetail(null); startResolution(row, row.issues[0]) }}>Revisar incidencia</button>}
          {onOpenTimesheet && <button type="button" className="button button--secondary" onClick={() => { const day = detail.date; setDetail(null); onOpenTimesheet(day) }}>Abrir este día en Tareo</button>}
        </div>}
      </div>
    </Modal>}
    {resolving && <Modal onClose={() => setResolving(null)} returnFocus={resolutionTrigger.current} labelledBy="attendance-resolution-title" dialogClassName="attendance-editor-dialog" busy={resolutionBusy}>
      <header className="workspace-modal__header"><h2 id="attendance-resolution-title">Revisar · {resolving.row.name} · {shortDate(resolving.row.date)}</h2><button type="button" className="attendance-editor-dialog__close" aria-label="Cerrar revisión" disabled={resolutionBusy} onClick={() => setResolving(null)}><Icon name="close" size={16} /></button></header>
      <div className="workspace-modal__body"><form className="attendance-person-form" onSubmit={saveResolution}>
        <p className="attendance-register__note">La marcación original se conserva; la resolución queda registrada con tu nombre.</p>
        <div className="attendance-register__filters">
          {resolving.row.issues.length > 1
            ? <label>Incidencia<select value={resolving.issue} onChange={event => startResolution(resolving.row, event.target.value)}>{resolving.row.issues.map(issue => <option key={issue} value={issue}>{ISSUES[issue] || issue}</option>)}</select></label>
            : <label>Incidencia<input readOnly value={ISSUES[resolving.issue] || resolving.issue} /></label>}
          <label>Estado<select value={resolutionStatus} onChange={event => setResolutionStatus(event.target.value)}><option value="PENDING">Pendiente</option><option value="REVIEW">En revisión · solicitar corrección</option><option value="RESOLVED">Resuelta</option><option value="DISMISSED">Descartada</option></select></label>
        </div>
        <label className="attendance-day-hours__note">Motivo y evidencia<textarea required maxLength={500} rows={3} value={resolutionNote} onChange={event => setResolutionNote(event.target.value)} /></label>
        {resolutionError && <ApiErrorNotice error={resolutionError} />}
        <div className="attendance-register__pagination"><button className="button button--primary" disabled={resolutionBusy || !resolutionNote.trim()}>{resolutionBusy ? 'Guardando…' : 'Guardar revisión'}</button><button type="button" className="button button--secondary" onClick={() => setResolving(null)}>Cancelar</button></div>
      </form></div>
    </Modal>}
    <details className="attendance-register__note attendance-register__details"><summary>Cómo se calculan las horas</summary>
      <p>Cada persona se calcula con su horario asignado en Personal; sin uno, con el habitual de su grupo (planta: lunes a sábado 07:00–16:00; oficinas: lunes a viernes 08:30–18:30). Las labores empiezan a la hora del horario: llegar antes no suma. Hasta 15 minutos tarde no descuenta; desde el minuto 16 se descuenta media hora. Un turno que termina de madrugada es una sola jornada.</p>
    </details>
    {justifying && <Modal onClose={() => setJustifying(null)} returnFocus={justifyTrigger.current} labelledBy="attendance-justify-title" dialogClassName="attendance-editor-dialog">
      <header className="workspace-modal__header"><h2 id="attendance-justify-title">{justifying.name} · {shortDate(justifying.date)}</h2><button type="button" className="attendance-editor-dialog__close" aria-label="Cerrar formulario" onClick={() => setJustifying(null)}><Icon name="close" size={16} /></button></header>
      <div className="workspace-modal__body"><JustifyForm personId={justifying.person_id} personName={justifying.name} day={justifying.date}
        current={justifying.justification ? {
          personId: justifying.person_id, day: justifying.date, reason: justifying.justification.reason,
          note: justifying.justification.note, jornalMinutes: justifying.justification.jornal_minutes,
          overtimeMinutes: justifying.justification.overtime_minutes, manual: justifying.manual_hours,
          registeredBy: null, updatedAt: null,
        } as AttendanceJustification : undefined}
        onDone={() => { setJustifying(null); refresh() }} /></div>
    </Modal>}
    </section>
  </>
}

type ActiveFilter = 'active' | 'inactive' | 'all'

/**
 * Ficha de una persona al costado de la tabla: se ve a alguien sin entrar a
 * editarlo. Datos de planilla, horario vigente y sus últimas jornadas; editar
 * y dar de baja siguen en sus formularios de siempre.
 */
function PersonFicha({ person, canManage, onClose, onEdit, onStatus, returnFocus }: {
  person: Person
  canManage: boolean
  onClose: () => void
  onEdit: () => void
  onStatus: () => void
  returnFocus?: HTMLElement | null
}) {
  const dialog = useRef<HTMLElement>(null)
  useDialogChrome(dialog, { onClose, returnFocus })
  const facts: [string, string][] = [
    ['Modalidad', person.payroll_type ? PAYROLL_LABELS[person.payroll_type] : 'Sin registrar'],
    ['Categoría', person.worker_category ? CATEGORY_LABELS[person.worker_category] : 'Sin registrar'],
    ['Empresa', person.report_company || 'Sin registrar'],
    ['Contrato', person.report_contract || 'Sin registrar'],
    ['Cumpleaños', birthday(person.birth_date) || 'Sin registrar'],
    ['Última marcación', stamp(person.last_event_at)],
  ]
  return <div className="attendance-drawer attendance-drawer--side" role="presentation" onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <aside ref={dialog} tabIndex={-1} className="attendance-drawer__panel" role="dialog" aria-modal="true" aria-labelledby="attendance-ficha-title">
      <header className="attendance-drawer__head">
        <span className={`attendance-avatar${person.active ? ' is-in' : ''}`} aria-hidden="true">{initialsOf(person.name)}</span>
        <div className="attendance-drawer__who">
          <h2 id="attendance-ficha-title">{person.name}</h2>
          <p>{GROUP_LABELS[person.group]}{person.position ? ` · ${person.position}` : ''}</p>
          <p className="attendance-drawer__meta">Código {person.hikvision_person_id}{person.document ? ` · DNI ${person.document}` : ''}</p>
        </div>
        <StateTag tone={person.active ? 'green' : 'neutral'}>{person.active ? 'Activo' : 'Inactivo'}</StateTag>
        <button type="button" className="attendance-drawer__close" onClick={onClose} aria-label="Cerrar ficha"><Icon name="close" /></button>
      </header>
      <div className="attendance-drawer__body attendance-ficha">
        {!person.active && <p className="attendance-ficha__inactive">Inactivo desde {person.inactive_since ? shortDate(person.inactive_since) : 'fecha no registrada'}{person.inactive_reason ? ` · ${person.inactive_reason}` : ''}. Sus marcaciones y horas se conservan.</p>}
        <section className="attendance-ficha__section" aria-labelledby="attendance-ficha-data">
          <h3 id="attendance-ficha-data">Datos</h3>
          <dl className="attendance-ficha__facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </section>
        <section className="attendance-ficha__section" aria-labelledby="attendance-ficha-shift">
          <h3 id="attendance-ficha-shift">Horario</h3>
          <p className="attendance-ficha__shift"><strong>{person.current_schedule || 'Sin horario'}</strong></p>
          {person.shift_assignments?.length
            ? <ul className="attendance-ficha__shifts">{person.shift_assignments.map(shift => <li key={shift.id}><strong>{shift.schedule_name}</strong> · {shortDate(shift.starts_on)} a {shift.ends_on ? shortDate(shift.ends_on) : 'sin fecha de fin'}</li>)}</ul>
            : <p className="attendance-register__secondary">Habitual del grupo: no tiene horario propio.</p>}
        </section>
        <section className="attendance-ficha__section" aria-labelledby="attendance-ficha-history">
          <h3 id="attendance-ficha-history">Últimas jornadas</h3>
          <PersonHistory personId={person.id} />
        </section>
      </div>
      {canManage && <footer className="attendance-ficha__actions">
        <button type="button" className="button button--secondary" onClick={onEdit}><Icon name="edit" size={14} />Editar ficha</button>
        <button type="button" className="button button--secondary" onClick={onStatus}>{person.active ? 'Desactivar' : 'Reactivar'}</button>
      </footer>}
    </aside>
  </div>
}

export function AttendancePeople() {
  const { data, loading, error, refresh } = useResource<Person[]>('/api/v1/attendance/people')
  const schedules = useResource<Schedule[]>('/api/v1/attendance/schedules')
  const assignable = (schedules.data || []).filter(item => item.active)
  const canManage = useCan('attendance.manage')
  const [search, setSearch] = useAttendancePreference('people.search', '')
  const [group, setGroup] = useAttendancePreference('people.group', '')
  const [active, setActive] = useAttendancePreference<ActiveFilter>('people.active', 'active')
  const [statusEditing, setStatusEditing] = useState<Person | null>(null)
  const [statusReason, setStatusReason] = useState('')
  const [effectiveOn, setEffectiveOn] = useState(today)
  const [editing, setEditing] = useState<Person | null>(null)
  const editTrigger = useRef<HTMLElement | null>(null)
  const [fichaId, setFichaId] = useState<number | null>(null)
  const fichaTrigger = useRef<HTMLElement | null>(null)
  const ficha = fichaId === null ? null : data?.find(person => person.id === fichaId) || null
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => { if (editing) formRef.current?.focus({ preventScroll: true }) }, [editing?.id])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const [scheduleId, setScheduleId] = useState<number | null>(null)
  const [shiftStart, setShiftStart] = useState(today)
  const [shiftEnd, setShiftEnd] = useState('')
  const [shiftEditingId, setShiftEditingId] = useState<number | null>(null)
  const query = search.toLocaleLowerCase()
  const matching = data?.filter(person => `${person.name} ${person.document} ${person.hikvision_person_id}`.toLocaleLowerCase().includes(query)) || []
  const inGroup = matching.filter(person => !group || person.group === group)
  const rows = inGroup.filter(person => active === 'all' || person.active === (active === 'active'))
  const byState = matching.filter(person => active === 'all' || person.active === (active === 'active'))
  const groupCounts = Object.fromEntries(GROUP_ORDER.map(key => [key, byState.filter(person => person.group === key).length]))
  const inactiveCount = inGroup.filter(person => !person.active).length
  function startEdit(person: Person, trigger?: HTMLElement | null) {
    if (trigger) editTrigger.current = trigger
    setFichaId(null); setEditing({ ...person }); setShiftEditingId(null); setShiftEnd(''); setScheduleId(null); setSaveError(null); setNotice('')
  }
  function openStatus(person: Person, trigger?: HTMLElement | null) {
    if (trigger) editTrigger.current = trigger
    setFichaId(null); setEditing(null); setStatusEditing(person); setStatusReason(''); setEffectiveOn(today()); setSaveError(null)
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!editing) return
    setSaving(true); setSaveError(null)
    try {
      await patchJson(`/api/v1/attendance/people/${editing.id}`, {
        name: editing.name, document: editing.document, attendance_group: editing.group,
        position: editing.position,
        report_company: editing.report_company, report_contract: editing.report_contract,
        payroll_type: editing.payroll_type || '', worker_category: editing.worker_category || '',
        birth_date: editing.birth_date || '',
      })
      setEditing(null); setNotice('Datos del personal guardados.'); refresh()
    } catch (reason) { setSaveError(reason as Error) } finally { setSaving(false) }
  }
  async function changeStatus(event: FormEvent) {
    event.preventDefault()
    if (!statusEditing || !statusReason.trim()) return
    setSaving(true); setSaveError(null)
    try {
      await patchJson(`/api/v1/attendance/people/${statusEditing.id}`, {
        active: !statusEditing.active, status_reason: statusReason.trim(), effective_on: effectiveOn,
      })
      setNotice(`${statusEditing.name}: ${statusEditing.active ? 'baja' : 'reactivación'} registrada.`)
      if (statusEditing.active && active === 'active') setActive('all')
      setStatusEditing(null); setStatusReason(''); refresh()
    } catch (reason) { setSaveError(reason as Error) } finally { setSaving(false) }
  }
  async function saveShift(event: FormEvent) {
    event.preventDefault()
    if (!editing) return
    setSaving(true); setSaveError(null)
    const path = `/api/v1/attendance/people/${editing.id}/shifts`
    const payload = { schedule_id: scheduleId ?? assignable[0]?.id, starts_on: shiftStart, ends_on: shiftEnd || null }
    try {
      if (shiftEditingId) await patchJson(`${path}/${shiftEditingId}`, payload)
      else await postJson(path, payload)
      setNotice('Horario asignado. Las jornadas de esas fechas se calculan con él.')
      setShiftEditingId(null); setShiftEnd(''); refresh()
      setEditing(null)
    } catch (reason) { setSaveError(reason as Error) } finally { setSaving(false) }
  }
  async function removeShift(shift: ShiftAssignment) {
    if (!editing) return
    setSaving(true); setSaveError(null)
    try {
      await deleteJson(`/api/v1/attendance/people/${editing.id}/shifts/${shift.id}`)
      setEditing({ ...editing, shift_assignments: editing.shift_assignments.filter(item => item.id !== shift.id) })
      setShiftEditingId(null); setNotice('Horario quitado. Se aplicará el horario habitual del grupo.'); refresh()
    } catch (reason) { setSaveError(reason as Error) } finally { setSaving(false) }
  }
  return <section className="workspace-panel attendance-register" aria-label="Personal de asistencia">
    <h2 className="sr-only">Personal de asistencia</h2>
    {!canManage && <p className="attendance-register__lead">Solo consulta. La edición corresponde a RR. HH. y al administrador del sistema.</p>}
    {notice && <p role="status" className="attendance-register__notice">{notice}</p>}
    <div className="attendance-register__filters attendance-register__filters--bar">
      <label>Buscar personal<input type="search" placeholder="Nombre, documento o código" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <GroupSelect value={group} onChange={setGroup} counts={groupCounts} />
      <Segmented label="Estado" value={active} onChange={setActive} options={[
        { value: 'active', label: 'Activos', count: inGroup.length - inactiveCount },
        { value: 'inactive', label: 'Inactivos', count: inactiveCount },
        { value: 'all', label: 'Todos', count: inGroup.length },
      ]} />
      <button className="button button--secondary attendance-register__refresh" disabled={loading} onClick={refresh}><Icon name="refresh" size={15} />Actualizar</button>
    </div>
    {error && <ApiErrorNotice error={error} retry={refresh} />}
    {loading && <SkeletonTable rows={6} />}
    {!loading && data && !rows.length && <EmptyState title={active === 'inactive' ? 'Nadie está inactivo' : 'Sin personal para mostrar'} message={active === 'inactive' ? 'Las bajas registradas aparecen aquí, con su fecha y motivo.' : 'Cambia los filtros o solicita la sincronización desde Terminales.'} />}
    {!!rows.length && <div className="data-table-scroll" role="region" aria-label="Lista de personal" tabIndex={0}><table className={`data-table attendance-data-table attendance-data-table--people${canManage ? ' attendance-data-table--with-actions' : ''}`}><colgroup><col className="att-col-person" /><col className="att-col-document" /><col className="att-col-group" /><col className="att-col-position" /><col className="att-col-company" /><col className="att-col-shift" /><col className="att-col-people-status" /><col className="att-col-last" />{canManage && <col className="att-col-action" />}</colgroup>
      <thead><tr><th>Personal</th><th>Documento</th><th>Grupo</th><th>Puesto</th><th>Modalidad</th><th>Horario</th><th>Estado</th><th>Última marcación</th>{canManage && <th><span className="sr-only">Acciones</span></th>}</tr></thead>
      <tbody>{rows.map(person => <tr key={person.id} className={[person.active ? '' : 'is-inactive', fichaId === person.id ? 'is-selected' : ''].filter(Boolean).join(' ') || undefined}>
        <td className="attendance-person-name"><button type="button" className="attendance-name-button" aria-label={`Ver ficha de ${person.name}`} onClick={event => { fichaTrigger.current = event.currentTarget; setFichaId(person.id) }}>{person.name}</button><small className="attendance-register__secondary">Código {person.hikvision_person_id}</small></td>
        <td>{person.document || '—'}</td>
        <td>{person.group === 'UNASSIGNED' ? <StateTag tone="amber">Sin asignar</StateTag> : GROUP_LABELS[person.group]}</td>
        <td>{person.position || '—'}</td>
        <td>{person.payroll_type ? PAYROLL_LABELS[person.payroll_type] : 'Sin modalidad'}<small className="attendance-register__secondary">{[person.worker_category && CATEGORY_LABELS[person.worker_category], person.report_company || person.report_contract, person.active && person.birth_date && `Cumpleaños ${birthday(person.birth_date).slice(0, 5)}`].filter(Boolean).join(' · ') || '—'}</small></td>
        <td>{person.current_schedule || '—'}<small className="attendance-register__secondary">{person.shift_assignments?.length ? `${person.shift_assignments.length} periodo(s) asignado(s)` : 'Habitual del grupo'}</small></td>
        <td><StateTag tone={person.active ? 'green' : 'neutral'}>{person.active ? 'Activo' : 'Inactivo'}</StateTag>{!person.active && <small className="attendance-register__secondary">{person.inactive_since ? `Desde ${shortDate(person.inactive_since)}` : 'Sin fecha registrada'}{person.inactive_reason ? ` · ${person.inactive_reason}` : ''}</small>}</td>
        <td>{stamp(person.last_event_at)}</td>
        {canManage && <td className="row-actions">
          <RowActionMenu label={person.name}>
          <button className="button button--secondary button--compact" aria-label={`Editar a ${person.name}`} disabled={saving} onClick={(event) => startEdit(person, event.currentTarget)}><Icon name="edit" size={14} />Editar<span className="sr-only"> a {person.name}</span></button>
          <button type="button" className="button button--secondary button--compact" disabled={saving} onClick={event => openStatus(person, event.currentTarget)}>{person.active ? 'Desactivar' : 'Reactivar'}<span className="sr-only"> a {person.name}</span></button>
          </RowActionMenu>
        </td>}
      </tr>)}</tbody>
    </table></div>}
    {ficha && <PersonFicha person={ficha} canManage={canManage} returnFocus={fichaTrigger.current} onClose={() => setFichaId(null)}
      onEdit={() => startEdit(ficha, fichaTrigger.current)} onStatus={() => openStatus(ficha, fichaTrigger.current)} />}
    {editing && <Modal onClose={() => setEditing(null)} returnFocus={editTrigger.current} busy={saving} labelledBy="attendance-person-editor-title" dialogClassName="attendance-editor-dialog attendance-editor-dialog--person">
      <header className="workspace-modal__header"><h2 id="attendance-person-editor-title">{editing.name} · {editing.hikvision_person_id}</h2><button type="button" className="attendance-editor-dialog__close" aria-label="Cerrar formulario" disabled={saving} onClick={() => setEditing(null)}><Icon name="close" size={16} /></button></header>
      <div className="workspace-modal__body attendance-person-editor">
        <section className="attendance-person-state" aria-label="Estado de la persona">
          <div>
            <StateTag tone={editing.active ? 'green' : 'neutral'}>{editing.active ? 'Activo' : 'Inactivo'}</StateTag>
            <p>{editing.active
              ? 'Aparece en Hoy, el tareo, los reportes y los cumpleaños.'
              : `Desde ${editing.inactive_since ? shortDate(editing.inactive_since) : 'fecha no registrada'}${editing.inactive_reason ? ` · ${editing.inactive_reason}` : ''}. Sus marcaciones y horas se conservan.`}</p>
          </div>
          <button type="button" className={`button ${editing.active ? 'button--secondary' : 'button--primary'}`} disabled={saving} onClick={() => openStatus(editing)}>{editing.active ? 'Desactivar persona' : 'Reactivar persona'}</button>
        </section>

        <form id="attendance-person-data" ref={formRef} tabIndex={-1} className="attendance-person-editor__form" onSubmit={save} aria-label={`Editar a ${editing.name}`}>
          <fieldset className="attendance-fieldset">
            <legend>Identificación</legend>
            <div className="attendance-field-grid">
              <label className="is-wide">Nombre<input required maxLength={120} value={editing.name} onChange={event => setEditing({ ...editing, name: event.target.value })} /></label>
              <label>Documento<input maxLength={20} value={editing.document} placeholder="DNI o CE" onChange={event => setEditing({ ...editing, document: event.target.value })} /></label>
              <label>Grupo<select value={editing.group} onChange={event => setEditing({ ...editing, group: event.target.value as AttendanceGroup })}>{GROUP_ORDER.map(value => <option key={value} value={value}>{GROUP_LABELS[value]}</option>)}</select>{editing.group === 'PRODUCTION' && <small className="field__hint">Al guardar también queda en Personal de producción, sin puesto.</small>}</label>
              <label>Puesto<input maxLength={120} value={editing.position || ''} onChange={event => setEditing({ ...editing, position: event.target.value })} /></label>
              <label>Cumpleaños<input type="date" value={editing.birth_date || ''} max={today()} onChange={event => setEditing({ ...editing, birth_date: event.target.value || null })} /></label>
            </div>
          </fieldset>
          <fieldset className="attendance-fieldset">
            <legend>Planilla y reportes</legend>
            <div className="attendance-field-grid">
              <label>Modalidad<select value={editing.payroll_type || ''} onChange={event => setEditing({ ...editing, payroll_type: (event.target.value || null) as Person['payroll_type'] })}><option value="">Sin registrar</option><option value="PLANILLA">Planilla</option><option value="RHP">Recibo por honorarios</option></select></label>
              <label>Categoría<select value={editing.worker_category || ''} onChange={event => setEditing({ ...editing, worker_category: (event.target.value || null) as Person['worker_category'] })}><option value="">Sin registrar</option><option value="OBRERO">Obrero</option><option value="EMPLEADO">Empleado</option><option value="VIGILANTE">Vigilante</option></select></label>
              <span aria-hidden="true" />
              <label>Empresa para reporte<input maxLength={120} value={editing.report_company || ''} placeholder="TSM SAC, TSMG SAC…" onChange={event => setEditing({ ...editing, report_company: event.target.value })} /></label>
              <label className="is-wide">Contrato para reporte<input maxLength={80} value={editing.report_contract || ''} onChange={event => setEditing({ ...editing, report_contract: event.target.value })} /></label>
            </div>
          </fieldset>
        </form>

        <section className="attendance-fieldset" aria-label={`Horario de ${editing.name}`}>
          <h3 className="attendance-fieldset__title">Horario</h3>
          <p className="attendance-fieldset__hint">Hoy rige <strong>{editing.current_schedule}</strong>. Un horario especial —turno noche, otra hora de ingreso— se asigna con su vigencia; fuera de esas fechas vale el habitual del grupo.</p>
          {!!editing.shift_assignments?.length && <ul className="attendance-shift-list">{editing.shift_assignments.map(shift => <li key={shift.id}>
            <span><strong>{shift.schedule_name}</strong> · {shortDate(shift.starts_on)} a {shift.ends_on ? shortDate(shift.ends_on) : 'sin fecha de fin'}</span>
            <span className="attendance-shift-actions"><button type="button" className="button button--secondary button--compact" disabled={saving} onClick={() => { setShiftEditingId(shift.id); setScheduleId(shift.schedule_id); setShiftStart(shift.starts_on); setShiftEnd(shift.ends_on || '') }}>Editar periodo</button><button type="button" className="button button--secondary button--compact" disabled={saving} onClick={() => void removeShift(shift)}>Quitar</button></span>
          </li>)}</ul>}
          <form className="attendance-shift-form" onSubmit={saveShift} aria-label={`Asignar horario a ${editing.name}`}>
            <label>Horario<select required value={scheduleId ?? assignable[0]?.id ?? ''} onChange={event => setScheduleId(Number(event.target.value))}>{assignable.map(item => <option key={item.id} value={item.id}>{item.name} · {item.summary}</option>)}</select></label>
            <label>Desde<input type="date" required value={shiftStart} onChange={event => setShiftStart(event.target.value)} /></label>
            <label><span>Hasta <small>(opcional)</small></span><input type="date" min={shiftStart} value={shiftEnd} onChange={event => setShiftEnd(event.target.value)} /></label>
            <div className="attendance-shift-form__actions">
              <button className="button button--secondary" disabled={saving || !assignable.length}>{saving ? 'Guardando…' : shiftEditingId ? 'Actualizar periodo' : 'Asignar horario'}</button>
              {shiftEditingId && <button type="button" className="button button--secondary" onClick={() => { setShiftEditingId(null); setShiftEnd('') }}>Cancelar</button>}
            </div>
          </form>
        </section>
      </div>
      <footer className="workspace-modal__footer attendance-person-editor__footer">
        {saveError && <ApiErrorNotice error={saveError} />}
        <button type="button" className="button button--secondary" disabled={saving} onClick={() => setEditing(null)}>Cancelar</button>
        <button type="submit" form="attendance-person-data" className="button button--primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar cambios'}</button>
      </footer>
    </Modal>}
    {statusEditing && <Modal onClose={() => setStatusEditing(null)} returnFocus={editTrigger.current} busy={saving} labelledBy="attendance-status-title" dialogClassName="attendance-editor-dialog">
      <header className="workspace-modal__header"><h2 id="attendance-status-title">{statusEditing.active ? 'Desactivar' : 'Reactivar'} a {statusEditing.name}</h2><button type="button" className="attendance-editor-dialog__close" aria-label="Cerrar formulario" disabled={saving} onClick={() => setStatusEditing(null)}><Icon name="close" size={16} /></button></header>
      <div className="workspace-modal__body"><form className="attendance-person-form" onSubmit={changeStatus}>
        <p className="attendance-register__note">{statusEditing.active ? 'Deja de aparecer en Hoy, el tareo, los totales y los cumpleaños. Sus marcaciones y horas se conservan, y una marcación nueva no lo reactiva.' : 'Vuelve a aparecer con sus datos y horas conservados.'}</p>
        <div className="attendance-register__filters">
          <label>Vigente desde<input type="date" required max={today()} value={effectiveOn} onChange={event => setEffectiveOn(event.target.value)} /></label>
        </div>
        <label className="attendance-day-hours__note">Motivo<textarea required maxLength={500} rows={3} value={statusReason} placeholder={statusEditing.active ? 'Por ejemplo: renuncia, fin de contrato' : 'Por ejemplo: reingreso'} onChange={event => setStatusReason(event.target.value)} /></label>
        {saveError && <ApiErrorNotice error={saveError} />}
        <div className="attendance-register__pagination"><button className={`button ${statusEditing.active ? 'button--danger' : 'button--primary'}`} disabled={saving || !statusReason.trim()}>{saving ? 'Guardando…' : statusEditing.active ? 'Confirmar baja' : 'Confirmar reactivación'}</button><button type="button" className="button button--secondary" onClick={() => setStatusEditing(null)}>Cancelar</button></div>
      </form></div>
    </Modal>}
  </section>
}

export function AttendanceDevices() {
  const { data, loading, error, refresh } = useResource<Device[]>('/api/v1/attendance/devices')
  const canManage = useCan(ATTENDANCE_DEVICES_PERMISSION)
  const [busy, setBusy] = useState<number | null>(null)
  const [actionError, setActionError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  async function sync(device: Device) {
    setBusy(device.id); setActionError(null); setNotice('')
    try {
      await postJson(`/api/v1/attendance/devices/${device.id}/sync`, {})
      setNotice(`Sincronización solicitada a ${device.name}. El agente la ejecutará al conectarse.`); refresh()
    } catch (reason) { setActionError(reason as Error) } finally { setBusy(null) }
  }
  return <section className="workspace-panel attendance-register" aria-label="Terminales de asistencia">
    <h2 className="sr-only">Terminales de asistencia</h2>
    <div className="attendance-register__intro"><p className="attendance-register__lead">«Sincronizar personal» trae el padrón del terminal al sistema; nunca reactiva una baja.</p><button className="button button--secondary" disabled={loading} onClick={refresh}><Icon name="refresh" size={15} />Actualizar</button></div>
    {notice && <p className="attendance-register__notice" role="status">{notice}</p>}
    {(error || actionError) && <ApiErrorNotice error={(error || actionError)!} retry={refresh} />}
    {loading && <SkeletonTable rows={3} />}
    {!loading && data?.length === 0 && <EmptyState title="Sin terminales registrados" message="El administrador del sistema debe registrar y vincular el equipo Hikvision." />}
    {!!data?.length && <div className="data-table-scroll" role="region" aria-label="Lista de terminales" tabIndex={0}><table className={`data-table attendance-data-table attendance-data-table--devices${canManage ? ' attendance-data-table--with-actions' : ''}`}><colgroup><col className="att-col-device" /><col className="att-col-location" /><col className="att-col-contact" /><col className="att-col-contact" /><col className="att-col-people-status" /><col className="att-col-diagnostic" /><col className="att-col-sync" />{canManage && <col className="att-col-device-action" />}</colgroup>
      <thead><tr><th>Equipo</th><th>Ubicación</th><th>Último contacto</th><th>Última marcación</th><th>Agente</th><th>Equipo</th><th>Personal del equipo</th>{canManage && <th><span className="sr-only">Acciones</span></th>}</tr></thead>
      <tbody>{data.map(device => <tr key={device.id}>
        <td className="attendance-person-name">{device.name}<small className="attendance-register__secondary">Hikvision · {device.model}</small></td><td>{device.location || 'Sin ubicación'}</td>
        <td>{stamp(device.last_seen_at)}</td><td>{stamp(device.last_event_at)}</td>
        <td><StateTag tone={!device.active ? 'neutral' : device.status === 'ONLINE' ? 'green' : 'amber'}>{!device.active ? 'Inactivo' : device.status === 'ONLINE' ? 'En línea' : 'Sin contacto'}</StateTag></td>
        <td>{device.agent_status ? DIAGNOSTICS[device.agent_status] || 'Sin diagnóstico' : device.paired ? 'Esperando reporte del agente' : 'Pendiente de vincular'}<small className="attendance-register__secondary">{device.agent_reported_at ? `Reportado ${stamp(device.agent_reported_at)}` : 'Requiere el agente actualizado'}</small></td>
        <td>{syncLabel(device)}<small className="attendance-register__secondary">{device.sync_requested_at ? `Solicitada ${stamp(device.sync_requested_at)}` : ''}{device.sync_completed_at ? ` · terminada ${stamp(device.sync_completed_at)}` : ''}{device.sync_completed_at && device.sync_created_count != null ? ` · ${device.sync_created_count} nuevas, ${device.sync_updated_count ?? 0} actualizadas` : ''}</small></td>
        {canManage && <td className="row-actions"><RowActionMenu label={device.name}><button className="button button--secondary button--compact" disabled={busy !== null || (pendingSync(device) && !syncExpired(device) && !syncFailed(device)) || !device.active || !device.paired} onClick={() => void sync(device)}><Icon name="refresh" size={14} />{busy === device.id ? 'Solicitando…' : syncExpired(device) || syncFailed(device) ? 'Reintentar sincronización' : 'Sincronizar personal'}</button></RowActionMenu></td>}
      </tr>)}</tbody></table></div>}
  </section>
}
