// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { AttendanceDevices, AttendancePeople, AttendanceReport } from './AttendanceViews'
import { SessionProvider } from '../../shared/session'

async function choose(label: string, option: string) {
  await userEvent.click(screen.getByRole('combobox', { name: label }))
  await userEvent.click(screen.getByRole('option', { name: option }))
}

const response = (data: unknown) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ data }) }) as Response
const person = { id: 1, name: 'Persona de prueba', hikvision_person_id: '1001', document: '', group: 'PRODUCTION', position: 'Operario', active: true, last_event_at: null }
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals() })

it('separa cada jornada, abre su evidencia y guarda la revisión en la fecha seleccionada', async () => {
  const row = { date: '2026-09-23', person_id: 1, name: 'Persona de prueba', group: 'PRODUCTION',
    first_in: null, last_out: null, jornal_minutes: 0, overtime_minutes: 0, late_minutes: 0,
    status: 'NO_RECORD', issues: ['NO_RECORD'], provisional: false, justification: null,
    manual_hours: false, incident_resolutions: {} }
  const rows = [row, { ...row, date: '2026-09-22' }, { ...row, person_id: 2, name: 'Otra persona' }]
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response({ rows, total: 3, page: 1, page_size: 50 }))
  vi.stubGlobal('fetch', fetcher)
  render(<SessionProvider user={{ id: 1, display_name: 'RR. HH.', roles: [], permissions: ['attendance.view', 'attendance.justify'] }}><AttendanceReport incidents /></SessionProvider>)
  const entry = await screen.findByRole('listitem', { name: 'Persona de prueba · 22/09/2026' })
  expect(screen.getByRole('list', { name: 'Jornadas con incidencias' }).querySelectorAll('article')).toHaveLength(3)
  const trigger = within(entry).getByRole('button', { name: 'Revisar jornada de Persona de prueba el 22/09/2026' })
  expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
  expect(trigger.hasAttribute('aria-expanded')).toBe(false)
  await userEvent.click(trigger)
  const detail = screen.getByRole('dialog', { name: 'Persona de prueba · 22/09/2026' })
  expect(within(detail).getByRole('heading', { name: 'Marcaciones originales' })).toBeTruthy()
  expect(within(entry).queryByRole('heading', { name: 'Marcaciones originales' })).toBeNull()
  await userEvent.click(within(detail).getByRole('button', { name: 'Revisar las incidencias de Persona de prueba el 22/09/2026' }))
  await userEvent.type(screen.getByLabelText('Motivo y evidencia'), 'Validación de ejemplo')
  await userEvent.click(screen.getByRole('button', { name: 'Guardar revisión' }))
  await waitFor(() => expect(fetcher.mock.calls.some(([path, options]) => String(path).endsWith('/people/1/incidents/2026-09-22/NO_RECORD') && options?.method === 'PUT')).toBe(true))
})

it.each([false, true])('abre ficha con historial y respeta el permiso de edición %s', async (canManage) => {
  const fullPerson = { ...person, report_company: 'Empresa de ejemplo', shift_assignments: [], current_schedule: 'Planta · 07:00–16:00' }
  vi.stubGlobal('fetch', vi.fn(async (path: RequestInfo | URL) => response(String(path).includes('/history?') ? [] : [fullPerson])))
  render(<SessionProvider user={{ id: 1, display_name: 'Consulta', roles: [], permissions: canManage ? ['attendance.view', 'attendance.manage'] : ['attendance.view'] }}><AttendancePeople /></SessionProvider>)
  const trigger = await screen.findByRole('button', { name: 'Ver ficha de Persona de prueba' })
  await userEvent.click(trigger)
  const drawer = screen.getByRole('dialog', { name: 'Persona de prueba' })
  expect(within(drawer).getByText('Empresa de ejemplo')).toBeTruthy()
  expect(within(drawer).getByRole('heading', { name: 'Últimas jornadas' })).toBeTruthy()
  await within(drawer).findByText('Todavía no hay jornadas anteriores registradas.')
  expect(!!within(drawer).queryByRole('button', { name: 'Editar ficha' })).toBe(canManage)
  expect(!!within(drawer).queryByRole('button', { name: 'Desactivar' })).toBe(canManage)
  await userEvent.click(within(drawer).getByRole('button', { name: 'Cerrar ficha' }))
  await waitFor(() => expect(document.activeElement).toBe(trigger))
})

it('muestra todos los filtros y separa empresa de grupo', async () => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL) => response({ rows: [], total: 0, page: 1, page_size: 50 }))
  vi.stubGlobal('fetch', fetcher)
  render(<AttendanceReport incidents />)
  await screen.findByText('Sin incidencias en este rango')
  expect(screen.queryByText('Más filtros')).toBeNull()
  await choose('Modalidad', 'Recibo por honorarios')
  await choose('Empresa', 'TSM GROUP')
  await waitFor(() => expect(String(fetcher.mock.calls.at(-1)?.[0])).toContain('company=TSM+GROUP'))
  expect(String(fetcher.mock.calls.at(-1)?.[0])).toContain('payroll_type=RHP')
  expect(new URL(String(fetcher.mock.calls.at(-1)?.[0]), 'http://localhost').searchParams.get('group')).toBe('')
})

it.each([false, true])('aplica las fechas juntas y reinicia la página del reporte %s', async incidents => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL) => response({ rows: [], total: 0, page: 1, page_size: 50 }))
  vi.stubGlobal('fetch', fetcher)
  render(<AttendanceReport incidents={incidents} />)
  await screen.findByText(incidents ? 'Sin incidencias en este rango' : 'Sin jornadas para mostrar')
  const before = fetcher.mock.calls.length
  fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-09-01' } })
  fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-09-15' } })
  expect(fetcher.mock.calls.length).toBe(before)
  await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
  await waitFor(() => expect(String(fetcher.mock.calls.at(-1)?.[0])).toContain('to=2026-09-15'))
  expect(String(fetcher.mock.calls.at(-1)?.[0])).toContain('from=2026-09-01')
})

it('permite consultar personal sin ofrecer edición al lector', async () => {
  vi.stubGlobal('fetch', vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response([person])))
  render(<AttendancePeople />)
  await screen.findByText('Persona de prueba')
  expect(screen.queryByRole('button', { name: /Editar/ })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: /Inactivos/ }))
  expect(screen.queryByText('Persona de prueba')).toBeNull()
})

it('muestra a los inactivos con su conteo y deja reactivarlos desde Editar', async () => {
  const inactive = { ...person, id: 2, name: 'Persona inactiva', active: false, inactive_since: '2026-09-20', inactive_reason: 'Renuncia' }
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response([person, inactive]))
  vi.stubGlobal('fetch', fetcher)
  render(<SessionProvider user={{ id: 1, display_name: 'Admin', roles: [], permissions: ['attendance.manage'] }}><AttendancePeople /></SessionProvider>)
  await screen.findByText('Persona de prueba')
  expect(screen.queryByText('Persona inactiva')).toBeNull()
  const filter = screen.getByRole('button', { name: /Inactivos/ })
  expect(filter.textContent).toContain('1')
  await userEvent.click(filter)
  expect(screen.getByText('Persona inactiva')).toBeTruthy()
  expect(screen.getByText(/Desde 20\/09\/2026 · Renuncia/)).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: /Editar a Persona inactiva/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Reactivar persona' }))
  expect(screen.getByRole('dialog', { name: /Reactivar a Persona inactiva/ })).toBeTruthy()
  await userEvent.type(screen.getByLabelText('Motivo'), 'Reingreso')
  await userEvent.click(screen.getByRole('button', { name: 'Confirmar reactivación' }))
  await waitFor(() => expect(fetcher.mock.calls.some(call => {
    const [path, options] = call as unknown as [string, RequestInit]
    return path.endsWith('/people/2') && options.method === 'PATCH' && JSON.parse(String(options.body)).active === true
  })).toBe(true))
}, 20_000)

it('guarda los datos administrativos con el permiso de administración', async () => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response([person]))
  vi.stubGlobal('fetch', fetcher)
  render(<SessionProvider user={{ id: 1, display_name: 'Admin', roles: [], permissions: ['attendance.manage'] }}><AttendancePeople /></SessionProvider>)
  await userEvent.click(await screen.findByRole('button', { name: /Editar a Persona/ }))
  expect(screen.getByRole('dialog', { name: /Persona de prueba/ })).toBeTruthy()
  expect(screen.getByRole('form', { name: /Editar a Persona/ }).closest('table')).toBeNull()
  expect(screen.getByRole('table').querySelectorAll('tbody tr')).toHaveLength(1)
  await userEvent.clear(screen.getByLabelText('Puesto'))
  await userEvent.type(screen.getByLabelText('Puesto'), 'Soldador')
  await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
  await screen.findByText('Datos del personal guardados.')
  expect(fetcher.mock.calls.some(call => {
    const [path, options] = call as unknown as [string, RequestInit]
    return path.endsWith('/people/1') && options.method === 'PATCH' && String(options.body).includes('Soldador')
  })).toBe(true)
})

it.each([false, true])('abre la justificación de %s en una ventana sin mover filas', async (incidents) => {
  const date = '2026-09-23'
  const row = { date, person_id: 1, name: 'Persona de prueba', group: 'PRODUCTION',
    first_in: null, last_out: null, jornal_minutes: 0, overtime_minutes: 0, late_minutes: 0,
    status: 'INCOMPLETE', issues: ['MISSING_OUT'], provisional: false, justification: null, manual_hours: false }
  vi.stubGlobal('fetch', vi.fn(async () => response({ rows: [row], total: 1, page: 1, page_size: 50 })))
  render(<SessionProvider user={{ id: 1, display_name: 'Administración', roles: ['administracion'], permissions: ['attendance.view', 'attendance.justify'] }}><AttendanceReport incidents={incidents} /></SessionProvider>)
  if (incidents) await userEvent.click(await screen.findByRole('button', { name: 'Revisar jornada de Persona de prueba el 23/09/2026' }))
  await userEvent.click(await screen.findByRole('button', { name: /Justificar la jornada de Persona/ }))
  expect(screen.getByRole('dialog', { name: /Persona de prueba/ })).toBeTruthy()
  expect(screen.getByRole('form', { name: /Justificar la jornada de Persona/ }).closest('table')).toBeNull()
  if (incidents) expect(screen.getByRole('list', { name: 'Jornadas con incidencias' }).querySelectorAll('article')).toHaveLength(1)
  else expect(screen.getByRole('table').querySelectorAll('tbody tr')).toHaveLength(1)
})

it.each([false, true])('abre cada incidencia y respeta el permiso de justificación %s', async (canJustify) => {
  const row = { date: '2026-09-23', person_id: 1, name: 'Persona de prueba', group: 'PRODUCTION',
    first_in: null, last_out: null, jornal_minutes: 0, overtime_minutes: 0, late_minutes: 0,
    status: 'NO_RECORD', issues: ['NO_RECORD'], provisional: false, justification: null,
    manual_hours: false, incident_resolutions: {} }
  vi.stubGlobal('fetch', vi.fn(async () => response({ rows: [row], total: 1, page: 1, page_size: 50 })))
  render(<SessionProvider user={{ id: 1, display_name: 'Administración', roles: ['administracion'], permissions: canJustify ? ['attendance.view', 'attendance.justify'] : ['attendance.view'] }}><AttendanceReport incidents /></SessionProvider>)
  const trigger = await screen.findByRole('button', { name: 'Revisar jornada de Persona de prueba el 23/09/2026' })
  await userEvent.click(trigger)
  const rowElement = screen.getByRole('listitem', { name: 'Persona de prueba · 23/09/2026' })
  const detail = screen.getByRole('dialog', { name: 'Persona de prueba · 23/09/2026' })
  expect(rowElement.querySelector('[title="Sin registro por verificar"]')).toBeTruthy()
  expect(within(detail).getByText(/comprueba el motivo antes de confirmar una falta/)).toBeTruthy()
  expect(!!within(detail).queryByRole('button', { name: /Justificar la jornada/ })).toBe(canJustify)
  expect(!!within(detail).queryByRole('button', { name: /Revisar las incidencias/ })).toBe(canJustify)
  if (canJustify) {
    const action = within(detail).getByRole('button', { name: 'Revisar las incidencias de Persona de prueba el 23/09/2026' })
    await userEvent.click(action)
    expect(screen.getByRole('dialog', { name: /Revisar · Persona de prueba/ })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar revisión' }))
    await waitFor(() => expect(document.activeElement).toBe(trigger))
    await userEvent.click(trigger)
  }
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  await waitFor(() => expect(document.activeElement).toBe(trigger))
  expect(within(rowElement).queryByRole('heading', { name: 'Marcaciones originales' })).toBeNull()
})

it('dibuja la jornada cerrada y deja una salida faltante como marca sin duración inventada', async () => {
  sessionStorage.setItem('tsm.attendance.history.mode', '"people"')
  const date = '2026-09-23'
  const base = { date, group: 'PRODUCTION', schedule: 'Planta · 07:00–16:00', scheduled: true,
    schedule_start: `${date}T07:00:00-05:00`, schedule_end: `${date}T16:00:00-05:00`,
    jornal_minutes: 0, approved_jornal_minutes: 0, overtime_minutes: 0, approved_overtime_minutes: 0,
    late_minutes: 0, status: 'INCOMPLETE', issues: [], provisional: false,
    justification: null, manual_hours: false, marks: [] }
  const rows = [
    { ...base, person_id: 1, name: 'Jornada cerrada', first_in: `${date}T07:10:00-05:00`, last_out: `${date}T17:00:00-05:00` },
    { ...base, person_id: 2, name: 'Salida pendiente', first_in: `${date}T07:10:00-05:00`, last_out: null },
  ]
  vi.stubGlobal('fetch', vi.fn(async () => response({ rows, total: 2, page: 1, page_size: 50 })))
  render(<AttendanceReport />)
  const table = await screen.findByRole('table')
  expect(screen.queryByRole('group', { name: 'Presentación' })).toBeNull()
  expect(screen.queryByText('Previstas')).toBeNull()
  const [closed, pending] = table.querySelectorAll('tbody tr')
  expect(closed.querySelectorAll('.shift-bar__band')).toHaveLength(2)
  expect(pending.querySelectorAll('.shift-bar__band')).toHaveLength(0)
  expect(pending.querySelectorAll('.attendance-report-shift__pending')).toHaveLength(1)
})

it('consulta el histórico por rango y reinicia la página al cambiar filtros', async () => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response({ rows: [], total: 80, page: 1, page_size: 50 }))
  vi.stubGlobal('fetch', fetcher)
  render(<AttendanceReport />)
  await screen.findByText('Sin jornadas para mostrar')
  await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  await waitFor(() => expect(String(fetcher.mock.lastCall?.[0])).toContain('page=2'))
  await choose('Grupo', 'Producción Telecom')
  await waitFor(() => {
    expect(String(fetcher.mock.lastCall?.[0])).toContain('page=1')
    expect(String(fetcher.mock.lastCall?.[0])).toContain('group=PRODUCTION')
  })
})

it('filtra incidencias desde los KPI sin perder los conteos del rango', async () => {
  const fetcher = vi.fn(async (path: RequestInfo | URL) => {
    const issue = new URL(String(path), 'http://localhost').searchParams.get('issue')
    return response({ rows: [], total: issue ? 2 : 5, page: 1, page_size: 50,
      facets: { total: 5, statuses: {}, issues: { MISSING_OUT: 2, LATE: 2, NO_RECORD: 1 } },
      summary: { statuses: {}, issues: issue ? { [issue]: 2 } : { MISSING_OUT: 2, LATE: 2, NO_RECORD: 1 }, people: 3 } })
  })
  vi.stubGlobal('fetch', fetcher)
  render(<AttendanceReport incidents />)
  const incidenceSummary = await screen.findByRole('group', { name: 'Filtrar incidencias' })
  expect(within(screen.getByRole('region', { name: 'Incidencias por revisar' })).queryByRole('group', { name: 'Filtrar incidencias' })).toBeNull()
  expect(incidenceSummary.nextElementSibling).toBe(screen.getByRole('region', { name: 'Incidencias por revisar' }))
  expect((await screen.findByRole('button', { name: /Jornadas por revisar: 5/ })).getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByRole('group', { name: 'Filtrar por tipo de incidencia' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: /Falta salida: 2/ }))
  await waitFor(() => expect(String(fetcher.mock.lastCall?.[0])).toContain('issue=MISSING_OUT'))
  expect((await screen.findByRole('button', { name: /Falta salida: 2/ })).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('button', { name: /Ingreso tardío: 2/ })).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: /Falta salida: 2/ }))
  await waitFor(() => expect(String(fetcher.mock.lastCall?.[0])).toContain('issue='))
  expect((await screen.findByRole('button', { name: /Jornadas por revisar: 5/ })).getAttribute('aria-pressed')).toBe('true')
})

it('filtra el histórico desde los KPI y permite volver a todas las jornadas', async () => {
  const fetcher = vi.fn(async (path: RequestInfo | URL) => {
    const status = new URL(String(path), 'http://localhost').searchParams.get('status')
    return response({ rows: [], total: status ? 2 : 5, page: 1, page_size: 50,
      facets: { total: 5, statuses: { COMPLETE: 3, INCOMPLETE: 2 }, issues: {} },
      summary: { statuses: status ? { [status]: 2 } : { COMPLETE: 3, INCOMPLETE: 2 }, issues: {}, people: 3 } })
  })
  vi.stubGlobal('fetch', fetcher)
  render(<AttendanceReport />)
  const historySummary = await screen.findByRole('group', { name: 'Filtrar histórico' })
  expect(historySummary.nextElementSibling?.getAttribute('aria-label')).toBe('Histórico de asistencia')
  await screen.findByRole('button', { name: /Jornadas: 5/ })
  expect(screen.queryByLabelText('Estado')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: /Marcaciones incompletas: 2/ }))
  await waitFor(() => expect(String(fetcher.mock.lastCall?.[0])).toContain('status=INCOMPLETE'))
  expect((await screen.findByRole('button', { name: /Marcaciones incompletas: 2/ })).getAttribute('aria-pressed')).toBe('true')
  await userEvent.click(screen.getByRole('button', { name: /Jornadas: 5/ }))
  await waitFor(() => expect(String(fetcher.mock.lastCall?.[0])).toContain('status='))
  expect((await screen.findByRole('button', { name: /Jornadas: 5/ })).getAttribute('aria-pressed')).toBe('true')
})

it('muestra cada terminal y evita duplicar una sincronización pendiente', async () => {
  const device = { id: 1, name: 'Ingreso principal', model: 'DS-K1T342', location: 'Planta', active: true, paired: true, status: 'OFFLINE', agent_status: 'UNREACHABLE', last_seen_at: null, last_event_at: null, sync_requested_at: new Date().toISOString(), sync_completed_at: null }
  vi.stubGlobal('fetch', vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response([device, { ...device, id: 2, name: 'Ingreso oficina', status: 'ONLINE', sync_requested_at: null }])))
  render(<SessionProvider user={{ id: 1, display_name: 'Admin', roles: [], permissions: ['attendance.devices.manage'] }}><AttendanceDevices /></SessionProvider>)
  await screen.findByText('Ingreso principal')
  expect(screen.getByText('Ingreso oficina')).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Acciones de Ingreso principal' }))
  expect((screen.getByRole('button', { name: 'Sincronizar personal' }) as HTMLButtonElement).disabled).toBe(true)
})

it('guarda la modalidad, la categoría y el cumpleaños', async () => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response([person]))
  vi.stubGlobal('fetch', fetcher)
  render(<SessionProvider user={{ id: 1, display_name: 'Admin', roles: [], permissions: ['attendance.manage'] }}><AttendancePeople /></SessionProvider>)
  await userEvent.click(await screen.findByRole('button', { name: /Editar a Persona/ }))
  await choose('Modalidad', 'Planilla')
  await choose('Categoría', 'Obrero')
  await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
  await screen.findByText('Datos del personal guardados.')
  const [, options] = fetcher.mock.calls.find(([, init]) => init?.method === 'PATCH') as [string, RequestInit]
  expect(JSON.parse(String(options.body))).toMatchObject({ payroll_type: 'PLANILLA', worker_category: 'OBRERO' })
}, 20_000)

it('la modalidad se ve en la tabla aunque no haya empresa cargada', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response([{ ...person, payroll_type: 'RHP', worker_category: 'EMPLEADO', report_company: '' }])))
  render(<AttendancePeople />)
  const row = (await screen.findByText('Persona de prueba')).closest('tr') as HTMLElement
  expect(row.textContent).toContain('Recibo por honorarios')
  expect(row.textContent).not.toContain('Sin clasificar')
}, 20_000)
