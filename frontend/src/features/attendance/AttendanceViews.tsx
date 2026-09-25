import { useEffect, useRef, useState, type FormEvent } from 'react'
import { deleteJson, getJson, patchJson, postJson, putJson } from '../../shared/api/client'
import { useCan } from '../../shared/session'
import { ApiErrorNotice, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import { Modal } from '../../shared/ui/Modal'
import { JustifyForm } from './components/JustifyForm'
import { pollWhileVisible } from './polling'
import {
  ATTENDANCE_DEVICES_PERMISSION, ATTENDANCE_JUSTIFY_PERMISSION,
  GROUP_LABELS, GROUP_ORDER, JUSTIFICATION_LABELS,
  type AttendanceGroup, type AttendanceJustification, type JustificationReason,
} from './types'
import { formatHours } from './workday'
import { DailyStatusChart, DistributionBars, InsightStrip, StateTag, type DailyStatus, type DistributionItem, type VisualTone } from './AttendanceVisuals'
import type { Schedule } from './AttendanceSchedules'
import { useAttendancePreference } from './useAttendancePreference'

export type AttendanceView = 'today' | 'timesheet' | 'history' | 'calendar' | 'people' | 'schedules' | 'devices' | 'incidents' | 'exports'
export const ATTENDANCE_VIEWS: [AttendanceView, string][] = [
  ['today', 'Hoy'], ['timesheet', 'Tareo'], ['history', 'Histórico'], ['calendar', 'Calendario'], ['exports', 'Reportes'],
  ['people', 'Personal'], ['schedules', 'Horarios'], ['devices', 'Terminales'], ['incidents', 'Incidencias'],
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
  schedule: string; expected_minutes: number; raw_issues: string[]
  approved_jornal_minutes: number; approved_overtime_minutes: number
  adjustment: { note: string; updated_at: string | null } | null
  marks: { id: string; occurred_at: string; event_type: 'IN' | 'OUT'; source: string; device_name?: string | null; duplicate: boolean; inactive_at_ingest?: boolean }[]
  incident_resolutions: Record<string, { status: string; note: string; reviewed_by: string | null; updated_at: string | null }>
}
interface Report { rows: DayRow[]; total: number; page: number; page_size: number
  summary?: { statuses: Record<string, number>; issues: Record<string, number>; people: number; expected_minutes?: number; calculated_minutes?: number; timesheet_minutes?: number }
  daily?: DailyStatus[]
  people_summary?: { person_id: number; name: string; group: AttendanceGroup; days: number; expected_minutes: number; calculated_jornal_minutes: number; approved_jornal_minutes: number; approved_overtime_minutes: number; to_review: number }[]
}
const STATES: Record<string, string> = {
  NO_RECORD: 'Sin registro', UNSCHEDULED: 'Sin jornada programada', OPEN: 'En curso',
  COMPLETE: 'Marcaciones completas', INCOMPLETE: 'Marcaciones incompletas', JUSTIFIED: 'Justificada',
}
const COMPLIANCE: Record<string, string> = {
  NOT_SCHEDULED: 'Sin jornada prevista', PENDING: 'Por verificar',
  BELOW_EXPECTED: 'Menos horas de las previstas', LATE: 'Ingreso tardío', MET: 'Horas previstas cubiertas',
}
const ISSUES: Record<string, string> = {
  MISSING_IN: 'Falta ingreso', MISSING_OUT: 'Falta salida', REPEATED_IN: 'Ingresos consecutivos',
  OUT_BEFORE_IN: 'Salida anterior al ingreso', DUPLICATE_MARK: 'Marcación duplicada',
  LATE: 'Ingreso tardío', NO_RECORD: 'Sin registro por verificar', INACTIVE_MARK: 'Marcación recibida durante baja',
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

function GroupSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label>Grupo<select value={value} onChange={event => onChange(event.target.value)}>
    <option value="">Todos los grupos</option>
    {GROUP_ORDER.map(group => <option key={group} value={group}>{GROUP_LABELS[group]}</option>)}
  </select></label>
}

export function AttendanceReport({ incidents = false, onOpenTimesheet }: { incidents?: boolean; onOpenTimesheet?: (date: string) => void }) {
  const canJustify = useCan(ATTENDANCE_JUSTIFY_PERMISSION)
  const [justifying, setJustifying] = useState<DayRow | null>(null)
  const justifyTrigger = useRef<HTMLElement | null>(null)
  const prefix = incidents ? 'incidents' : 'history'
  const [from, setFrom] = useAttendancePreference(`${prefix}.from`, recentStart)
  const [to, setTo] = useAttendancePreference(`${prefix}.to`, today)
  const [group, setGroup] = useAttendancePreference(`${prefix}.group`, '')
  const [search, setSearch] = useAttendancePreference(`${prefix}.search`, '')
  const [status, setStatus] = useAttendancePreference(`${prefix}.status`, '')
  const [includeInactive, setIncludeInactive] = useAttendancePreference(`${prefix}.inactive`, false)
  const [payrollType, setPayrollType] = useAttendancePreference(`${prefix}.payroll`, '')
  const [company, setCompany] = useAttendancePreference(`${prefix}.company`, '')
  const [mode, setMode] = useAttendancePreference<'days' | 'people'>(`${prefix}.mode`, 'days')
  useEffect(() => {
    const day = new URLSearchParams(window.location.search).get('attendance_day')
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
      setFrom(day); setTo(day); setPage(1)
      const url = new URL(window.location.href); url.searchParams.delete('attendance_day')
      window.history.replaceState(window.history.state, '', url)
    }
  }, [])
  const [detail, setDetail] = useState<DayRow | null>(null)
  const [resolving, setResolving] = useState<{ row: DayRow; issue: string } | null>(null)
  const [resolutionStatus, setResolutionStatus] = useState('REVIEW')
  const [resolutionNote, setResolutionNote] = useState('')
  const [resolutionBusy, setResolutionBusy] = useState(false)
  const [resolutionError, setResolutionError] = useState<Error | null>(null)
  const [page, setPage] = useState(1)
  const params = new URLSearchParams({ from, to, group, search, payroll_type: payrollType, company, include_inactive: String(includeInactive), page: String(page), page_size: '50',
    ...(incidents ? { incidents: 'true', issue: status } : { status }) })
  const { data, loading, error, refresh } = useResource<Report>(`/api/v1/attendance/history?${params}`)
  const change = (setter: (value: string) => void) => (value: string) => { setter(value); setPage(1) }
  const title = incidents ? 'Incidencias por revisar' : 'Histórico de asistencia'
  const summary = data?.summary
  const statusCounts = summary?.statuses || {}
  const issueCounts = summary?.issues || {}
  const issueItems: DistributionItem[] = Object.entries(ISSUES).map(([key, label]) => ({
    key, label, value: issueCounts[key] || 0, tone: key === 'LATE' ? 'blue' : 'amber',
  }))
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
  return <section className="workspace-panel attendance-register" aria-label={title}>
    <h2 className="sr-only">{title}</h2>
    <p className="attendance-register__note">{incidents
      ? 'Revisión de marcaciones incompletas e ingresos tardíos según el horario actual, con 5 minutos de tolerancia. Sin registro no significa ausencia.'
      : 'Consulta hasta 31 días por rango. Las horas en curso son provisionales; en jornadas pasadas sin salida solo se suman tramos completos.'} Hora de Perú.</p>
    <div className="attendance-register__filters attendance-register__filters--bar">
      <label>Desde<input type="date" value={from} max={to} onChange={event => change(setFrom)(event.target.value)} /></label>
      <label>Hasta<input type="date" value={to} min={from} max={today()} onChange={event => change(setTo)(event.target.value)} /></label>
      <label>Buscar personal<input type="search" value={search} placeholder="Nombre, documento o código" onChange={event => change(setSearch)(event.target.value)} /></label>
      <GroupSelect value={group} onChange={change(setGroup)} />
      <label>Modalidad<select value={payrollType} onChange={event => change(setPayrollType)(event.target.value)}><option value="">Todas</option><option value="PLANILLA">Planilla</option><option value="RHP">Recibo por honorarios</option></select></label>
      <label>Empresa<input type="search" value={company} onChange={event => change(setCompany)(event.target.value)} placeholder="Empresa exacta" /></label>
      <label className="attendance-timesheet__toggle"><input type="checkbox" checked={includeInactive} onChange={event => { setIncludeInactive(event.target.checked); setPage(1) }} />Incluir inactivos</label>
      <label>{incidents ? 'Incidencia' : 'Estado'}<select value={status} onChange={event => change(setStatus)(event.target.value)}>
        <option value="">{incidents ? 'Todas las incidencias' : 'Todos los estados'}</option>
        {Object.entries(incidents ? ISSUES : STATES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <button className="button button--secondary attendance-register__refresh" onClick={refresh} disabled={loading}><Icon name="refresh" size={15} />Actualizar lista</button>
    </div>
    {!incidents && <div className="attendance-register__pagination" role="group" aria-label="Presentación del histórico"><button type="button" className="button button--secondary" aria-pressed={mode === 'days'} onClick={() => setMode('days')}>Detalle por jornada</button><button type="button" className="button button--secondary" aria-pressed={mode === 'people'} onClick={() => setMode('people')}>Resumen por persona</button></div>}
    {error && <ApiErrorNotice error={error} retry={refresh} />}
    {loading && <SkeletonTable rows={6} />}
    {!loading && data && <InsightStrip label={incidents ? 'Resumen de incidencias' : 'Resumen del histórico'} items={incidents ? [
      { label: 'Jornadas por revisar', value: data.total },
      { label: 'Personas', value: summary?.people ?? '—' },
      { label: 'Falta salida', value: issueCounts.MISSING_OUT ?? 0, tone: 'amber' },
      { label: 'Ingresos tardíos', value: issueCounts.LATE ?? 0 },
    ] : [
      { label: 'Jornadas', value: data.total },
      { label: 'Completas', value: statusCounts.COMPLETE ?? 0 },
      { label: 'En curso', value: statusCounts.OPEN ?? 0 },
      { label: 'Incompletas', value: statusCounts.INCOMPLETE ?? 0, tone: 'amber' },
      { label: 'Sin registro', value: statusCounts.NO_RECORD ?? 0, hint: 'Por verificar' },
    ]} />}
    {!incidents && !loading && summary && <p className="attendance-register__note">Totales del rango: previstas {formatHours(summary.expected_minutes || 0)} · calculadas {formatHours(summary.calculated_minutes || 0)} · para tareo {formatHours(summary.timesheet_minutes || 0)}. Las cifras para tareo incluyen ajustes aunque el periodo aún esté en borrador.</p>}
    {!loading && data && data.total > 0 && (incidents
      ? <section className="attendance-chart-panel" aria-label="Tipos de incidencia"><header className="attendance-chart-panel__head"><div><h3>Tipos de incidencia</h3><p>Elige un tipo para filtrar la tabla</p></div></header><DistributionBars label="Distribución de incidencias" items={issueItems} selected={status} onSelect={key => { setStatus(current => current === key ? '' : key); setPage(1) }} /></section>
      : <DailyStatusChart days={data.daily || []} />)}
    {!loading && data && !data.rows.length && <EmptyState title={incidents ? 'Sin incidencias en este rango' : 'Sin jornadas para mostrar'} message="Prueba otro rango de fechas o cambia los filtros." />}
    {!incidents && mode === 'people' && !!data?.people_summary?.length && <div className="data-table-scroll" role="region" aria-label="Resumen por persona" tabIndex={0}><table className="data-table attendance-data-table"><thead><tr><th>Persona</th><th className="is-number">Jornadas</th><th className="is-number">Horas previstas</th><th className="is-number">Jornal calculado</th><th className="is-number">Jornal para tareo</th><th className="is-number">Extras para tareo</th><th className="is-number">Por revisar</th></tr></thead><tbody>{data.people_summary.map(person => <tr key={person.person_id}><th scope="row">{person.name}<small className="attendance-register__secondary">{GROUP_LABELS[person.group]}</small></th><td className="is-number">{person.days}</td><td className="is-number">{formatHours(person.expected_minutes)}</td><td className="is-number">{formatHours(person.calculated_jornal_minutes)}</td><td className="is-number">{formatHours(person.approved_jornal_minutes)}</td><td className="is-number">{formatHours(person.approved_overtime_minutes)}</td><td className="is-number">{person.to_review}</td></tr>)}</tbody></table></div>}
    {(incidents || mode === 'days') && !!data?.rows.length && <div className="data-table-scroll" role="region" aria-label={title} tabIndex={0}>
      <table className={`data-table attendance-data-table attendance-data-table--history${canJustify ? ' attendance-data-table--with-actions' : ''}`}><colgroup><col className="att-col-date" /><col className="att-col-person" /><col className="att-col-time" /><col className="att-col-time" /><col className="att-col-hours" /><col className="att-col-hours" /><col className="att-col-status" />{canJustify && <col className="att-col-action" />}</colgroup><thead><tr><th>Fecha</th><th>Personal</th><th>Ingreso</th><th>Salida</th><th className="is-number">Jornal</th><th className="is-number">Horas extras</th><th className="attendance-status-heading">{incidents ? 'Por revisar' : 'Estado'}</th>{canJustify && <th>Acciones</th>}</tr></thead>
        <tbody>{data.rows.map(row => <tr key={`${row.date}-${row.person_id}`}>
          <td><time className="attendance-date" dateTime={row.date}>{row.date.split('-').reverse().join('/')}</time></td>
          <td className="attendance-person-name">{row.name}<small className="attendance-register__secondary">{GROUP_LABELS[row.group]} · {row.schedule}</small><button type="button" className="button button--secondary" onClick={() => setDetail(row)}>Ver detalle</button></td>
          <td>{stamp(row.first_in, true)}</td><td>{stamp(row.last_out, true)}</td>
          <td className="is-number">{formatHours(row.approved_jornal_minutes)}<small className="attendance-register__secondary">Prev. {formatHours(row.expected_minutes)} · Calc. {formatHours(row.jornal_minutes)}</small>{row.provisional && <>{' '}<abbr className="attendance-provisional" title="Jornada en curso: la cifra todavía puede cambiar">prov.</abbr></>}{row.manual_hours && <>{' '}<abbr className="attendance-provisional" title="Horas cargadas a mano al justificar la jornada, no leídas del terminal">a mano</abbr></>}</td>
          <td className="is-number">{formatHours(row.approved_overtime_minutes)}</td>
          <td className="attendance-status-cell">{incidents
            ? <div className="attendance-tag-list">{row.issues.map(issue => <StateTag tone={issue === 'LATE' ? 'blue' : 'amber'} key={issue}>{ISSUES[issue] || issue}{issue === 'LATE' ? ` · ${row.late_minutes} min` : ''}</StateTag>)}</div>
            : <><StateTag tone={stateTone(row.mark_status || row.status)}>{STATES[row.mark_status || row.status] || row.mark_status || row.status}</StateTag>{row.justification && <small className="attendance-register__secondary">Justificación: {JUSTIFICATION_LABELS[row.justification.reason]}</small>}</>}
            {row.justification?.note && <small className="attendance-register__secondary">{row.justification.note}</small>}
            {!incidents && row.compliance && <small className="attendance-register__secondary">Cumplimiento: {COMPLIANCE[row.compliance]}</small>}
            {!incidents && <small className="attendance-register__secondary">Incidencias: {row.raw_issues?.length ? row.raw_issues.map(issue => ISSUES[issue] || issue).join(', ') : 'Ninguna'}</small>}
          </td>
          {canJustify && <td className="row-actions"><button className="button button--secondary" onClick={(event) => { justifyTrigger.current = event.currentTarget; setJustifying(row) }} aria-label={`Justificar la jornada de ${row.name}`}><Icon name="edit" size={14} />{row.justification ? 'Cambiar motivo' : 'Justificar'}</button>{incidents && <>{onOpenTimesheet && <button type="button" className="button button--secondary" onClick={() => onOpenTimesheet(row.date)}>Ajustar horas</button>}{row.issues.map(issue => <button type="button" className="button button--secondary" key={issue} onClick={() => { setResolving({ row, issue }); setResolutionStatus(row.incident_resolutions[issue]?.status || 'REVIEW'); setResolutionNote(row.incident_resolutions[issue]?.note || ''); setResolutionError(null) }}>Revisar {ISSUES[issue] || issue}</button>)}</>}</td>}
        </tr>)}</tbody></table>
    </div>}
    {detail && <Modal onClose={() => setDetail(null)} labelledBy="attendance-day-detail-title" dialogClassName="attendance-editor-dialog"><header className="workspace-modal__header"><h2 id="attendance-day-detail-title">{detail.name} · {detail.date}</h2><button type="button" className="attendance-editor-dialog__close" aria-label="Cerrar detalle" onClick={() => setDetail(null)}><Icon name="close" size={16} /></button></header><div className="workspace-modal__body"><p>Horario: {detail.schedule}</p><p>Previstas: {formatHours(detail.expected_minutes)} · Calculadas: {formatHours(detail.jornal_minutes)} · Para tareo: {formatHours(detail.approved_jornal_minutes)}</p><p>Estado de marcaciones: {STATES[detail.mark_status || detail.status] || detail.mark_status || detail.status}</p>{detail.compliance && <p>Cumplimiento de la jornada: {COMPLIANCE[detail.compliance]}</p>}<p>Incidencias originales: {detail.raw_issues.map(issue => ISSUES[issue] || issue).join(', ') || 'Ninguna'}</p>{Object.entries(detail.incident_resolutions).map(([issue, resolution]) => <p key={issue}>{ISSUES[issue] || issue}: {resolution.status === 'REVIEW' ? 'En revisión' : resolution.status === 'RESOLVED' ? 'Resuelta' : resolution.status === 'DISMISSED' ? 'Descartada' : 'Pendiente'} · {resolution.note} · {resolution.reviewed_by || 'Sin responsable'} · {stamp(resolution.updated_at)}</p>)}{detail.justification && <p>Justificación: {JUSTIFICATION_LABELS[detail.justification.reason]} · {detail.justification.note}</p>}{detail.adjustment && <p>Ajuste de tareo: {detail.adjustment.note}</p>}<h3>Marcaciones originales</h3>{detail.marks.length ? <ol>{detail.marks.map(mark => <li key={mark.id}>{stamp(mark.occurred_at)} · {mark.event_type === 'IN' ? 'Ingreso' : 'Salida'} · {mark.source === 'DEVICE' ? mark.device_name || 'Terminal' : 'Manual'}{mark.duplicate ? ' · duplicada' : ''}{mark.inactive_at_ingest ? ' · recibida durante baja' : ''}</li>)}</ol> : <p>Sin marcaciones.</p>}</div></Modal>}
    {resolving && <Modal onClose={() => setResolving(null)} labelledBy="attendance-resolution-title" dialogClassName="attendance-editor-dialog" busy={resolutionBusy}><header className="workspace-modal__header"><h2 id="attendance-resolution-title">{ISSUES[resolving.issue] || resolving.issue} · {resolving.row.name}</h2></header><div className="workspace-modal__body"><form className="attendance-person-form" onSubmit={saveResolution}><p className="attendance-register__note">La marcación original se conserva. La resolución quedará registrada para esta incidencia.</p><label>Estado<select value={resolutionStatus} onChange={event => setResolutionStatus(event.target.value)}><option value="PENDING">Pendiente</option><option value="REVIEW">En revisión · solicitar corrección</option><option value="RESOLVED">Resuelta</option><option value="DISMISSED">Descartada</option></select></label><label>Motivo y evidencia<textarea required maxLength={500} value={resolutionNote} onChange={event => setResolutionNote(event.target.value)} /></label>{resolutionError && <ApiErrorNotice error={resolutionError} />}<div className="attendance-register__pagination"><button className="button button--primary" disabled={resolutionBusy || !resolutionNote.trim()}>Guardar resolución</button><button type="button" className="button button--secondary" onClick={() => setResolving(null)}>Cancelar</button></div></form></div></Modal>}
    {data && (incidents || mode === 'days') && <footer className="attendance-register__pagination" aria-label="Paginación">
      <span role="status">{data.total} jornadas · Página {page} de {Math.max(1, Math.ceil(data.total / data.page_size))}</span>
      <button className="button button--secondary" disabled={page === 1 || loading} onClick={() => setPage(value => value - 1)}>Anterior</button>
      <button className="button button--secondary" disabled={page * data.page_size >= data.total || loading} onClick={() => setPage(value => value + 1)}>Siguiente</button>
    </footer>}
    <details className="attendance-register__note"><summary>Horarios usados en el cálculo</summary>
      <p>Cada persona se calcula con su horario asignado en Personal; sin uno, con el habitual de su grupo (Producción y Grating: lunes a sábado, 07:00–16:00; oficinas: lunes a viernes, 08:30–18:30). Los horarios se administran en la pestaña Horarios. Un turno que termina de madrugada es una sola jornada, la del día en que empezó. Las incidencias requieren revisión y no aplican descuentos ni sanciones.</p>
    </details>
    {justifying && <Modal onClose={() => setJustifying(null)} returnFocus={justifyTrigger.current} labelledBy="attendance-justify-title" dialogClassName="attendance-editor-dialog">
      <header className="workspace-modal__header"><h2 id="attendance-justify-title">{justifying.name} · {justifying.date.split('-').reverse().join('/')}</h2><button type="button" className="attendance-editor-dialog__close" aria-label="Cerrar formulario" onClick={() => setJustifying(null)}><Icon name="close" size={16} /></button></header>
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
}

export function AttendancePeople() {
  const { data, loading, error, refresh } = useResource<Person[]>('/api/v1/attendance/people')
  const schedules = useResource<Schedule[]>('/api/v1/attendance/schedules')
  const assignable = (schedules.data || []).filter(item => item.active)
  const canManage = useCan('attendance.manage')
  const [search, setSearch] = useAttendancePreference('people.search', '')
  const [group, setGroup] = useAttendancePreference('people.group', '')
  const [active, setActive] = useAttendancePreference('people.active', 'active')
  const [statusEditing, setStatusEditing] = useState<Person | null>(null)
  const [statusReason, setStatusReason] = useState('')
  const [effectiveOn, setEffectiveOn] = useState(today)
  const [editing, setEditing] = useState<Person | null>(null)
  const editTrigger = useRef<HTMLElement | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => { if (editing) formRef.current?.focus() }, [editing?.id])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const [scheduleId, setScheduleId] = useState<number | null>(null)
  const [shiftStart, setShiftStart] = useState(today)
  const [shiftEnd, setShiftEnd] = useState('')
  const [shiftEditingId, setShiftEditingId] = useState<number | null>(null)
  const baseRows = data?.filter(person => (active === 'all' || person.active === (active === 'active'))
    && `${person.name} ${person.document} ${person.hikvision_person_id}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())) || []
  const rows = baseRows.filter(person => !group || person.group === group)
  const groupItems: DistributionItem[] = GROUP_ORDER.map(key => ({ key, label: GROUP_LABELS[key],
    value: baseRows.filter(person => person.group === key).length, tone: 'blue' }))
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
    <p className="attendance-register__note">Personal registrado en el control de asistencia. {canManage ? 'Puedes editar sus datos y solicitar la sincronización desde Terminales.' : 'Consulta de datos; la edición y sincronización corresponden al administrador del sistema.'}</p>
    {notice && <p role="status" className="attendance-register__note">{notice}</p>}
    <div className="attendance-register__filters attendance-register__filters--bar">
      <label>Buscar personal<input type="search" placeholder="Nombre, documento o código" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <GroupSelect value={group} onChange={setGroup} />
      <label>Estado<select value={active} onChange={event => setActive(event.target.value)}><option value="active">Activos</option><option value="inactive">Inactivos</option><option value="all">Todos</option></select></label>
      <button className="button button--secondary attendance-register__refresh" disabled={loading} onClick={refresh}><Icon name="refresh" size={15} />Actualizar lista</button>
    </div>
    {error && <ApiErrorNotice error={error} retry={refresh} />}
    {loading && <SkeletonTable rows={6} />}
    {!loading && data && <InsightStrip label="Resumen del personal filtrado" items={[
      { label: 'Personas', value: rows.length },
      { label: 'Activos', value: rows.filter(person => person.active).length },
      { label: 'Inactivos', value: rows.filter(person => !person.active).length },
      { label: 'Con horario propio', value: rows.filter(person => person.shift_assignments?.length).length },
    ]} />}
    {!loading && !!baseRows.length && <section className="attendance-chart-panel" aria-label="Personal por grupo"><header className="attendance-chart-panel__head"><div><h3>Personal por grupo</h3><p>Elige un grupo para filtrar la tabla</p></div></header><DistributionBars items={groupItems} label="Distribución de personal por grupo" selected={group} onSelect={key => setGroup(current => current === key ? '' : key)} /></section>}
    {!loading && data && !rows.length && <EmptyState title="Sin personal para mostrar" message="Cambia los filtros o solicita la sincronización desde Terminales." />}
    {!!rows.length && <div className="data-table-scroll" role="region" aria-label="Lista de personal" tabIndex={0}><table className={`data-table attendance-data-table attendance-data-table--people${canManage ? ' attendance-data-table--with-actions' : ''}`}><colgroup><col className="att-col-person" /><col className="att-col-document" /><col className="att-col-group" /><col className="att-col-position" /><col className="att-col-company" /><col className="att-col-shift" /><col className="att-col-people-status" /><col className="att-col-last" />{canManage && <col className="att-col-action" />}</colgroup>
      <thead><tr><th>Personal</th><th>Documento</th><th>Grupo</th><th>Puesto</th><th>Modalidad</th><th>Horario</th><th>Estado</th><th>Última marcación</th>{canManage && <th>Acciones</th>}</tr></thead>
      <tbody>{rows.map(person => <tr key={person.id}><td className="attendance-person-name">{person.name}<small className="attendance-register__secondary">Código {person.hikvision_person_id}</small></td><td>{person.document || '—'}</td><td>{GROUP_LABELS[person.group]}</td><td>{person.position || '—'}</td><td>{person.payroll_type ? PAYROLL_LABELS[person.payroll_type] : 'Sin modalidad'}<small className="attendance-register__secondary">{[person.worker_category && CATEGORY_LABELS[person.worker_category], person.report_company || person.report_contract, person.active && person.birth_date && `Cumpleaños ${birthday(person.birth_date).slice(0, 5)}`].filter(Boolean).join(' · ') || '—'}</small></td><td>{person.current_schedule || '—'}<small className="attendance-register__secondary">{person.shift_assignments?.length ? `${person.shift_assignments.length} periodo(s) asignado(s)` : 'Habitual del grupo'}</small></td><td><StateTag tone={person.active ? 'green' : 'neutral'}>{person.active ? 'Activo' : 'Inactivo'}</StateTag>{!person.active && <small className="attendance-register__secondary">Desde {person.inactive_since || 'fecha no registrada'} · {person.inactive_reason || 'Sin motivo registrado'}</small>}</td><td>{stamp(person.last_event_at)}</td>{canManage && <td className="row-actions"><button className="button button--secondary" aria-label={`Editar a ${person.name}`} disabled={saving} onClick={(event) => { editTrigger.current = event.currentTarget; setEditing({ ...person }); setShiftEditingId(null); setShiftEnd(''); setScheduleId(null); setSaveError(null); setNotice('') }}><Icon name="edit" size={14} />Editar<span className="sr-only"> a {person.name}</span></button><button type="button" className="button button--secondary" disabled={saving} onClick={event => { editTrigger.current = event.currentTarget; setStatusEditing(person); setStatusReason(''); setEffectiveOn(today()); setSaveError(null) }}>{person.active ? 'Desactivar' : 'Reactivar'}</button></td>}</tr>)}</tbody>
    </table></div>}
    {editing && <Modal onClose={() => setEditing(null)} returnFocus={editTrigger.current} busy={saving} labelledBy="attendance-person-editor-title" dialogClassName="attendance-editor-dialog attendance-editor-dialog--person">
      <header className="workspace-modal__header"><h2 id="attendance-person-editor-title">{editing.name} · {editing.hikvision_person_id}</h2><button type="button" className="attendance-editor-dialog__close" aria-label="Cerrar formulario" disabled={saving} onClick={() => setEditing(null)}><Icon name="close" size={16} /></button></header>
      <div className="workspace-modal__body">
        <form ref={formRef} tabIndex={-1} className="attendance-person-form" onSubmit={save} aria-label={`Editar a ${editing.name}`}>
      <h3>Datos del personal</h3>
      <div className="attendance-register__filters">
        <label>Nombre<input required maxLength={120} value={editing.name} onChange={event => setEditing({ ...editing, name: event.target.value })} /></label>
        <label>Documento<input maxLength={20} value={editing.document} onChange={event => setEditing({ ...editing, document: event.target.value })} /></label>
        <label>Grupo<select value={editing.group} onChange={event => setEditing({ ...editing, group: event.target.value as AttendanceGroup })}>{GROUP_ORDER.map(value => <option key={value} value={value}>{GROUP_LABELS[value]}</option>)}</select></label>
        <label>Puesto<input maxLength={120} value={editing.position || ''} onChange={event => setEditing({ ...editing, position: event.target.value })} /></label>
        <label>Empresa para reporte<input maxLength={120} value={editing.report_company || ''} onChange={event => setEditing({ ...editing, report_company: event.target.value })} /></label>
        <label>Contrato para reporte<input maxLength={80} value={editing.report_contract || ''} onChange={event => setEditing({ ...editing, report_contract: event.target.value })} /></label>
        <label>Modalidad<select value={editing.payroll_type || ''} onChange={event => setEditing({ ...editing, payroll_type: (event.target.value || null) as Person['payroll_type'] })}><option value="">Sin registrar</option><option value="PLANILLA">Planilla</option><option value="RHP">Recibo por honorarios</option></select></label>
        <label>Categoría<select value={editing.worker_category || ''} onChange={event => setEditing({ ...editing, worker_category: (event.target.value || null) as Person['worker_category'] })}><option value="">Sin registrar</option><option value="OBRERO">Obrero</option><option value="EMPLEADO">Empleado</option><option value="VIGILANTE">Vigilante</option></select></label>
        <label>Cumpleaños<input type="date" value={editing.birth_date || ''} max={today()} onChange={event => setEditing({ ...editing, birth_date: event.target.value || null })} /></label>
      </div>
      {saveError && <ApiErrorNotice error={saveError} />}
      <div className="attendance-register__pagination"><button className="button button--primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar cambios'}</button><button type="button" className="button button--secondary" disabled={saving} onClick={() => setEditing(null)}>Cancelar</button></div>
    </form>
    <form className="attendance-person-form" onSubmit={saveShift} aria-label={`Horario de ${editing.name}`}>
      <h3>Horario asignado</h3>
      <p className="attendance-register__note">Hoy rige: {editing.current_schedule}. Asigna un horario especial —turno noche, otra hora de ingreso— con su vigencia; fuera de esas fechas se aplica el habitual del grupo. Los periodos no pueden superponerse. Los horarios se crean en la pestaña Horarios.</p>
      {!!editing.shift_assignments?.length && <ul className="attendance-shift-list">{editing.shift_assignments.map(shift => <li key={shift.id}>
        <span>{shift.schedule_name} · {shift.starts_on} a {shift.ends_on || 'sin fecha de fin'}</span>
        <span className="attendance-shift-actions"><button type="button" className="button button--secondary" disabled={saving} onClick={() => { setShiftEditingId(shift.id); setScheduleId(shift.schedule_id); setShiftStart(shift.starts_on); setShiftEnd(shift.ends_on || '') }}>Editar periodo</button><button type="button" className="button button--secondary" disabled={saving} onClick={() => void removeShift(shift)}>Quitar</button></span>
      </li>)}</ul>}
      <div className="attendance-register__filters">
        <label>Horario<select required value={scheduleId ?? assignable[0]?.id ?? ''} onChange={event => setScheduleId(Number(event.target.value))}>{assignable.map(item => <option key={item.id} value={item.id}>{item.name} · {item.summary}</option>)}</select></label>
        <label>Desde<input type="date" required value={shiftStart} onChange={event => setShiftStart(event.target.value)} /></label>
        <label>Hasta, opcional<input type="date" min={shiftStart} value={shiftEnd} onChange={event => setShiftEnd(event.target.value)} /></label>
      </div>
      {saveError && <ApiErrorNotice error={saveError} />}
      <div className="attendance-register__pagination"><button className="button button--primary" disabled={saving || !assignable.length}>{saving ? 'Guardando…' : shiftEditingId ? 'Actualizar periodo' : 'Asignar horario'}</button>{shiftEditingId && <button type="button" className="button button--secondary" onClick={() => { setShiftEditingId(null); setShiftEnd('') }}>Cancelar edición</button>}</div>
    </form>
      </div>
    </Modal>}
    {statusEditing && <Modal onClose={() => setStatusEditing(null)} returnFocus={editTrigger.current} busy={saving} labelledBy="attendance-status-title" dialogClassName="attendance-editor-dialog">
      <header className="workspace-modal__header"><h2 id="attendance-status-title">{statusEditing.active ? 'Desactivar' : 'Reactivar'} a {statusEditing.name}</h2></header>
      <div className="workspace-modal__body"><form className="attendance-person-form" onSubmit={changeStatus}>
        <p className="attendance-register__note">{statusEditing.active ? 'Dejará de aparecer en las consultas habituales, totales y cumpleaños. Sus marcaciones y horas se conservan. Una marcación nueva no lo reactivará.' : 'Volverá a aparecer con sus datos y horas conservados.'}</p>
        <label>Vigente desde<input type="date" required max={today()} value={effectiveOn} onChange={event => setEffectiveOn(event.target.value)} /></label>
        <label>Motivo<textarea required maxLength={500} value={statusReason} onChange={event => setStatusReason(event.target.value)} /></label>
        {saveError && <ApiErrorNotice error={saveError} />}
        <div className="attendance-register__pagination"><button className="button button--primary" disabled={saving || !statusReason.trim()}>{saving ? 'Guardando…' : statusEditing.active ? 'Confirmar baja' : 'Confirmar reactivación'}</button><button type="button" className="button button--secondary" onClick={() => setStatusEditing(null)}>Cancelar</button></div>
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
    <div className="attendance-register__intro"><p className="attendance-register__note">Una fila por equipo. El último contacto corresponde a una lectura entregada por el agente. «Sincronizar personal» lee el padrón del terminal hacia el sistema; no reactiva bajas manuales. Una solicitud vencida puede reintentarse.</p><button className="button button--secondary" disabled={loading} onClick={refresh}><Icon name="refresh" size={15} />Actualizar lista</button></div>
    {notice && <p className="attendance-register__note" role="status">{notice}</p>}
    {(error || actionError) && <ApiErrorNotice error={(error || actionError)!} retry={refresh} />}
    {loading && <SkeletonTable rows={3} />}
    {!loading && data && <InsightStrip label="Estado de los terminales" items={[
      { label: 'Equipos', value: data.length },
      { label: 'Agentes en línea', value: data.filter(device => device.active && device.status === 'ONLINE').length },
      { label: 'Agentes sin contacto', value: data.filter(device => device.active && device.status !== 'ONLINE').length, tone: 'amber' },
      { label: 'Sincronización pendiente', value: data.filter(device => syncLabel(device) === 'Pendiente' || syncLabel(device) === 'En proceso').length },
    ]} />}
    {!loading && data?.length === 0 && <EmptyState title="Sin terminales registrados" message="El administrador del sistema debe registrar y vincular el equipo Hikvision." />}
    {!!data?.length && <div className="data-table-scroll" role="region" aria-label="Lista de terminales" tabIndex={0}><table className={`data-table attendance-data-table attendance-data-table--devices${canManage ? ' attendance-data-table--with-actions' : ''}`}><colgroup><col className="att-col-device" /><col className="att-col-location" /><col className="att-col-contact" /><col className="att-col-contact" /><col className="att-col-people-status" /><col className="att-col-diagnostic" /><col className="att-col-sync" />{canManage && <col className="att-col-device-action" />}</colgroup>
      <thead><tr><th>Equipo</th><th>Ubicación</th><th>Último contacto</th><th>Última marcación</th><th>Conexión del agente</th><th>Conexión del equipo</th><th>Personal del equipo</th>{canManage && <th>Acciones</th>}</tr></thead>
      <tbody>{data.map(device => <tr key={device.id}>
        <td className="attendance-person-name">{device.name}<small className="attendance-register__secondary">Hikvision · {device.model}</small></td><td>{device.location || 'Sin ubicación'}</td>
        <td>{stamp(device.last_seen_at)}</td><td>{stamp(device.last_event_at)}</td>
        <td><StateTag tone={!device.active ? 'neutral' : device.status === 'ONLINE' ? 'green' : 'amber'}>{!device.active ? 'Inactivo' : device.status === 'ONLINE' ? 'Agente en línea' : 'Agente sin contacto'}</StateTag></td>
        <td>{device.agent_status ? DIAGNOSTICS[device.agent_status] || 'Sin diagnóstico' : device.paired ? 'Esperando reporte del agente' : 'Pendiente de vincular'}<small className="attendance-register__secondary">{device.agent_reported_at ? `Reportado: ${stamp(device.agent_reported_at)}` : 'Requiere el agente actualizado'}</small></td>
        <td>{syncLabel(device)}<small className="attendance-register__secondary">Solicitada: {stamp(device.sync_requested_at)} · Terminada: {stamp(device.sync_completed_at)}{device.sync_completed_at && device.sync_created_count != null ? ` · ${device.sync_created_count} nuevas, ${device.sync_updated_count ?? 0} actualizadas` : ''}</small></td>
        {canManage && <td className="row-actions"><button className="button button--secondary" disabled={busy !== null || (pendingSync(device) && !syncExpired(device) && !syncFailed(device)) || !device.active || !device.paired} onClick={() => void sync(device)}><Icon name="refresh" size={14} />{busy === device.id ? 'Solicitando…' : syncExpired(device) || syncFailed(device) ? 'Reintentar sincronización' : 'Sincronizar personal'}</button></td>}
      </tr>)}</tbody></table></div>}
  </section>
}
