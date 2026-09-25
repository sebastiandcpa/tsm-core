// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { HoursComparisonPage, signedHours } from './HoursComparisonPage'
import { SessionProvider } from '../../shared/session'
import type { HoursComparison } from './api'

const response = (data: unknown) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ data }) }) as Response
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const empty = { attendance_minutes: 0, attendance_jornal_minutes: 0, attendance_overtime_minutes: 0, attendance_state: 'OFF', labor_minutes: 0, labor_jornal_minutes: 0, labor_overtime_minutes: 0, difference_minutes: 0, flag: null }
const comparison: HoursComparison = {
  from: '2026-09-21', to: '2026-09-22',
  days: [
    { date: '2026-09-21', weekday: 0, sunday: false, holiday: false },
    { date: '2026-09-22', weekday: 1, sunday: false, holiday: false },
  ],
  people: [
    {
      person_id: 1, code: '1001', name: 'Juan Pérez',
      production: { id: 10, nombre: 'PEREZ JUAN', codigo_trabajador: 'T-10' }, suggestion: null,
      days: {
        '2026-09-21': { ...empty, attendance_minutes: 570, attendance_jornal_minutes: 480, attendance_overtime_minutes: 90, attendance_state: 'OK', labor_minutes: 480, labor_jornal_minutes: 480, difference_minutes: 90, flag: 'UNALLOCATED' },
        '2026-09-22': { ...empty, attendance_minutes: 480, attendance_jornal_minutes: 480, attendance_state: 'OK', labor_minutes: 480, labor_jornal_minutes: 480 },
      },
      totals: { attendance_minutes: 1050, labor_minutes: 960, difference_minutes: 90, flagged_days: 1 },
    },
    {
      person_id: 2, code: '1002', name: 'Carlos Torres',
      production: null, suggestion: { id: 11, nombre: 'TORRES CARLOS', codigo_trabajador: 'T-11', basis: 'NOMBRE' },
      days: {
        '2026-09-21': { ...empty, attendance_minutes: 480, attendance_jornal_minutes: 480, attendance_state: 'OK', labor_minutes: null, labor_jornal_minutes: null, labor_overtime_minutes: null, difference_minutes: null },
        '2026-09-22': { ...empty, labor_minutes: null, labor_jornal_minutes: null, labor_overtime_minutes: null, difference_minutes: null },
      },
      totals: { attendance_minutes: 480, labor_minutes: null, difference_minutes: null, flagged_days: 0 },
    },
  ],
  unlinked_labor: [{ id: 11, nombre: 'TORRES CARLOS', codigo_trabajador: 'T-11', labor_minutes: 480 }],
  production_options: [
    { id: 10, nombre: 'PEREZ JUAN', codigo_trabajador: 'T-10', linked: true },
    { id: 11, nombre: 'TORRES CARLOS', codigo_trabajador: 'T-11', linked: false },
  ],
  summary: { people: 2, linked: 1, attendance_minutes: 1050, labor_minutes: 960, difference_minutes: 90, flagged_days: 1 },
  uncategorized: 3,
  tolerance_minutes: 30,
}

it('pone lado a lado el marcador y la OT y pinta sólo lo que no cuadra', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response(comparison)))
  render(<SessionProvider user={{ id: 1, display_name: 'Consulta', roles: [], permissions: ['attendance.labor.compare'] }}><HoursComparisonPage /></SessionProvider>)
  const juan = (await screen.findByText('Juan Pérez')).closest('tr') as HTMLElement
  const cells = within(juan).getAllByRole('cell')
  expect(cells[0].textContent).toBe('9.5')
  expect(cells[1].textContent).toBe('8')
  expect(cells[0].className).toContain('is-unallocated')
  expect(cells[2].className).not.toContain('is-unallocated')
  expect(cells[cells.length - 1].textContent).toBe('+1.5')
  const carlos = screen.getByText('Carlos Torres').closest('tr') as HTMLElement
  expect(carlos.textContent).toContain('Sin vincular con Personal de Producción')
  expect(within(carlos).getAllByRole('cell')[1].textContent).toBe('—')
  expect(screen.getByText(/3 personas de Producción no tienen categoría/)).toBeTruthy()
  expect(screen.getByText(/TORRES CARLOS \(8 h\)/)).toBeTruthy()
  // Quien sólo consulta no puede cambiar quién es quién.
  expect(screen.queryByText('Vincular con Personal de Producción')).toBeNull()
}, 20_000)

it('guarda la sugerencia sólo cuando alguien la confirma', async () => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response(comparison))
  vi.stubGlobal('fetch', fetcher)
  render(<SessionProvider user={{ id: 1, display_name: 'Admin', roles: [], permissions: ['attendance.labor.compare', 'attendance.manage'] }}><HoursComparisonPage /></SessionProvider>)
  await screen.findAllByText('Juan Pérez')
  expect(fetcher.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)
  const select = screen.getByLabelText('Personal de Producción de Carlos Torres') as HTMLSelectElement
  expect(select.value).toBe('11')
  expect(screen.getByText(/Sugerido por nombre/)).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Vincular la sugerida' }))
  await waitFor(() => expect(fetcher.mock.calls.some(([path, init]) =>
    String(path).endsWith('/attendance/people/2/production-link') && init?.method === 'PUT'
    && JSON.parse(String(init.body)).production_person_id === 11)).toBe(true))
  await screen.findByText('Vinculación guardada.')
}, 20_000)

it('escribe la diferencia con signo', () => {
  expect(signedHours(90)).toBe('+1.5')
  expect(signedHours(-120)).toBe('−2')
  expect(signedHours(0)).toBe('0')
  expect(signedHours(null)).toBe('—')
})
