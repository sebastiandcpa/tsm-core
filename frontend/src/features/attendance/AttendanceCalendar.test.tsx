// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { AttendanceCalendar } from './AttendanceCalendar'
import { SessionProvider } from '../../shared/session'

/**
 * El calendario administra el mismo calendario laboral que usan los reportes:
 * lo que se marca aquí cambia cómo se cuenta un día. Por eso lo que se protege
 * es que pinte los feriados que ya existen y que la marca viaje con la fecha
 * del día elegido, no con la de hoy.
 */

const response = (data: unknown) => ({
  ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
  json: async () => ({ data }),
}) as Response

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())
const month = today.slice(0, 7)

afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals() })

function stubApi(holidays: { date: string; name: string }[]) {
  const fetcher = vi.fn(async (path: RequestInfo | URL) => {
    if (String(path).includes('/report/holidays')) return response(holidays)
    return response({ rows: [], total: 0, page: 1, page_size: 1, daily: [
      { date: `${month}-01`, total: 12, with_marks: 11, to_review: 3, complete: 9, incomplete: 2, no_record: 1, open: 0, unscheduled: 0 },
    ] })
  })
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}

it('pinta los feriados del mes y la actividad de cada día', async () => {
  stubApi([{ date: `${month}-01`, name: 'Día de prueba' }])
  render(<AttendanceCalendar />)
  expect(await screen.findByText('Día de prueba')).toBeTruthy()
  expect(screen.getByText('11 con marcaciones')).toBeTruthy()
  // Incompletas y sin registro se suman en una sola cifra accionable.
  expect(screen.getByText('3 por revisar')).toBeTruthy()
})

it('no ofrece marcar feriados a quien sólo consulta', async () => {
  stubApi([])
  render(<AttendanceCalendar />)
  await screen.findByRole('button', { name: /Mes anterior/ })
  expect(screen.queryByRole('button', { name: 'Marcar feriado' })).toBeNull()
})

it('marca el feriado en el día elegido, no en el de hoy', async () => {
  const fetcher = stubApi([])
  render(
    <SessionProvider user={{ id: 1, display_name: 'Admin', roles: [], permissions: ['attendance.manage'] }}>
      <AttendanceCalendar />
    </SessionProvider>,
  )
  const day = `${month}-15`
  await userEvent.click(await screen.findByRole('gridcell', { name: new RegExp(`15 de`) }))
  await userEvent.type(screen.getByLabelText('Nombre del feriado'), 'Fiesta patronal')
  await userEvent.click(screen.getByRole('button', { name: 'Marcar feriado' }))

  await waitFor(() => {
    expect(fetcher.mock.calls.some(call => {
      const [path, options] = call as unknown as [string, RequestInit]
      return path.includes('/report/holidays') && options?.method === 'POST'
        && String(options.body).includes(day) && String(options.body).includes('Fiesta patronal')
    })).toBe(true)
  })
})

it('muestra los cumpleaños del mes del personal activo, sin filtrar por grupo', async () => {
  const people = [
    { id: 1, name: 'Ana Activa', group: 'PRODUCTION', active: true, birth_date: `1990-${month.slice(5)}-01` },
    { id: 2, name: 'Otro Grupo', group: 'OFFICE_SAC', active: true, birth_date: `1985-${month.slice(5)}-01` },
    { id: 3, name: 'Baja Reciente', group: 'PRODUCTION', active: false, birth_date: `1980-${month.slice(5)}-01` },
    { id: 4, name: 'Otro Mes', group: 'PRODUCTION', active: true, birth_date: `1991-${month.slice(5) === '01' ? '02' : '01'}-15` },
  ]
  vi.stubGlobal('fetch', vi.fn(async (path: RequestInfo | URL) => {
    if (String(path).includes('/report/holidays')) return response([])
    if (String(path).includes('/attendance/people')) return response(people)
    return response({ rows: [], total: 0, page: 1, page_size: 1, daily: [] })
  }))
  render(<AttendanceCalendar />)
  await userEvent.click(await screen.findByRole('button', { name: /Cumpleaños/ }))
  const grid = screen.getByRole('grid')
  await waitFor(() => expect(within(grid).getByText('Ana Activa')).toBeTruthy())
  expect(within(grid).getByText('Otro Grupo')).toBeTruthy()
  // Las bajas no aparecen en ninguna parte; otro mes, no en esta cuadrícula.
  expect(screen.queryByText('Baja Reciente')).toBeNull()
  expect(within(grid).queryByText('Otro Mes')).toBeNull()
})

it('explica un mes futuro sin presentar la falta de marcaciones como cero', async () => {
  const next = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1)
  sessionStorage.setItem('tsm.attendance.calendar.year', JSON.stringify(next.getFullYear()))
  sessionStorage.setItem('tsm.attendance.calendar.month', JSON.stringify(next.getMonth()))
  sessionStorage.setItem('tsm.attendance.calendar.selected', JSON.stringify(today))
  const fetcher = stubApi([])

  render(<AttendanceCalendar />)

  expect(await screen.findByText('Este mes aún no ocurre. Las marcaciones aparecerán cuando lleguen sus fechas.')).toBeTruthy()
  const summary = screen.getByLabelText('Resumen del mes')
  expect(within(summary).getByText('Con marcaciones').nextElementSibling?.textContent).toBe('—')
  expect(screen.getByText('Esta fecha aún no llega; todavía no hay marcaciones.')).toBeTruthy()
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
  expect(fetcher.mock.calls.some(([path]) => String(path).includes('/attendance/history'))).toBe(false)
})
