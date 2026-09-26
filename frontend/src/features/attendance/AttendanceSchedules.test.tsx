// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { AttendanceSchedules, type Schedule } from './AttendanceSchedules'
import { SessionProvider } from '../../shared/session'

const response = (data: unknown) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ data }) }) as Response
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const day = (weekday: number, start: string, end: string, crosses = false) => ({
  weekday, start, end, break_start: '12:00', break_end: '13:00', jornal_minutes: 480, crosses_midnight: crosses,
})
const plant: Schedule = {
  id: 1, name: 'Planta', default_scope: 'PLANT', active: true, summary: 'Lun a Sáb 07:00–16:00',
  assigned_people: 0, days: [0, 1, 2, 3, 4, 5].map(weekday => day(weekday, '07:00', '16:00')),
}
const night: Schedule = {
  id: 2, name: 'Noche 19:00–04:00', default_scope: null, active: true, summary: 'Lun a Sáb 19:00–04:00',
  assigned_people: 3, days: [0, 1, 2, 3, 4, 5].map(weekday => day(weekday, '19:00', '04:00', true)),
}
const manager = { id: 1, display_name: 'RR. HH.', roles: [], permissions: ['attendance.view', 'attendance.manage'] }

it('lista los horarios sin ofrecer edición a quien sólo consulta', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response([plant, night])))
  render(<AttendanceSchedules />)
  await screen.findByText('Lun a Sáb 19:00–04:00')
  expect(screen.getByText('Habitual de planta')).toBeTruthy()
  expect(screen.getByText('Termina al día siguiente')).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Nuevo horario/ })).toBeNull()
  expect(screen.queryByRole('button', { name: /Editar/ })).toBeNull()
})

it('crea un horario con sábado de medio día y envía sólo los días trabajados', async () => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response([plant]))
  vi.stubGlobal('fetch', fetcher)
  render(<SessionProvider user={manager}><AttendanceSchedules /></SessionProvider>)
  await userEvent.click(await screen.findByRole('button', { name: /Nuevo horario/ }))
  const dialog = screen.getByRole('dialog', { name: 'Nuevo horario' })
  await userEvent.type(within(dialog).getByLabelText('Nombre'), 'Oficina con sábado')
  await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Sábado' }))
  await userEvent.clear(within(dialog).getByLabelText('Salida del Sábado'))
  await userEvent.type(within(dialog).getByLabelText('Salida del Sábado'), '12:00')
  await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Refrigerio el Sábado' }))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar horario' }))
  await screen.findByText(/Horario «Oficina con sábado» guardado/)
  const [, options] = fetcher.mock.calls.find(([, init]) => init?.method === 'POST') as [string, RequestInit]
  const body = JSON.parse(String(options.body))
  expect(body.days.map((item: { weekday: number }) => item.weekday)).toEqual([0, 1, 2, 3, 4, 5])
  expect(body.days[5]).toEqual({ weekday: 5, start: '08:00', end: '12:00', break_start: null, break_end: null })
}, 20_000)

it('el horario habitual no se puede eliminar ni desactivar desde el formulario', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response([plant, night])))
  render(<SessionProvider user={manager}><AttendanceSchedules /></SessionProvider>)
  await screen.findByText('Lun a Sáb 19:00–04:00')
  await userEvent.click(await screen.findByRole('button', { name: 'Acciones de Planta' }))
  await userEvent.click(screen.getByRole('button', { name: /Editar Planta/ }))
  const dialog = screen.getByRole('dialog', { name: 'Editar Planta' })
  expect(within(dialog).queryByRole('button', { name: 'Eliminar horario' })).toBeNull()
  expect(within(dialog).queryByLabelText('Estado')).toBeNull()
  expect(within(dialog).getAllByText('8 h')).toHaveLength(6)
})
