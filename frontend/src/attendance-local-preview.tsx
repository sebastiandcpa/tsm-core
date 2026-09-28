import { createRoot } from 'react-dom/client'
import '@fontsource/figtree/latin-400.css'
import '@fontsource/figtree/latin-500.css'
import '@fontsource/figtree/latin-600.css'
import '@fontsource/figtree/latin-700.css'
import './styles/tokens.css'
import './styles/global.css'
import './styles/workspace.css'
import './styles/approved-design-base.css'
import './styles/shell.css'
import './styles/data.css'
import './styles/approved-design.css'
import { SessionProvider } from './shared/session'
import { AttendancePage } from './features/attendance/AttendancePage'

// Página de revisión local. Todas las respuestas son ficticias y permanecen en el navegador.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
document.documentElement.dataset.attendancePreview = 'true'
const names = ['Ana Torres', 'Bruno Salazar', 'Carla Mendoza', 'Diego Rojas', 'Elena Vargas', 'Fernando Paredes', 'Gabriela León', 'Hugo Castro', 'Inés Ramírez', 'Javier Quispe', 'Karla Ruiz', 'Luis Medina']
const people = names.map((name, index) => ({ id: index + 1, person_id: index + 1, hikvision_person_id: String(1001 + index), code: String(1001 + index), name,
  document: String(70000001 + index), group: index % 4 === 0 ? 'OFFICE_SAC' : 'PRODUCTION', active: true, payroll_type: 'PLANILLA',
  worker_category: index % 4 === 0 ? 'EMPLEADO' : 'OBRERO', report_company: 'Empresa de ejemplo', report_contract: 'Contrato de ejemplo',
  position: index % 4 === 0 ? 'Administración' : 'Operario', last_event_at: null, inactive_since: null, inactive_reason: '', shift_assignments: [], birth_date: index % 3 === 0 ? `199${index % 10}-${String(index % 12 + 1).padStart(2, '0')}-${String(index + 5).padStart(2, '0')}` : null,
  current_schedule: 'Planta · 07:00–16:00', review: index % 3 === 0 ? 1 : 0,
  schedule: { workday: today, name: 'Planta', label: '07:00–16:00', scheduled: true, start: `${today}T07:00:00-05:00`, end: `${today}T16:00:00-05:00`, break_start: null, break_end: null, jornal_minutes: 480 },
  totals: { jornal_minutes: 480, overtime_minutes: 0, special_minutes: 0 },
}))
const marks = [
  [1, 'IN', '07:02'], [2, 'IN', '07:14'], [3, 'IN', '06:58'], [4, 'IN', '07:31'],
  [5, 'IN', '08:32'], [6, 'IN', '07:04'], [7, 'IN', '07:08'], [8, 'IN', '06:55'],
  [9, 'IN', '08:35'], [10, 'IN', '07:11'], [3, 'OUT', '11:30'], [8, 'OUT', '12:05'],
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
const cell = (index: number) => ({ jornal_minutes: index % 3 === 0 ? 0 : 480, overtime_minutes: 0, special_minutes: 0,
  first_in: null, last_out: null, late_minutes: 0, goal_minutes: 480, issues: index % 3 === 0 ? ['NO_RECORD'] : [],
  scheduled: true, holiday: false, provisional: false, manual: false, state: index % 3 === 0 ? 'NO_RECORD' : 'OK', justification: null, adjustment: null })
const reply = (data: unknown) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ data }) }) as Response
const deny = () => ({ ok: false, status: 403, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ error: 'Vista de ejemplo: los cambios están desactivados.' }) }) as Response

window.fetch = async (input, init) => {
  if (init?.method && init.method !== 'GET') return deny()
  const url = new URL(String(input), location.origin)
  const { pathname, searchParams } = url
  if (pathname.endsWith('/attendance/today')) return reply({ date: today, server_time: new Date().toISOString(), people, events, justifications: [],
    devices: [{ id: 1, name: 'Terminal de ejemplo', model: 'DS-K1T342', location: 'Ingreso', serial_number: null, status: 'ONLINE', active: true, paired: true, last_seen_at: new Date().toISOString(), last_event_at: null }] })
  if (pathname.endsWith('/attendance/timesheet')) {
    const dates = range(searchParams.get('from') || today, searchParams.get('to') || today)
    return reply({ from: dates[0], to: dates.at(-1), days: dates.map(date => ({ date, weekday: (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7, sunday: new Date(`${date}T12:00:00Z`).getUTCDay() === 0, holiday: false })),
      people: people.map((person, index) => ({ ...person, days: Object.fromEntries(dates.map(date => [date, cell(index)])) })),
      summary: { people: people.length, to_review: 4, cells_to_review: 4, jornal_minutes: 3840, overtime_minutes: 0, special_minutes: 0 } })
  }
  if (pathname.endsWith('/attendance/report/holidays')) return reply([])
  if (pathname.endsWith('/attendance/people')) return reply(people)
  if (pathname.endsWith('/attendance/schedules')) return reply([{ id: 1, name: 'Planta', default_scope: 'PLANT', active: true, summary: 'Lunes a sábado · 07:00–16:00', assigned_people: 9, days: Array.from({ length: 6 }, (_, weekday) => ({ weekday, start: '07:00', end: '16:00', break_start: '12:00', break_end: '13:00', jornal_minutes: 480, crosses_midnight: false })) },
    { id: 2, name: 'Oficina', default_scope: 'OFFICE', active: true, summary: 'Lunes a viernes · 08:30–18:30', assigned_people: 3, days: Array.from({ length: 5 }, (_, weekday) => ({ weekday, start: '08:30', end: '18:30', break_start: '13:00', break_end: '14:00', jornal_minutes: 540, crosses_midnight: false })) }])
  if (pathname.endsWith('/attendance/devices')) return reply([{ id: 1, name: 'Terminal de ejemplo', model: 'DS-K1T342', location: 'Ingreso principal', active: true, paired: true, status: 'ONLINE', last_seen_at: new Date().toISOString(), last_event_at: new Date().toISOString(), sync_requested_at: null, sync_completed_at: null, agent_status: 'CONNECTED', agent_reported_at: new Date().toISOString() }])
  if (pathname.endsWith('/attendance/history')) {
    const dates = range(searchParams.get('from') || today, searchParams.get('to') || today)
    const daily = dates.map((date, index) => {
      const sunday = new Date(`${date}T12:00:00Z`).getUTCDay() === 0
      return { date, total: 12, with_marks: sunday ? 0 : 8 + index % 3, to_review: sunday ? 0 : 2 + index % 3,
        complete: sunday ? 0 : 7, incomplete: sunday ? 0 : 2, no_record: sunday ? 0 : 2, open: sunday ? 0 : 1, unscheduled: sunday ? 12 : 0 }
    })
    if (searchParams.get('page_size') === '1') return reply({ rows: [], total: 0, page: 1, page_size: 1, daily })
    const rows = dates.slice(-4).reverse().filter(date => new Date(`${date}T12:00:00Z`).getUTCDay() !== 0).flatMap(date => people.map((person, index) => {
      const issue = index % 4 === 0 ? 'NO_RECORD' : index % 4 === 1 ? 'LATE' : index % 4 === 2 ? 'MISSING_OUT' : null
      const firstIn = issue === 'NO_RECORD' ? null : `${date}T${issue === 'LATE' ? '07:28' : '07:03'}:00-05:00`
      const lastOut = issue === 'NO_RECORD' || issue === 'MISSING_OUT' ? null : `${date}T16:02:00-05:00`
      return { date, person_id: person.id, name: person.name, group: person.group,
        schedule: 'Planta · 07:00–16:00', scheduled: true,
        schedule_start: `${date}T07:00:00-05:00`, schedule_end: `${date}T16:00:00-05:00`,
        first_in: firstIn, last_out: lastOut, jornal_minutes: issue === 'NO_RECORD' ? 0 : 480,
        approved_jornal_minutes: issue === 'NO_RECORD' ? 0 : 480, overtime_minutes: 0, approved_overtime_minutes: 0,
        late_minutes: issue === 'LATE' ? 28 : 0, status: issue === 'NO_RECORD' ? 'NO_RECORD' : issue === 'MISSING_OUT' ? 'INCOMPLETE' : 'COMPLETE',
        mark_status: issue === 'NO_RECORD' ? 'NO_RECORD' : issue === 'MISSING_OUT' ? 'INCOMPLETE' : 'COMPLETE',
        issues: issue ? [issue] : [], raw_issues: issue ? [issue] : [], provisional: false, justification: null, manual_hours: false,
        marks: [], incident_resolutions: {} }
    }))
    const baseRows = searchParams.get('incidents') === 'true' ? rows.filter(row => row.issues.length) : rows
    const status = searchParams.get('status')
    const issue = searchParams.get('issue')
    const filtered = baseRows.filter(row => (!status || row.status === status) && (!issue || row.issues.includes(issue)))
    const counts = (items: typeof rows) => ({
      statuses: Object.fromEntries([...new Set(items.map(row => row.status))].map(key => [key, items.filter(row => row.status === key).length])),
      issues: Object.fromEntries([...new Set(items.flatMap(row => row.issues))].map(key => [key, items.filter(row => row.issues.includes(key)).length])),
    })
    return reply({ rows: filtered, total: filtered.length, page: 1, page_size: 50,
      facets: { total: baseRows.length, ...counts(baseRows) },
      summary: { ...counts(filtered), people: new Set(filtered.map(row => row.person_id)).size,
        expected_minutes: 0, calculated_minutes: 0, timesheet_minutes: 0 }, daily })
  }
  if (pathname.endsWith('/attendance/report')) return reply({ kind: searchParams.get('kind') || 'calculated', from: searchParams.get('from') || today, to: searchParams.get('to') || today, rows: [], summary: {}, daily: [], period_status: 'DRAFT' })
  return reply([])
}

createRoot(document.getElementById('root')!).render(
  <SessionProvider user={{ id: 1, display_name: 'Vista ficticia', roles: [], permissions: ['attendance.view', 'attendance.manage', 'attendance.justify', 'attendance.devices.manage'] }}>
    <div style={{ minHeight: '100vh', padding: '12px 20px', background: 'var(--tsm-bg-canvas)' }}>
      <p style={{ margin: '0 0 12px', color: 'var(--tsm-fg-subtle)', fontSize: 12, fontWeight: 700 }}>VISTA LOCAL · DATOS FICTICIOS · CAMBIOS DESACTIVADOS</p>
      <AttendancePage />
    </div>
  </SessionProvider>,
)
