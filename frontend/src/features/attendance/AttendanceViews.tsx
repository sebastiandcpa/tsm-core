import { useEffect, useRef, useState, type FormEvent } from 'react'
import { deleteJson, getJson, patchJson, postJson } from '../../shared/api/client'
import { useCan } from '../../shared/session'
import { ApiErrorNotice, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { GROUP_LABELS, GROUP_ORDER, type AttendanceGroup } from './types'
import { formatHours } from './workday'

export type AttendanceView = 'today' | 'history' | 'people' | 'devices' | 'incidents' | 'exports'
export const ATTENDANCE_VIEWS: [AttendanceView, string][] = [
  ['today', 'Hoy'], ['history', 'Histórico'], ['exports', 'Reportes'], ['people', 'Personal'],
  ['devices', 'Terminales'], ['incidents', 'Incidencias'],
]
interface Person {
  id: number; name: string; hikvision_person_id: string; document: string
  group: AttendanceGroup; position: string | null; active: boolean; last_event_at: string | null
  report_company: string; report_contract: string; shift_assignments: ShiftAssignment[]
}
interface ShiftAssignment { id: number; shift_code: 'NIGHT_19_04' | 'NIGHT_18_03'; starts_on: string; ends_on: string | null }
interface Device {
  id: number; name: string; model: string; location: string; active: boolean; paired: boolean
  status: 'ONLINE' | 'OFFLINE'; last_seen_at: string | null; last_event_at: string | null
  sync_requested_at: string | null; sync_completed_at: string | null
  agent_status: string | null; agent_reported_at: string | null
}
interface DayRow {
  date: string; person_id: number; name: string; group: AttendanceGroup
  first_in: string | null; last_out: string | null; jornal_minutes: number
  overtime_minutes: number; late_minutes: number; status: string; issues: string[]; provisional: boolean
}
interface Report { rows: DayRow[]; total: number; page: number; page_size: number }
const STATES: Record<string, string> = {
  NO_RECORD: 'Sin registro', UNSCHEDULED: 'Sin jornada programada', OPEN: 'En curso',
  COMPLETE: 'Completa', INCOMPLETE: 'Marcaciones incompletas',
}
const ISSUES: Record<string, string> = {
  MISSING_IN: 'Falta ingreso', MISSING_OUT: 'Falta salida', REPEATED_IN: 'Ingresos consecutivos', LATE: 'Ingreso tardío',
}
const DIAGNOSTICS: Record<string, string> = {
  CONNECTED: 'Conexión comprobada', UNREACHABLE: 'Revisar red o alimentación del equipo',
  AUTH_FAILED: 'Revisar usuario y contraseña del equipo', CLOCK_ERROR: 'Corregir el reloj del equipo',
  SYNC_ERROR: 'No se pudo sincronizar el personal',
}
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const stamp = (value: string | null, clockOnly = false) => value ? new Date(value).toLocaleString('es-PE', {
  timeZone: 'America/Lima', ...(clockOnly ? {} : { day: '2-digit', month: '2-digit', year: 'numeric' }),
  hour: '2-digit', minute: '2-digit', hour12: false,
}) : '—'
const pendingSync = (device: Device) => Boolean(device.sync_requested_at && (!device.sync_completed_at || device.sync_completed_at < device.sync_requested_at))

function useResource<T>(path: string) {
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
    const interval = window.setInterval(() => { void load() }, 30_000)
    return () => { abort.abort(); window.clearInterval(interval) }
  }, [path, version])
  return { data, error, loading, refresh: () => setVersion(value => value + 1) }
}

function GroupSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label>Grupo<select value={value} onChange={event => onChange(event.target.value)}>
    <option value="">Todos los grupos</option>
    {GROUP_ORDER.map(group => <option key={group} value={group}>{GROUP_LABELS[group]}</option>)}
  </select></label>
}

export function AttendanceReport({ incidents = false }: { incidents?: boolean }) {
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [group, setGroup] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const params = new URLSearchParams({ from, to, group, search, page: String(page), page_size: '50',
    ...(incidents ? { incidents: 'true', issue: status } : { status }) })
  const { data, loading, error, refresh } = useResource<Report>(`/api/v1/attendance/history?${params}`)
  const change = (setter: (value: string) => void) => (value: string) => { setter(value); setPage(1) }
  const title = incidents ? 'Incidencias por revisar' : 'Histórico de asistencia'
  return <section className="workspace-panel attendance-register" aria-label={title}>
    <header className="panel-header"><h2>{title}</h2><button className="button button--secondary" onClick={refresh} disabled={loading}>Actualizar lista</button></header>
    <p className="attendance-register__note">{incidents
      ? 'Revisión de marcaciones incompletas e ingresos tardíos según el horario actual, con 5 minutos de tolerancia. Sin registro no significa ausencia.'
      : 'Consulta hasta 31 días por rango. Las horas en curso son provisionales; en jornadas pasadas sin salida solo se suman tramos completos.'} Hora de Perú.</p>
    <div className="attendance-register__filters">
      <label>Desde<input type="date" value={from} max={to} onChange={event => change(setFrom)(event.target.value)} /></label>
      <label>Hasta<input type="date" value={to} min={from} max={today()} onChange={event => change(setTo)(event.target.value)} /></label>
      <label>Buscar personal<input type="search" value={search} placeholder="Nombre, documento o código" onChange={event => change(setSearch)(event.target.value)} /></label>
      <GroupSelect value={group} onChange={change(setGroup)} />
      <label>{incidents ? 'Incidencia' : 'Estado'}<select value={status} onChange={event => change(setStatus)(event.target.value)}>
        <option value="">{incidents ? 'Todas las incidencias' : 'Todos los estados'}</option>
        {Object.entries(incidents ? ISSUES : STATES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
    </div>
    {error && <ApiErrorNotice error={error} retry={refresh} />}
    {loading && <SkeletonTable rows={6} />}
    {!loading && data && !data.rows.length && <EmptyState title={incidents ? 'Sin incidencias en este rango' : 'Sin jornadas para mostrar'} message="Prueba otro rango de fechas o cambia los filtros." />}
    {!!data?.rows.length && <div className="data-table-scroll" role="region" aria-label={title} tabIndex={0}>
      <table className="data-table"><thead><tr><th>Fecha</th><th>Personal</th><th>Grupo</th><th>Ingreso</th><th>Salida</th><th>Jornal</th><th>Horas extras</th><th>{incidents ? 'Por revisar' : 'Estado'}</th></tr></thead>
        <tbody>{data.rows.map(row => <tr key={`${row.date}-${row.person_id}`}>
          <td><time dateTime={row.date}>{row.date.split('-').reverse().join('/')}</time></td><td>{row.name}</td><td>{GROUP_LABELS[row.group]}</td>
          <td>{stamp(row.first_in, true)}</td><td>{stamp(row.last_out, true)}</td>
          <td>{formatHours(row.jornal_minutes)}{row.provisional && <small className="attendance-register__secondary">Provisional</small>}</td>
          <td>{formatHours(row.overtime_minutes)}</td>
          <td>{incidents ? row.issues.map(issue => <span className="attendance-register__issue" key={issue}>{ISSUES[issue]}{issue === 'LATE' ? ` · ${row.late_minutes} min` : ''}</span>) : STATES[row.status]}</td>
        </tr>)}</tbody></table>
    </div>}
    {data && <footer className="attendance-register__pagination" aria-label="Paginación">
      <span role="status">{data.total} jornadas · Página {page} de {Math.max(1, Math.ceil(data.total / data.page_size))}</span>
      <button className="button button--secondary" disabled={page === 1 || loading} onClick={() => setPage(value => value - 1)}>Anterior</button>
      <button className="button button--secondary" disabled={page * data.page_size >= data.total || loading} onClick={() => setPage(value => value + 1)}>Siguiente</button>
    </footer>}
    <details className="attendance-register__note"><summary>Horarios usados en el cálculo</summary>
      <p>Producción y Grating: lunes a sábado, 07:00–16:00. Oficinas: lunes a viernes, 08:30–18:30. Refrigerio: 12:00–13:00. Los grupos corresponden a la clasificación actual del personal. Las incidencias requieren revisión y no aplican descuentos ni sanciones.</p>
    </details>
  </section>
}

export function AttendancePeople() {
  const { data, loading, error, refresh } = useResource<Person[]>('/api/v1/attendance/people')
  const canManage = useCan('attendance.manage')
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const [active, setActive] = useState('all')
  const [editing, setEditing] = useState<Person | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => { if (editing) formRef.current?.focus() }, [editing?.id])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const [shiftCode, setShiftCode] = useState<ShiftAssignment['shift_code']>('NIGHT_19_04')
  const [shiftStart, setShiftStart] = useState(today)
  const [shiftEnd, setShiftEnd] = useState('')
  const [shiftEditingId, setShiftEditingId] = useState<number | null>(null)
  const rows = data?.filter(person => (!group || person.group === group)
    && (active === 'all' || person.active === (active === 'active'))
    && `${person.name} ${person.document} ${person.hikvision_person_id}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())) || []
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!editing) return
    setSaving(true); setSaveError(null)
    try {
      await patchJson(`/api/v1/attendance/people/${editing.id}`, {
        name: editing.name, document: editing.document, attendance_group: editing.group,
        position: editing.position, active: editing.active,
        report_company: editing.report_company, report_contract: editing.report_contract,
      })
      setEditing(null); setNotice('Datos del personal guardados.'); refresh()
    } catch (reason) { setSaveError(reason as Error) } finally { setSaving(false) }
  }
  async function saveShift(event: FormEvent) {
    event.preventDefault()
    if (!editing) return
    setSaving(true); setSaveError(null)
    const path = `/api/v1/attendance/people/${editing.id}/shifts`
    const payload = { shift_code: shiftCode, starts_on: shiftStart, ends_on: shiftEnd || null }
    try {
      if (shiftEditingId) await patchJson(`${path}/${shiftEditingId}`, payload)
      else await postJson(path, payload)
      setNotice('Turno guardado. El reporte lo aplicará a las fechas indicadas.')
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
      setShiftEditingId(null); setNotice('Turno quitado. Se aplicará el horario habitual del grupo.'); refresh()
    } catch (reason) { setSaveError(reason as Error) } finally { setSaving(false) }
  }
  return <section className="workspace-panel attendance-register" aria-label="Personal de asistencia">
    <header className="panel-header"><h2>Personal</h2><button className="button button--secondary" disabled={loading} onClick={refresh}>Actualizar lista</button></header>
    <p className="attendance-register__note">Personal registrado en el control de asistencia. {canManage ? 'Puedes editar sus datos y solicitar la sincronización desde Terminales.' : 'Consulta de datos; la edición y sincronización corresponden al administrador del sistema.'}</p>
    {notice && <p role="status" className="attendance-register__note">{notice}</p>}
    {editing && <form ref={formRef} tabIndex={-1} className="attendance-person-form" onSubmit={save} aria-label={`Editar a ${editing.name}`}>
      <h3>Editar personal · {editing.hikvision_person_id}</h3>
      <div className="attendance-register__filters">
        <label>Nombre<input required maxLength={120} value={editing.name} onChange={event => setEditing({ ...editing, name: event.target.value })} /></label>
        <label>Documento<input maxLength={20} value={editing.document} onChange={event => setEditing({ ...editing, document: event.target.value })} /></label>
        <label>Grupo<select value={editing.group} onChange={event => setEditing({ ...editing, group: event.target.value as AttendanceGroup })}>{GROUP_ORDER.map(value => <option key={value} value={value}>{GROUP_LABELS[value]}</option>)}</select></label>
        <label>Puesto<input maxLength={120} value={editing.position || ''} onChange={event => setEditing({ ...editing, position: event.target.value })} /></label>
        <label>Empresa para reporte<input maxLength={120} value={editing.report_company || ''} onChange={event => setEditing({ ...editing, report_company: event.target.value })} /></label>
        <label>Contrato para reporte<input maxLength={80} value={editing.report_contract || ''} onChange={event => setEditing({ ...editing, report_contract: event.target.value })} /></label>
        <label>Estado<select value={String(editing.active)} onChange={event => setEditing({ ...editing, active: event.target.value === 'true' })}><option value="true">Activo</option><option value="false">Inactivo</option></select></label>
      </div>
      {saveError && <ApiErrorNotice error={saveError} />}
      <div className="attendance-register__pagination"><button className="button button--primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar cambios'}</button><button type="button" className="button button--secondary" disabled={saving} onClick={() => setEditing(null)}>Cancelar</button></div>
    </form>}
    {editing && <form className="attendance-person-form" onSubmit={saveShift} aria-label={`Turno de ${editing.name}`}>
      <h3>Turnos nocturnos · {editing.name}</h3>
      <p className="attendance-register__note">Indica la vigencia del turno. Fuera de estas fechas se aplica el horario habitual del grupo. Los periodos no pueden superponerse.</p>
      {!!editing.shift_assignments?.length && <ul className="attendance-shift-list">{editing.shift_assignments.map(shift => <li key={shift.id}>
        <span>{shift.shift_code === 'NIGHT_19_04' ? '19:00–04:00' : '18:00–03:00'} · {shift.starts_on} a {shift.ends_on || 'sin fecha de fin'}</span>
        <span className="attendance-shift-actions"><button type="button" className="button button--secondary" disabled={saving} onClick={() => { setShiftEditingId(shift.id); setShiftCode(shift.shift_code); setShiftStart(shift.starts_on); setShiftEnd(shift.ends_on || '') }}>Editar periodo</button><button type="button" className="button button--secondary" disabled={saving} onClick={() => void removeShift(shift)}>Quitar</button></span>
      </li>)}</ul>}
      <div className="attendance-register__filters">
        <label>Turno<select value={shiftCode} onChange={event => setShiftCode(event.target.value as ShiftAssignment['shift_code'])}><option value="NIGHT_19_04">19:00–04:00</option><option value="NIGHT_18_03">18:00–03:00</option></select></label>
        <label>Desde<input type="date" required value={shiftStart} onChange={event => setShiftStart(event.target.value)} /></label>
        <label>Hasta, opcional<input type="date" min={shiftStart} value={shiftEnd} onChange={event => setShiftEnd(event.target.value)} /></label>
      </div>
      {saveError && <ApiErrorNotice error={saveError} />}
      <div className="attendance-register__pagination"><button className="button button--primary" disabled={saving}>{saving ? 'Guardando…' : shiftEditingId ? 'Actualizar turno' : 'Agregar turno'}</button>{shiftEditingId && <button type="button" className="button button--secondary" onClick={() => { setShiftEditingId(null); setShiftEnd('') }}>Cancelar edición</button>}</div>
    </form>}
    <div className="attendance-register__filters">
      <label>Buscar personal<input type="search" placeholder="Nombre, documento o código" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <GroupSelect value={group} onChange={setGroup} />
      <label>Estado<select value={active} onChange={event => setActive(event.target.value)}><option value="all">Todos</option><option value="active">Activos</option><option value="inactive">Inactivos</option></select></label>
    </div>
    {error && <ApiErrorNotice error={error} retry={refresh} />}
    {loading && <SkeletonTable rows={6} />}
    {!loading && data && !rows.length && <EmptyState title="Sin personal para mostrar" message="Cambia los filtros o solicita la sincronización desde Terminales." />}
    {!!rows.length && <div className="data-table-scroll" role="region" aria-label="Lista de personal" tabIndex={0}><table className="data-table">
      <thead><tr><th>Personal</th><th>Documento</th><th>Grupo</th><th>Puesto</th><th>Empresa / contrato</th><th>Turno de reporte</th><th>Estado</th><th>Última marcación</th>{canManage && <th>Acciones</th>}</tr></thead>
      <tbody>{rows.map(person => <tr key={person.id}><td>{person.name}<small className="attendance-register__secondary">Código {person.hikvision_person_id}</small></td><td>{person.document || '—'}</td><td>{GROUP_LABELS[person.group]}</td><td>{person.position || '—'}</td><td>{person.report_company || 'Sin clasificar'}<small className="attendance-register__secondary">{person.report_contract || 'Sin contrato asignado'}</small></td><td>{person.shift_assignments?.length ? `${person.shift_assignments.length} periodo(s) nocturno(s)` : 'Horario del grupo'}</td><td>{person.active ? 'Activo' : 'Inactivo'}</td><td>{stamp(person.last_event_at)}</td>{canManage && <td><button className="button button--secondary" aria-label={`Editar a ${person.name}`} disabled={saving} onClick={() => { setEditing({ ...person }); setShiftEditingId(null); setShiftEnd(''); setSaveError(null); setNotice('') }}>Editar<span className="sr-only"> a {person.name}</span></button></td>}</tr>)}</tbody>
    </table></div>}
  </section>
}

export function AttendanceDevices() {
  const { data, loading, error, refresh } = useResource<Device[]>('/api/v1/attendance/devices')
  const canManage = useCan('attendance.manage')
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
    <header className="panel-header"><h2>Terminales</h2><button className="button button--secondary" disabled={loading} onClick={refresh}>Actualizar lista</button></header>
    <p className="attendance-register__note">Una fila por equipo. El último contacto corresponde a una lectura entregada por el agente. Si un terminal deja de reportar, las marcaciones pueden estar pendientes de entrega.</p>
    {notice && <p className="attendance-register__note" role="status">{notice}</p>}
    {(error || actionError) && <ApiErrorNotice error={(error || actionError)!} retry={refresh} />}
    {loading && <SkeletonTable rows={3} />}
    {!loading && data?.length === 0 && <EmptyState title="Sin terminales registrados" message="El administrador del sistema debe registrar y vincular el equipo Hikvision." />}
    {!!data?.length && <div className="data-table-scroll" role="region" aria-label="Lista de terminales" tabIndex={0}><table className="data-table">
      <thead><tr><th>Equipo</th><th>Ubicación</th><th>Último contacto</th><th>Última marcación</th><th>Estado</th><th>Diagnóstico del agente</th><th>Personal</th></tr></thead>
      <tbody>{data.map(device => <tr key={device.id}>
        <td>{device.name}<small className="attendance-register__secondary">Hikvision · {device.model}</small></td><td>{device.location || 'Sin ubicación'}</td>
        <td>{stamp(device.last_seen_at)}</td><td>{stamp(device.last_event_at)}</td>
        <td>{!device.active ? 'Inactivo' : device.status === 'ONLINE' ? 'Conectado' : 'Sin conexión'}</td>
        <td>{device.agent_status ? DIAGNOSTICS[device.agent_status] || 'Sin diagnóstico' : device.paired ? 'Esperando reporte del agente' : 'Pendiente de vincular'}<small className="attendance-register__secondary">{device.agent_reported_at ? `Reportado: ${stamp(device.agent_reported_at)}` : 'Requiere el agente actualizado'}</small></td>
        <td>{pendingSync(device) ? 'Sincronización pendiente' : device.sync_completed_at ? `Sincronizado: ${stamp(device.sync_completed_at)}` : 'Sin sincronización solicitada'}
          {canManage && <button className="button button--secondary attendance-register__sync" disabled={busy !== null || pendingSync(device) || !device.active || !device.paired} onClick={() => void sync(device)}>{busy === device.id ? 'Solicitando…' : 'Sincronizar personal'}</button>}
        </td>
      </tr>)}</tbody></table></div>}
  </section>
}
