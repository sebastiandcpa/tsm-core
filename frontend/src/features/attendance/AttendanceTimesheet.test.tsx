// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { AttendanceTimesheet, fortnightRange, hoursOf, weekRange } from './AttendanceTimesheet'
import { SessionProvider } from '../../shared/session'
import { downloadReport, reportXlsx, tsmSacTimesheetXlsx } from './attendanceReportExport'

vi.mock('./attendanceReportExport', () => ({
  downloadReport: vi.fn(), reportXlsx: vi.fn(async () => new ArrayBuffer(1)),
  tsmSacTimesheetXlsx: vi.fn(async () => new ArrayBuffer(1)),
}))

const response = (data: unknown) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ data }) }) as Response
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks(); delete document.documentElement.dataset.nav })

const cell = (overrides: Record<string, unknown> = {}) => ({
  jornal_minutes: 480, overtime_minutes: 180, special_minutes: 0, late_minutes: 0, goal_minutes: 480, adjustment: null,
  first_in: '2026-09-21T12:00:00+00:00', last_out: '2026-09-22T00:00:00+00:00',
  issues: [], scheduled: true, holiday: false, provisional: false, manual: false,
  state: 'OK', justification: null, ...overrides,
})
const sheet = {
  from: '2026-09-21', to: '2026-09-23',
  days: [
    { date: '2026-09-21', weekday: 0, sunday: false, holiday: false },
    { date: '2026-09-22', weekday: 1, sunday: false, holiday: false },
    { date: '2026-09-23', weekday: 2, sunday: false, holiday: false },
  ],
  people: [{
    person_id: 1, code: '1001', name: 'Lamper Torres, Jose Ali', group: 'PRODUCTION', active: true, payroll_type: 'PLANILLA', review: 2,
    totals: { jornal_minutes: 960, overtime_minutes: 180, special_minutes: 0 },
    days: {
      '2026-09-21': cell(),
      '2026-09-22': cell({ overtime_minutes: 0, issues: ['MISSING_OUT'], state: 'REVIEW', last_out: null }),
      '2026-09-23': cell({ jornal_minutes: 0, overtime_minutes: 0, state: 'NO_RECORD', first_in: null, last_out: null }),
    },
  }, {
    person_id: 2, code: '1002', name: 'Cabrera Carlos, David', group: 'PRODUCTION', active: true, payroll_type: 'RHP', review: 0,
    totals: { jornal_minutes: 480, overtime_minutes: 0, special_minutes: 0 },
    days: { '2026-09-21': cell({ overtime_minutes: 0, justification: { reason: 'OBRA', note: '', jornal_minutes: 480, overtime_minutes: 0, registered_by: 'Sebastián' }, state: 'JUSTIFIED' }) },
  }],
  summary: { people: 2, to_review: 1, cells_to_review: 2, jornal_minutes: 1440, overtime_minutes: 180, special_minutes: 0 },
}

it('calcula la quincena y la semana sin pasar de hoy', () => {
  expect(fortnightRange('2026-09-24')).toEqual(['2026-09-16', '2026-09-24'])
  expect(fortnightRange('2026-09-10')).toEqual(['2026-09-01', '2026-09-10'])
  expect(fortnightRange('2026-02-20')).toEqual(['2026-02-16', '2026-02-20'])
  expect(weekRange('2026-09-24')).toEqual(['2026-09-21', '2026-09-24'])
  expect([hoursOf(480), hoursOf(450), hoursOf(30), hoursOf(0)]).toEqual(['8', '7.5', '0.5', ''])
})

it('suma las personas visibles en la fila total y la actualiza al filtrar', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response(sheet)))
  render(<AttendanceTimesheet />)
  const table = await screen.findByRole('table')
  const total = () => table.querySelector('tfoot tr') as HTMLElement
  expect(total().textContent).toContain('2 personas')
  expect(within(total()).getByText('24')).toBeTruthy()
  await userEvent.type(screen.getByLabelText('Buscar personal'), 'Lamper')
  expect(total().textContent).toContain('1 persona')
  expect(within(total()).getByText('16')).toBeTruthy()
  expect(within(total()).queryByText('24')).toBeNull()
})

it('muestra horas totales después de extras, incluye dominicales y actualiza el total visible al filtrar', async () => {
  const withSunday = { ...sheet, people: sheet.people.map((person, index) => ({ ...person,
    totals: { ...person.totals, special_minutes: index === 0 ? 90 : 0 },
  })) }
  vi.stubGlobal('fetch', vi.fn(async () => response(withSunday)))
  render(<AttendanceTimesheet />)
  const table = await screen.findByRole('table')
  const headings = within(table).getAllByRole('columnheader').map(header => header.textContent)
  expect(headings.indexOf('H. totalesTotal periodo')).toBe(headings.indexOf('H. extrasTotal periodo') + 1)
  expect(table.querySelector('tbody .is-hours-total')?.textContent).toBe('20.5')
  expect(table.querySelector('tfoot .is-hours-total')?.textContent).toBe('28.5')
  await userEvent.type(screen.getByLabelText('Buscar personal'), 'Cabrera')
  expect(table.querySelector('tfoot .is-hours-total')?.textContent).toBe('8')
})

it.each([
  ['DRAFT', 'CURRENT', 'AVANCE'],
  ['APPROVED', 'APPROVED_SNAPSHOT', 'APROBADO'],
  ['APPROVED', 'CURRENT', 'AVANCE'],
])('descarga el grupo del periodo y distingue la versión %s/%s', async (status, basis, suffix) => {
  sessionStorage.setItem('tsm.attendance.timesheet.range', JSON.stringify(['2026-09-21', '2026-09-23']))
  const report = { from: '2026-09-21', to: '2026-09-23', kind: 'timesheet',
    period_status: status, population_basis: basis, rows: [{ company: 'TSM SAC' }], filters: { group: 'PRODUCTION', search: '' } }
  const fetcher = vi.fn(async (path: RequestInfo | URL) => response(String(path).includes('/attendance/report?') ? report : sheet))
  vi.stubGlobal('fetch', fetcher)
  render(<AttendanceTimesheet />)
  await screen.findByText('Cabrera Carlos, David')
  await userEvent.type(screen.getByLabelText('Buscar personal'), 'Lamper')
  await userEvent.click(screen.getByRole('button', { name: 'Descargar Excel' }))
  await waitFor(() => expect(downloadReport).toHaveBeenCalled())
  const query = new URL(String(fetcher.mock.calls.find(call => String(call[0]).includes('/attendance/report?'))![0]), 'http://localhost').searchParams
  expect(Object.fromEntries(query)).toEqual({ from: '2026-09-21', to: '2026-09-23', group: 'PRODUCTION', include_inactive: 'false', kind: 'timesheet' })
  expect(tsmSacTimesheetXlsx).toHaveBeenCalledWith(report)
  expect(vi.mocked(downloadReport).mock.calls[0][2]).toContain(`_${suffix}.xlsx`)
})

it('incluye otras empresas en el Excel general sin descartarlas en la plantilla TSM SAC', async () => {
  const report = { from: '2026-09-21', to: '2026-09-23', kind: 'timesheet', rows: [{ company: 'Otra empresa' }] }
  vi.stubGlobal('fetch', vi.fn(async (path: RequestInfo | URL) => response(String(path).includes('/attendance/report?') ? report : sheet)))
  render(<AttendanceTimesheet />)
  await screen.findByText('Cabrera Carlos, David')
  await userEvent.click(screen.getByRole('button', { name: 'Descargar Excel' }))
  await waitFor(() => expect(reportXlsx).toHaveBeenCalledWith(report))
  expect(tsmSacTimesheetXlsx).not.toHaveBeenCalled()
})

it('abre por defecto los obreros de Telecom y pinta lo que hay que revisar', async () => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response(sheet))
  vi.stubGlobal('fetch', fetcher)
  render(<AttendanceTimesheet />)
  await screen.findByText('Lamper Torres, Jose Ali')
  expect(String(fetcher.mock.calls[0][0])).toContain('group=PRODUCTION')
  expect((screen.getByLabelText('Periodo') as HTMLSelectElement).value).toBe('fortnight')
  expect(screen.getByLabelText('Desde')).toBeTruthy()
  expect((screen.getByLabelText('Grupo') as HTMLSelectElement).selectedOptions[0].textContent).toBe('Producción')
  expect(screen.getByText('s/m').closest('td')?.className).toContain('is-no-record')
  const obra = screen.getAllByTitle(/Cabrera .* Lun 21\/09 · En obra/)
  expect(obra[0].className).toContain('is-justified')
  expect(obra[0].textContent).toBe('8')
  expect(screen.getByText('2 por revisar · Código 1001')).toBeTruthy()
  expect(screen.getByText('Planilla')).toBeTruthy()
  expect(screen.getByText('Recibo por honorarios')).toBeTruthy()
  await userEvent.click(screen.getByRole('checkbox', { name: 'Mostrar solo incidencias' }))
  expect(screen.queryByText('Cabrera Carlos, David')).toBeNull()
})

it('explica por qué la aprobación espera las incidencias pendientes', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response({ ...sheet, period: { status: 'REVIEW', updated_at: null, snapshot_available: false } })))
  render(<SessionProvider user={{ id: 1, display_name: 'Administrador', roles: [], permissions: ['attendance.view', 'attendance.approve'] }}><AttendanceTimesheet /></SessionProvider>)
  const approve = await screen.findByRole('button', { name: 'Aprobar tareo' }) as HTMLButtonElement
  expect(approve.disabled).toBe(true)
  expect(screen.getByText(/jornadas pendientes/).textContent).toContain('2 jornadas pendientes de 1 persona')
})

it('la celda abre las horas del día: lo marcado, el motivo y las horas que se pagan', async () => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response(sheet))
  vi.stubGlobal('fetch', fetcher)
  render(<SessionProvider user={{ id: 1, display_name: 'RR. HH.', roles: [], permissions: ['attendance.view', 'attendance.justify'] }}><AttendanceTimesheet /></SessionProvider>)
  await userEvent.click(await screen.findByRole('button', { name: /Lamper Torres, Jose Ali · Mar 22\/09 .*Falta salida/ }))
  const dialog = screen.getByRole('dialog', { name: /Lamper Torres, Jose Ali · Mar 22\/09/ })
  expect(within(dialog).getByText('Lo que marcó el terminal')).toBeTruthy()
  expect(within(dialog).getByText('Nadie registró un motivo para este día.')).toBeTruthy()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Jornal completo (8 h)' }))
  await userEvent.type(within(dialog).getByLabelText('Nota'), 'Salió 16:00 según supervisor')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar horas' }))
  const [path, options] = fetcher.mock.calls.find(([, init]) => init?.method === 'PUT') as [string, RequestInit]
  expect(path).toContain('/api/v1/attendance/people/1/timesheet/2026-09-22')
  expect(JSON.parse(String(options.body))).toEqual({ jornal_minutes: 480, overtime_minutes: 0, note: 'Salió 16:00 según supervisor' })
}, 20_000)

it('quien administra desactiva a una persona desde su nombre', async () => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response(sheet))
  vi.stubGlobal('fetch', fetcher)
  render(<SessionProvider user={{ id: 1, display_name: 'RR. HH.', roles: [], permissions: ['attendance.view', 'attendance.manage'] }}><AttendanceTimesheet /></SessionProvider>)
  await userEvent.click(await screen.findByRole('button', { name: 'Estado de Cabrera Carlos, David' }))
  await userEvent.type(within(screen.getByRole('dialog', { name: 'Cabrera Carlos, David' })).getByLabelText('Motivo'), 'Cese de contrato')
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Cabrera Carlos, David' })).getByRole('button', { name: 'Desactivar persona' }))
  const [path, options] = fetcher.mock.calls.find(([, init]) => init?.method === 'PATCH') as [string, RequestInit]
  expect(path).toContain('/api/v1/attendance/people/2')
  expect(JSON.parse(String(options.body))).toMatchObject({ active: false, status_reason: 'Cese de contrato' })
}, 20_000)

it('la leyenda filtra: deja solo a quienes tienen ese estado y apaga lo demás', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response(sheet)))
  render(<AttendanceTimesheet />)
  await screen.findByText('Cabrera Carlos, David')
  const noRecord = screen.getByRole('button', { name: /Sin marcaciones \(s\/m\)/ })
  expect(noRecord.textContent).toContain('1')
  await userEvent.click(noRecord)
  expect(noRecord.getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByText('Cabrera Carlos, David')).toBeNull()
  expect(screen.getByText('s/m').closest('td')?.className).toContain('is-focused')
  expect(screen.getAllByTitle(/Lamper .* Lun 21\/09/)[0].className).toContain('is-dim')
  await userEvent.click(screen.getByRole('button', { name: 'Ver todo' }))
  expect(screen.getByText('Cabrera Carlos, David')).toBeTruthy()
})

it('amplía la tabla junto con sus filtros y permite salir con Escape', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response(sheet)))
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
  render(<SessionProvider user={{ id: 1, display_name: 'RR. HH.', roles: [], permissions: ['attendance.view', 'attendance.justify'] }}><AttendanceTimesheet /></SessionProvider>)
  await screen.findByText('Lamper Torres, Jose Ali')
  await userEvent.click(screen.getByRole('button', { name: 'Ampliar tabla' }))
  const panel = screen.getByRole('dialog', { name: 'Tareo ampliado' })
  expect(panel.getAttribute('aria-modal')).toBe('false')
  expect(panel.className).toContain('attendance-timesheet-panel--expanded')
  expect(within(panel).getByLabelText('Grupo')).toBeTruthy()
  expect(within(panel).getByRole('region', { name: 'Tabla de tareo' })).toBeTruthy()
  expect(document.body.style.overflow).toBe('')
  await userEvent.click(screen.getByRole('button', { name: /Lamper Torres, Jose Ali · Mar 22\/09 .*Falta salida/ }))
  expect(screen.getByRole('dialog', { name: /Lamper Torres, Jose Ali/ })).toBeTruthy()
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog', { name: /Lamper Torres, Jose Ali/ })).toBeNull()
  expect(panel.className).toContain('attendance-timesheet-panel--expanded')
  await userEvent.keyboard('{Escape}')
  expect(panel.className).not.toContain('attendance-timesheet-panel--expanded')
  expect(document.body.style.overflow).toBe('')
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ampliar tabla' })))
})

it('reserva la navegación superior y lateral al ampliar y permite seguir usándola', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response(sheet)))
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
  document.documentElement.dataset.nav = 'rail'
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('appbar')) return new DOMRect(64, 0, 1416, 58)
    if (this.classList.contains('appbar__menu')) return new DOMRect(0, 0, 64, 668)
    if (this.classList.contains('attendance-navigation')) return new DOMRect(76, 66, 1392, 110)
    return new DOMRect()
  })
  const navigate = vi.fn()
  render(<div className="app-shell"><header className="appbar"><nav className="appbar__menu"><button onClick={navigate}>Dashboard</button></nav></header><nav className="attendance-navigation"><button>Jornada</button></nav><AttendanceTimesheet /></div>)
  await screen.findByText('Lamper Torres, Jose Ali')
  await userEvent.click(screen.getByRole('button', { name: 'Ampliar tabla' }))
  const panel = screen.getByRole('dialog', { name: 'Tareo ampliado' })
  expect(panel.style.top).toBe('70px')
  expect(panel.style.left).toBe('76px')
  await userEvent.click(screen.getByRole('button', { name: 'Dashboard' }))
  expect(navigate).toHaveBeenCalledOnce()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Dashboard' }))
  expect(screen.getByRole('dialog', { name: 'Tareo ampliado' })).toBeTruthy()
})

it('las fechas se aplican juntas con «Aplicar», no al elegir cada una', async () => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response(sheet))
  vi.stubGlobal('fetch', fetcher)
  render(<AttendanceTimesheet />)
  await screen.findByText('Lamper Torres, Jose Ali')
  const calls = fetcher.mock.calls.length
  const apply = screen.getByRole('button', { name: 'Aplicar' }) as HTMLButtonElement
  expect(apply.disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-09-01' } })
  fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-09-15' } })
  expect(fetcher.mock.calls.length).toBe(calls)
  await userEvent.click(apply)
  await screen.findByText('Lamper Torres, Jose Ali')
  const last = String(fetcher.mock.calls[fetcher.mock.calls.length - 1][0])
  expect(last).toContain('from=2026-09-01')
  expect(last).toContain('to=2026-09-15')
  expect((screen.getByLabelText('Periodo') as HTMLSelectElement).value).toBe('custom')
}, 20_000)

it('el ajuste a mano dice quién lo cambió y por qué, sin la cifra calculada', async () => {
  const adjusted = structuredClone(sheet)
  adjusted.people[0].days['2026-09-22'] = cell({ state: 'ADJUSTED', adjustment: {
    jornal_minutes: 480, overtime_minutes: 0, calculated_jornal_minutes: 0, calculated_overtime_minutes: 0,
    note: 'Olvidó marcar', updated_by: 'Sebastian', updated_at: '2026-09-24T20:01:00+00:00',
  } })
  vi.stubGlobal('fetch', vi.fn(async () => response(adjusted)))
  render(<AttendanceTimesheet />)
  await screen.findByText('Lamper Torres, Jose Ali')
  const title = screen.getAllByTitle(/Lamper .* Mar 22\/09/)[0].getAttribute('title') || ''
  expect(title).toContain('Ajustado a mano por Sebastian: Olvidó marcar')
  expect(title).not.toContain('calculado')
})
