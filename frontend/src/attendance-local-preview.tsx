import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { Icon } from './shared/ui/Icon'
import '@fontsource/archivo/latin-700.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import './styles/tsm-core/tokens.css'
import './styles/tsm-core/componentes.css'
import './styles/tokens.css'
import './styles/global.css'
import './styles/workspace.css'
import './styles/approved-design-base.css'
import './styles/shell.css'
import './styles/data.css'
import './styles/notifications.css'
import './styles/approved-design.css'
import './styles/select-picker.css'
import './styles/field-focus.css'
import './styles/kpis-como-produccion.css'
import './styles/mobile-nav.css'
import './styles/appbar-looks.css'
import './styles/rail-looks.css'
import { SessionProvider } from './shared/session'
import { AttendancePage } from './features/attendance/AttendancePage'
import { AppShell } from './app/layouts/AppShell'
import type { AttendanceExport, ReportRow } from './features/attendance/attendanceReportExport'

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
document.documentElement.dataset.attendancePreview = 'true'
const previewParams = new URLSearchParams(location.search)
const withShell = previewParams.get('shell') === '1'
if (withShell && previewParams.get('nav') === 'rail') document.documentElement.setAttribute('data-nav', 'rail')
document.documentElement.dataset.theme = previewParams.get('preview_theme') === 'dark' ? 'oscuro' : 'claro'
const exampleFrom = previewParams.get('example_from')
const exampleTo = previewParams.get('example_to')
try {
  if (exampleFrom && exampleTo && /^\d{4}-\d{2}-\d{2}$/.test(exampleFrom) && /^\d{4}-\d{2}-\d{2}$/.test(exampleTo)
    && exampleFrom <= exampleTo && exampleTo <= today && Date.parse(exampleTo) - Date.parse(exampleFrom) <= 30 * 86400000) {
    sessionStorage.setItem('tsm.attendance.timesheet.range', JSON.stringify([exampleFrom, exampleTo]))
    sessionStorage.setItem('tsm.attendance.timesheet.period', '"fortnight"')
  }
  const previewGroup = sessionStorage.getItem('tsm.attendance.exports.group')
  if (!previewGroup || previewGroup === '""') sessionStorage.setItem('tsm.attendance.exports.group', '"PRODUCTION"')
} catch {   }
const names = ['Ana Torres', 'Bruno Salazar', 'Carla Mendoza', 'Diego Rojas', 'Elena Vargas', 'Fernando Paredes', 'Gabriela León', 'Hugo Castro', 'Inés Ramírez', 'Javier Quispe', 'Karla Ruiz', 'Luis Medina',
  'Mariana Vega', 'Nicolás Rivas', 'Paola Aguilar', 'Ricardo Soto', 'Sofía Ramos', 'Tomás Navarro',
  'Valeria Flores', 'Walter Peña', 'Ximena Castillo', 'Yuri Delgado', 'Zoe Ponce', 'Andrés Molina']
const people = names.map((name, index) => {
  const group = index < 12 ? (index % 4 === 0 ? 'OFFICE_SAC' : 'PRODUCTION') : index < 18 ? 'OFFICE_GROUP' : 'GRATING'
  const office = group === 'OFFICE_SAC' || group === 'OFFICE_GROUP'
  const start = office ? '08:30' : '07:00'
  const end = office ? '17:30' : '16:00'
  return { id: index + 1, person_id: index + 1, hikvision_person_id: String(1001 + index), code: String(1001 + index), name,
    document: String(70000001 + index), group, active: true, payroll_type: index % 3 === 2 ? 'RHP' : 'PLANILLA',
    worker_category: office ? 'EMPLEADO' : 'OBRERO', report_company: index < 12 ? 'TSM SAC' : 'TSM GROUP', report_contract: 'Contrato de ejemplo',
    position: office ? ['Administración', 'Contabilidad', 'Compras'][index % 3] : group === 'GRATING' ? 'Operario de grating' : 'Operario Telecom',
    last_event_at: null, inactive_since: null, inactive_reason: '', shift_assignments: [], birth_date: index % 3 === 0 ? `199${index % 10}-${String(index % 12 + 1).padStart(2, '0')}-${String(index % 24 + 1).padStart(2, '0')}` : null,
    current_schedule: `${office ? 'Oficina' : 'Planta'} · ${start}–${end}`, review: index % 3 === 0 ? 1 : 0,
    schedule: { workday: today, name: office ? 'Oficina' : 'Planta', label: `${start}–${end}`, scheduled: true, start: `${today}T${start}:00-05:00`, end: `${today}T${end}:00-05:00`, break_start: `${today}T12:00:00-05:00`, break_end: `${today}T13:00:00-05:00`, jornal_minutes: 480 },
    totals: { jornal_minutes: 480, overtime_minutes: 0, special_minutes: 0 },
  }
})
const isOffice = (person: typeof people[number]) => person.group === 'OFFICE_SAC' || person.group === 'OFFICE_GROUP'
const matchesPerson = (person: typeof people[number], params: URLSearchParams) => {
  const query = (params.get('search') || '').trim().toLocaleLowerCase('es-PE')
  return (!params.get('group') || person.group === params.get('group'))
    && (!params.get('company') || person.report_company === (params.get('company') === 'TSMG SAC' ? 'TSM GROUP' : params.get('company')))
    && (!params.get('payroll_type') || person.payroll_type === params.get('payroll_type'))
    && (!query || `${person.name} ${person.document} ${person.code}`.toLocaleLowerCase('es-PE').includes(query))
}
const marks = [
  [1, 'IN', '07:02'], [2, 'IN', '07:14'], [3, 'IN', '06:58'], [4, 'IN', '07:31'],
  [5, 'IN', '08:32'], [6, 'IN', '07:04'], [7, 'IN', '07:08'], [8, 'IN', '06:55'],
  [9, 'IN', '08:35'], [10, 'IN', '07:11'], [3, 'OUT', '11:30'], [8, 'OUT', '12:05'],
  [13, 'IN', '08:31'], [14, 'IN', '08:58'], [15, 'IN', '08:29'], [16, 'IN', '08:33'],
  [17, 'IN', '08:35'], [15, 'OUT', '17:30'], [19, 'IN', '07:03'], [20, 'IN', '07:28'],
  [21, 'IN', '07:01'], [22, 'IN', '07:04'], [23, 'IN', '07:07'], [21, 'OUT', '16:02'],
]
const events = marks.map(([personId, eventType, time], index) => ({
  id: String(index + 1), person_id: Number(personId), device_id: 1, hikvision_event_id: index + 5001,
  occurred_at: `${today}T${time}:00-05:00`, event_type: eventType, workday: today,
  received_at: `${today}T${time}:05-05:00`, source: 'DEVICE',
}))
const range = (from: string, to: string) => {
  const result: string[] = []
  const cursor = new Date(`${from}T12:00:00Z`)
  const end = new Date(`${to}T12:00:00Z`)
  while (cursor <= end && result.length < 31) { result.push(cursor.toISOString().slice(0, 10)); cursor.setUTCDate(cursor.getUTCDate() + 1) }
  return result
}
const fictionalReport = (params: URLSearchParams): AttendanceExport => {
  const from = params.get('from') || today
  const to = params.get('to') || today
  const kind = (params.get('kind') || 'timesheet') as AttendanceExport['kind']
  const group = params.get('group') || ''
  const search = (params.get('search') || '').trim()
  const selected = people.filter(person => matchesPerson(person, params))
  const rows: ReportRow[] = range(from, to).flatMap(date => selected.map(person => {
    const index = person.id - 1
    const sunday = new Date(`${date}T12:00:00Z`).getUTCDay() === 0
    const hours = sunday ? 0 : index % 5 === 0 ? 420 : 480
    const extra = sunday ? 0 : index % 4 === 1 ? 60 : 0
    const day = Number(date.slice(8))
    const reason = kind === 'timesheet' && person.group === 'PRODUCTION'
      ? person.id === 2 && day === 22 ? 'OBRA'
        : person.id === 3 && day === 23 ? 'FALTA'
          : person.id === 4 && day === 24 ? 'PERMISO'
            : person.id === 6 && day === 25 ? 'VACACIONES'
              : person.id === 7 && day === 26 ? 'DESCANSO_MEDICO' : null
      : null
    const absent = reason !== null && reason !== 'OBRA'
    const withoutMarks = sunday || reason !== null
    return {
      date, person_id: person.id, person_code: person.code, name: person.name, group: person.group,
      payroll_type: person.payroll_type as 'PLANILLA' | 'RHP', company: person.report_company, contract: person.report_contract,
      shift: isOffice(person) ? 'DAY_OFFICE' : 'DAY_PLANT', holiday: false,
      first_in: withoutMarks ? null : `${date}T${isOffice(person) ? (index % 5 === 0 ? '09:00' : '08:30') : (index % 5 === 0 ? '07:30' : '07:00')}:00-05:00`,
      last_out: withoutMarks ? null : `${date}T${isOffice(person) ? (extra ? '18:30' : '17:30') : (extra ? '17:00' : '16:00')}:00-05:00`,
      event_count: withoutMarks ? 0 : 2, raw_minutes: withoutMarks ? 0 : hours + extra, effective_minutes: withoutMarks ? 0 : hours + extra,
      jornal_minutes: reason === 'OBRA' ? 480 : absent ? 0 : hours,
      overtime_minutes: reason ? 0 : extra, special_minutes: 0, late_minutes: withoutMarks ? 0 : index % 5 === 0 ? 30 : 0,
      justification: reason ? { reason, note: 'Dato ficticio de muestra' } : null,
      issues: [], status: reason ? 'JUSTIFIED' : sunday ? 'UNSCHEDULED' : 'COMPLETE', provisional: false,
    }
  }))
  const marks = kind === 'marks' ? rows.flatMap(row => row.first_in && row.last_out ? [
    { id: `${row.date}-${row.person_id}-in`, person_id: row.person_id, date: row.date, occurred_at: row.first_in,
      event_type: 'IN' as const, source: 'DEVICE', device_name: 'Terminal de ejemplo', duplicate: false },
    { id: `${row.date}-${row.person_id}-out`, person_id: row.person_id, date: row.date, occurred_at: row.last_out,
      event_type: 'OUT' as const, source: 'DEVICE', device_name: 'Terminal de ejemplo', duplicate: false },
  ] : []) : []
  return {
    from, to, generated_at: new Date().toISOString(), kind, preview: true,
    period_status: kind === 'timesheet' ? 'APPROVED' : undefined,
    population_basis: kind === 'timesheet' ? 'APPROVED_SNAPSHOT' : 'CURRENT',
    population_count: selected.length,
    filters: { group, search, include_inactive: params.get('include_inactive') === 'true' },
    holidays: [], rows, marks,
  }
}
const cell = (index: number) => ({ jornal_minutes: index % 3 === 0 ? 0 : 480, overtime_minutes: 0, special_minutes: 0,
  first_in: null, last_out: null, late_minutes: 0, goal_minutes: 480, issues: index % 3 === 0 ? ['NO_RECORD'] : [],
  scheduled: true, holiday: false, provisional: false, manual: false, state: index % 3 === 0 ? 'NO_RECORD' : 'OK', justification: null, adjustment: null })
const reply = (data: unknown) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ data }) }) as Response
const deny = () => ({ ok: false, status: 403, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ error: 'Vista de ejemplo: los cambios están desactivados.' }) }) as Response

const nativeFetch = window.fetch.bind(window)
window.fetch = async (input, init) => {
  if (init?.method && init.method !== 'GET') return deny()
  const url = new URL(String(input), location.origin)
  const { pathname, searchParams } = url
  if (pathname === '/tsm-sac-attendance-template.xlsx') return nativeFetch(input, init)
  // Con la barra lateral y la superior: lo que no es de asistencia (avisos, menú) no tiene datos de ejemplo.
  if (withShell && !pathname.includes('/attendance')) return deny()
  if (pathname.endsWith('/attendance/today')) return reply({ date: today, server_time: new Date().toISOString(), people, events, justifications: [],
    devices: [{ id: 1, name: 'Terminal de ejemplo', model: 'DS-K1T342', location: 'Ingreso', serial_number: null, status: 'ONLINE', active: true, paired: true, last_seen_at: new Date().toISOString(), last_event_at: null }] })
  if (pathname.endsWith('/attendance/timesheet')) {
    const dates = range(searchParams.get('from') || today, searchParams.get('to') || today)
    const selected = people.filter(person => matchesPerson(person, searchParams))
      .sort((a, b) => a.payroll_type.localeCompare(b.payroll_type) || a.name.localeCompare(b.name))
    const sheetPeople = selected.map(person => {
      const days = Object.fromEntries(dates.map(date => {
        const off = new Date(`${date}T12:00:00Z`).getUTCDay() === 0
        const record = cell(person.id - 1)
        return [date, off ? { ...record, scheduled: false, issues: [], state: 'OFF', jornal_minutes: 0 } : record]
      }))
      return { ...person, days, review: Object.values(days).filter(day => day.issues.length).length,
        totals: { jornal_minutes: Object.values(days).reduce((sum, day) => sum + day.jornal_minutes, 0), overtime_minutes: 0, special_minutes: 0 } }
    })
    return reply({ from: dates[0], to: dates.at(-1), days: dates.map(date => ({ date, weekday: (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7, sunday: new Date(`${date}T12:00:00Z`).getUTCDay() === 0, holiday: false })),
      people: sheetPeople, period: { status: 'REVIEW', updated_at: null, snapshot_available: false },
      summary: { people: sheetPeople.length, to_review: sheetPeople.filter(person => person.review).length,
        cells_to_review: sheetPeople.reduce((sum, person) => sum + person.review, 0),
        jornal_minutes: sheetPeople.reduce((sum, person) => sum + person.totals.jornal_minutes, 0), overtime_minutes: 0, special_minutes: 0 } })
  }
  if (/\/attendance\/people\/\d+\/history$/.test(pathname)) {
    return reply(range(new Date(Date.parse(`${today}T12:00:00Z`) - 4 * 86400000).toISOString().slice(0, 10), today)
      .filter(date => date < today).reverse().map(date => ({ date, first_in: `${date}T07:00:00-05:00`, last_out: `${date}T16:00:00-05:00` })))
  }
  if (pathname.endsWith('/attendance/report/holidays')) return reply([])
  if (pathname.endsWith('/attendance/people')) return reply(people)
  if (pathname.endsWith('/attendance/schedules')) return reply([{ id: 1, name: 'Planta', default_scope: 'PLANT', active: true, summary: 'Lunes a sábado · 07:00–16:00', assigned_people: 15, days: Array.from({ length: 6 }, (_, weekday) => ({ weekday, start: '07:00', end: '16:00', break_start: '12:00', break_end: '13:00', jornal_minutes: 480, crosses_midnight: false })) },
    { id: 2, name: 'Oficina', default_scope: 'OFFICE', active: true, summary: 'Lunes a viernes · 08:30–17:30', assigned_people: 9, days: Array.from({ length: 5 }, (_, weekday) => ({ weekday, start: '08:30', end: '17:30', break_start: '12:00', break_end: '13:00', jornal_minutes: 480, crosses_midnight: false })) }])
  if (pathname.endsWith('/attendance/devices')) return reply([{ id: 1, name: 'Terminal de ejemplo', model: 'DS-K1T342', location: 'Ingreso principal', active: true, paired: true, status: 'ONLINE', last_seen_at: new Date().toISOString(), last_event_at: new Date().toISOString(), sync_requested_at: null, sync_completed_at: null, agent_status: 'CONNECTED', agent_reported_at: new Date().toISOString() }])
  if (pathname.endsWith('/attendance/history')) {
    const dates = range(searchParams.get('from') || today, searchParams.get('to') || today)
    const selected = people.filter(person => matchesPerson(person, searchParams))
    const daily = dates.map(date => {
      const sunday = new Date(`${date}T12:00:00Z`).getUTCDay() === 0
      const noRecord = selected.filter(person => (person.id - 1) % 4 === 0).length
      const incomplete = selected.filter(person => (person.id - 1) % 4 === 2).length
      const late = selected.filter(person => (person.id - 1) % 4 === 1).length
      return { date, total: selected.length, with_marks: sunday ? 0 : selected.length - noRecord, to_review: sunday ? 0 : noRecord + incomplete + late,
        complete: sunday ? 0 : selected.length - noRecord - incomplete, incomplete: sunday ? 0 : incomplete, no_record: sunday ? 0 : noRecord, open: 0, unscheduled: sunday ? selected.length : 0 }
    })
    if (searchParams.get('page_size') === '1') return reply({ rows: [], total: 0, page: 1, page_size: 1, daily })
    const rows = dates.slice(-4).reverse().filter(date => new Date(`${date}T12:00:00Z`).getUTCDay() !== 0).flatMap(date => selected.map(person => {
      const index = person.id - 1
      const issue = index % 4 === 0 ? 'NO_RECORD' : index % 4 === 1 ? 'LATE' : index % 4 === 2 ? 'MISSING_OUT' : null
      const firstIn = issue === 'NO_RECORD' ? null : `${date}T${isOffice(person) ? (issue === 'LATE' ? '08:58' : '08:33') : (issue === 'LATE' ? '07:28' : '07:03')}:00-05:00`
      const lastOut = issue === 'NO_RECORD' || issue === 'MISSING_OUT' ? null : `${date}T${isOffice(person) ? '17:32' : '16:02'}:00-05:00`
      return { date, person_id: person.id, name: person.name, group: person.group,
        schedule: person.current_schedule, scheduled: true,
        schedule_start: person.schedule.start.replace(today, date), schedule_end: person.schedule.end.replace(today, date),
        first_in: firstIn, last_out: lastOut, expected_minutes: 480, jornal_minutes: lastOut ? (issue === 'LATE' ? 450 : 480) : 0,
        approved_jornal_minutes: lastOut ? (issue === 'LATE' ? 450 : 480) : 0, overtime_minutes: 0, approved_overtime_minutes: 0,
        late_minutes: issue === 'LATE' ? 28 : 0, status: issue === 'NO_RECORD' ? 'NO_RECORD' : issue === 'MISSING_OUT' ? 'INCOMPLETE' : 'COMPLETE',
        mark_status: issue === 'NO_RECORD' ? 'NO_RECORD' : issue === 'MISSING_OUT' ? 'INCOMPLETE' : 'COMPLETE',
        issues: issue ? [issue] : [], raw_issues: issue ? [issue] : [], provisional: false, justification: null, manual_hours: false,
        marks: [firstIn && { id: `${date}-${person.id}-in`, occurred_at: firstIn, event_type: 'IN', source: 'DEVICE', device_name: 'Puerta principal', duplicate: false }, lastOut && { id: `${date}-${person.id}-out`, occurred_at: lastOut, event_type: 'OUT', source: 'DEVICE', device_name: 'Puerta principal', duplicate: false }].filter(Boolean), incident_resolutions: {} }
    }))
    const baseRows = searchParams.get('incidents') === 'true' ? rows.filter(row => row.issues.length) : rows
    const status = searchParams.get('status')
    const issue = searchParams.get('issue')
    const scoped = baseRows
    const filtered = scoped.filter(row => (!status || row.status === status) && (!issue || row.issues.includes(issue)))
    const counts = (items: typeof rows) => ({
      statuses: Object.fromEntries([...new Set(items.map(row => row.status))].map(key => [key, items.filter(row => row.status === key).length])),
      issues: Object.fromEntries([...new Set(items.flatMap(row => row.issues))].map(key => [key, items.filter(row => row.issues.includes(key)).length])),
    })
    return reply({ rows: filtered, total: filtered.length, page: 1, page_size: 50,
      facets: { total: scoped.length, ...counts(scoped) },
      summary: { ...counts(filtered), people: new Set(filtered.map(row => row.person_id)).size,
        expected_minutes: 0, calculated_minutes: 0, timesheet_minutes: 0 }, daily })
  }
  if (pathname.endsWith('/attendance/report')) return reply(fictionalReport(searchParams))
  return reply([])
}

function LocalAttendancePreview() {
  const [dark, setDark] = useState(previewParams.get('preview_theme') === 'dark')
  return <SessionProvider user={{ id: 1, display_name: 'Vista ficticia', roles: [], permissions: ['attendance.view', 'attendance.manage', 'attendance.justify', 'attendance.approve', 'attendance.devices.manage'] }}>
    <div style={{ minHeight: '100vh', padding: 'clamp(12px, 2.5vw, 36px)', background: 'var(--tsm-bg-canvas)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <p style={{ margin: 0, flex: 1, color: 'var(--tsm-fg-subtle)', fontSize: 12 }}>Demostración · Datos ficticios · Los cambios están desactivados</p>
        <button type="button" className="button button--secondary" onClick={() => { const next = !dark; setDark(next); document.documentElement.dataset.theme = next ? 'oscuro' : 'claro' }}><Icon name={dark ? 'themeLight' : 'themeDark'} size={16} />{dark ? 'Tema claro' : 'Tema oscuro'}</button>
      </div>
      <AttendancePage />
    </div>
  </SessionProvider>
}
const shellUser = {
  id: 1, display_name: 'Sebastian', roles: ['administrador_sistema'],
  permissions: ['dashboard.view', 'ot.view', 'production.tracking.view', 'production.order.view', 'production.view', 'planning.view',
    'attendance.view', 'attendance.manage', 'attendance.justify', 'attendance.approve', 'attendance.devices.manage', 'attendance.labor.compare',
    'production.labor.view', 'warehouse.view', 'requirements.view', 'reports.view', 'messages.view', 'users.manage', 'support.manage'],
}

function ShellAttendancePreview() {
  return <MemoryRouter initialEntries={['/attendance']}>
    <SessionProvider user={shellUser}>
      <AppShell user={shellUser}>
        <Routes>
          <Route path="/attendance" element={<AttendancePage />} />
          <Route path="*" element={<p style={{ padding: 24 }}>Vista local: sólo trae Control de asistencia. Vuelve con Personal › Control de asistencia en el menú.</p>} />
        </Routes>
      </AppShell>
    </SessionProvider>
  </MemoryRouter>
}

createRoot(document.getElementById('root')!).render(withShell ? <ShellAttendancePreview /> : <LocalAttendancePreview />)
