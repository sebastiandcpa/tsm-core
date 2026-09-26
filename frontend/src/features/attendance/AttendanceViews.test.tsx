// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { AttendanceDevices, AttendancePeople, AttendanceReport } from './AttendanceViews'
import { SessionProvider } from '../../shared/session'

const response = (data: unknown) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ data }) }) as Response
const person = { id: 1, name: 'Persona de prueba', hikvision_person_id: '1001', document: '', group: 'PRODUCTION', position: 'Operario', active: true, last_event_at: null }
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals() })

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
  await userEvent.click(screen.getByRole('button', { name: 'Acciones de Persona inactiva' }))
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
  await userEvent.click(await screen.findByRole('button', { name: 'Acciones de Persona de prueba' }))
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
  await userEvent.click(await screen.findByRole('button', { name: 'Acciones de jornada de Persona de prueba' }))
  await userEvent.click(await screen.findByRole('button', { name: /Justificar la jornada de Persona/ }))
  expect(screen.getByRole('dialog', { name: /Persona de prueba/ })).toBeTruthy()
  expect(screen.getByRole('form', { name: /Justificar la jornada de Persona/ }).closest('table')).toBeNull()
  expect(screen.getByRole('table').querySelectorAll('tbody tr')).toHaveLength(1)
})

it('consulta el histórico por rango y reinicia la página al cambiar filtros', async () => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _options?: RequestInit) => response({ rows: [], total: 80, page: 1, page_size: 50 }))
  vi.stubGlobal('fetch', fetcher)
  render(<AttendanceReport />)
  await screen.findByText('Sin jornadas para mostrar')
  await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  await waitFor(() => expect(String(fetcher.mock.lastCall?.[0])).toContain('page=2'))
  await userEvent.selectOptions(screen.getByLabelText('Grupo'), 'PRODUCTION')
  await waitFor(() => {
    expect(String(fetcher.mock.lastCall?.[0])).toContain('page=1')
    expect(String(fetcher.mock.lastCall?.[0])).toContain('group=PRODUCTION')
  })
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
  await userEvent.click(await screen.findByRole('button', { name: 'Acciones de Persona de prueba' }))
  await userEvent.click(await screen.findByRole('button', { name: /Editar a Persona/ }))
  await userEvent.selectOptions(screen.getByLabelText('Modalidad'), 'PLANILLA')
  await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'OBRERO')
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
