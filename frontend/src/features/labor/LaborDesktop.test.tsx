// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import { LaborPage } from './LaborPage'
import { DataMemoryRouter } from '../../test/DataMemoryRouter'
import { Link, Route, Routes } from 'react-router-dom'
import { laborDestination, laborHoursSummary } from './desktopLabor'
import type { LaborDay, LaborRecord, LaborRoster } from './api'

const roster: LaborRoster = {
  supports_intervals: true, personal: [
    { id: 1, nombre: 'Persona de ejemplo A', codigo_trabajador: '001', linea: 'TELECOM', puesto_principal: null, puestos_secundarios: [] },
    { id: 2, nombre: 'Persona de ejemplo B', codigo_trabajador: '002', linea: 'TELECOM', puesto_principal: null, puestos_secundarios: [] },
  ],
  procesos: [{ id: 3, codigo: 'ARM', nombre: 'Armado' }],
  ots: [
    { id: 101, ot: '2026-9001', cliente: 'Cliente A', descripcion: 'Torre', en_proceso: true },
    { id: 102, ot: '2026-9002', cliente: 'Cliente B', descripcion: 'Torre', en_proceso: true },
    { id: 103, ot: '2026-9003', cliente: 'Cliente C', descripcion: 'Torre', en_proceso: false },
  ], centros_costo: [{ codigo: 'CC-001', nombre: 'Actividades generales' }],
}
const record = (id: number, person: number, hours: string, destination: number | null = 101, extra = false): LaborRecord => ({
  id, ot_id: destination, centro_costo: destination === null ? 'CC-001' : null,
  proceso_id: destination === null ? null : 3, proceso_nombre: destination === null ? null : 'Armado',
  personal: { id: person, nombre: roster.personal[person - 1].nombre }, fecha_trabajo: '2026-10-04',
  horas_trabajadas: hours, tipo_hora: extra ? 'H.S.' : 'JORNAL', nota: null, pendiente_valorizar: false,
})
const records = [record(501, 1, '8'), record(502, 1, '2', 101, true), record(503, 2, '6', 102), record(504, 2, '2', null)]
records[3].pendiente_valorizar = true
const day: LaborDay = { fecha: '2026-10-04', registros: records,
  totales_por_persona: [{ personal_id: 1, nombre: roster.personal[0].nombre, horas: '10', registros: 2 }, { personal_id: 2, nombre: roster.personal[1].nombre, horas: '8', registros: 2 }],
  tramos: [{ id: 71, personal_id: 1, fecha_trabajo: '2026-10-04', inicio: '', fin: '', hora_inicio: '07:00', hora_fin: '15:00',
    fin_dia_siguiente: false, ot_id: 101, proceso_id: 3, centro_costo: null, horas: '8', tipo_hora: 'JORNAL', nota: null,
    activo: true, version: 1, imputaciones: [{ registro_id: 501, horas: '8' }] }],
}
const user = { id: 1, display_name: 'Vista de prueba', roles: [], permissions: ['production.labor.view', 'production.labor.manage', 'production.labor.audit'] }
const json = (data: unknown) => new Response(JSON.stringify({ data }), { headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('min-width: 1100px'), addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/roster')) return json(roster)
    if (url.includes('/differences')) return json({ fecha: day.fecha, total: 0, trabajo_sin_tareo: [], horas_sin_asignacion: [], sesiones_abiertas: [], horas_en_ot_cerrada: [] })
    return json(day)
  }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, '', '/') })
const openPage = (permissions = user.permissions) => render(<DataMemoryRouter initialEntries={['/labor']}><SessionProvider user={{ ...user, permissions }}><LaborPage /></SessionProvider></DataMemoryRouter>)

it('abre Telecom en móvil y separa Grating con sus propios totales y búsqueda', async () => {
  const actor = userEvent.setup()
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  const originalFetch = window.fetch
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).includes('/roster') ? json({ ...roster, personal: [roster.personal[0], { ...roster.personal[1], linea: 'GRATING' }] }) : originalFetch(input)))
  openPage()
  await screen.findByRole('heading', { name: 'Planilla del día' })
  const filters = within(screen.getByRole('group', { name: 'Línea de producción' }))
  expect(filters.getAllByRole('button').map(button => button.textContent)).toEqual(['Producción Telecom 1', 'Producción Grating 1', 'Todos 2'])
  expect(filters.getByRole('button', { name: 'Producción Telecom 1' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('table').textContent).toContain('Persona de ejemplo A')
  expect(screen.getByRole('table').textContent).not.toContain('Persona de ejemplo B')
  expect(screen.getByLabelText('Totales del día').textContent).toContain('10 h')
  await actor.click(filters.getByRole('button', { name: 'Producción Grating 1' }))
  expect(screen.getByRole('table').textContent).toContain('Persona de ejemplo B')
  expect(screen.getByRole('table').textContent).not.toContain('Persona de ejemplo A')
  await actor.type(screen.getByRole('searchbox'), '002')
  expect(screen.getByRole('table').textContent).toContain('Persona de ejemplo B')
  await actor.clear(screen.getByRole('searchbox'))
  await actor.click(filters.getByRole('button', { name: 'Todos 2' }))
  expect(screen.getByRole('table').textContent).toContain('Persona de ejemplo A')
  expect(screen.getByRole('table').textContent).toContain('Persona de ejemplo B')
})

it('suma los registros sin duplicar tramos', () => {
  expect(laborHoursSummary(records)).toEqual({ regular: 16, extra: 2, total: 18, people: 2, records: 4 })
  expect(laborDestination({ ot_id: null, centro_costo: null })).toBe('unassigned')
})
it('muestra una jornada por persona con todas sus OT y actividades generales', async () => {
  const actor = userEvent.setup()
  window.history.replaceState({}, '', '/?ot=101')
  openPage()
  await screen.findByRole('heading', { name: 'Planilla del día' })
  const table = screen.getByRole('table', { name: 'Planilla diaria por trabajador' })
  expect(within(table).getAllByText('Persona de ejemplo A')).toHaveLength(1)
  expect(within(table).getAllByText('Persona de ejemplo B')).toHaveLength(1)
  expect(within(table).getByRole('row', { name: /Persona de ejemplo B/ }).textContent).toContain('8 h')
  await actor.click(screen.getByRole('button', { name: 'Ver jornada de Persona de ejemplo A' }))
  expect(screen.getByText(/07:00–15:00/)).toBeTruthy()
  expect(screen.getByText('Horas extra · Sin horario vinculado')).toBeTruthy()
  expect(screen.queryByText('Jornal · Sin horario vinculado')).toBeNull()
  await actor.click(screen.getByRole('button', { name: 'Ver jornada de Persona de ejemplo B' }))
  expect(screen.getByText('Actividades generales · Actividad general')).toBeTruthy()
  expect(table.textContent).toContain('Pendiente de valorizar')
  expect(screen.queryByRole('searchbox', { name: 'Buscar orden de trabajo' })).toBeNull()
})
it('filtra personas sin registros y abre su entrada directa', async () => {
  const actor = userEvent.setup()
  const originalFetch = window.fetch
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).includes('/roster') ? json({ ...roster, personal: [...roster.personal, { ...roster.personal[0], id: 3, nombre: 'Persona pendiente', codigo_trabajador: '003' }] }) : originalFetch(input)))
  openPage()
  await screen.findByRole('heading', { name: 'Planilla del día' })
  await actor.click(screen.getByRole('button', { name: 'Sin registros 1' }))
  expect(screen.getAllByRole('row')[1].textContent).toContain('Persona pendiente')
  expect(screen.getByRole('table').textContent).not.toContain('Persona de ejemplo A')
  await actor.click(screen.getByRole('button', { name: 'Registrar horas de Persona pendiente' }))
  expect(screen.getByLabelText('Trabajador fila 1').textContent).toContain('Persona pendiente')
  expect(screen.getByLabelText('Destino fila 1').textContent).toContain('Elegir destino')
})
it('conserva el borrador al volver a la planilla y agregar otra persona', async () => {
  const actor = userEvent.setup()
  openPage()
  await screen.findByRole('heading', { name: 'Planilla del día' })
  await actor.click(screen.getByRole('button', { name: 'Registrar horas de Persona de ejemplo A' }))
  fireEvent.change(screen.getByLabelText('Desde fila 1'), { target: { value: '07:00' } })
  await actor.click(screen.getByRole('button', { name: 'Cerrar' }))
  await actor.click(screen.getByRole('button', { name: 'Registrar horas de Persona de ejemplo B' }))
  expect((screen.getByLabelText('Desde fila 1') as HTMLInputElement).value).toBe('07:00')
  expect(screen.getByLabelText('Trabajador fila 2').textContent).toContain('Persona de ejemplo B')
  await actor.click(screen.getByRole('button', { name: 'Cerrar' }))
  await actor.click(screen.getByRole('button', { name: 'Registrar horas de Persona de ejemplo A' }))
  expect(screen.queryByLabelText('Trabajador fila 3')).toBeNull()
})
it('busca por código y muestra estados vacíos y diferencias', async () => {
  const actor = userEvent.setup()
  openPage()
  await screen.findByRole('heading', { name: 'Planilla del día' })
  await actor.type(screen.getByRole('searchbox', { name: 'Buscar trabajador en el tareo' }), '001')
  expect(screen.getByRole('table').textContent).not.toContain('Persona de ejemplo B')
  await actor.clear(screen.getByRole('searchbox', { name: 'Buscar trabajador en el tareo' }))
  await actor.click(screen.getByRole('button', { name: 'Sin registros 0' }))
  expect(screen.getByText('Todas las personas tienen registros')).toBeTruthy()
  await actor.click(screen.getByRole('button', { name: /Diferencias del día/ }))
  expect(screen.getByText('Sin diferencias por revisar')).toBeTruthy()
})
it('mantiene permisos, corrección y confirmación de retiro', async () => {
  const actor = userEvent.setup()
  const page = openPage(['production.labor.view'])
  await screen.findByRole('heading', { name: 'Planilla del día' })
  expect(screen.queryByRole('button', { name: /Registrar horas de/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Registrar tareo' })).toBeNull()
  expect(screen.queryByRole('button', { name: /Diferencias del día/ })).toBeNull()
  page.unmount()
  openPage()
  await screen.findByRole('heading', { name: 'Planilla del día' })
  await actor.click(screen.getByRole('button', { name: 'Ver jornada de Persona de ejemplo A' }))
  await actor.click(screen.getByRole('button', { name: 'Corregir' }))
  expect(screen.getByRole('heading', { name: 'Corregir tramo' })).toBeTruthy()
  await actor.click(screen.getByRole('button', { name: 'Cancelar corrección' }))
  await actor.click(screen.getAllByRole('button', { name: 'Quitar' })[0])
  expect(screen.getByRole('dialog').textContent).toContain('Persona de ejemplo A')
  expect(screen.getByRole('dialog').textContent).toContain('8 h')
})
it('guía el registro en tablet y celular y conserva el borrador al ampliar', async () => {
  const actor = userEvent.setup()
  let resize = () => {}
  const media = { matches: false, addEventListener: (_: string, listener: () => void) => { resize = listener }, removeEventListener: vi.fn() }
  vi.stubGlobal('matchMedia', () => media)
  openPage()
  await actor.click(await screen.findByRole('button', { name: 'Registrar horas de Persona de ejemplo A' }))
  expect(screen.getByRole('heading', { name: '¿Quién trabajó?' })).toBeTruthy()
  expect(screen.getByRole('navigation', { name: 'Vistas del tareo' })).toBeTruthy()
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))
  await actor.click(screen.getByLabelText('Destino fila 1'))
  await actor.click(screen.getByRole('option', { name: '2026-9001 · Cliente A' }))
  await actor.click(screen.getByLabelText('Proceso fila 1'))
  await actor.click(screen.getByRole('option', { name: 'Armado' }))
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))
  fireEvent.change(screen.getByLabelText('Desde fila 1'), { target: { value: '07:00' } })
  act(() => { media.matches = true; resize() })
  expect(screen.queryByRole('heading', { name: '¿De qué hora a qué hora?' })).toBeNull()
  expect((screen.getByLabelText('Desde fila 1') as HTMLInputElement).value).toBe('07:00')
})
it('no muestra cero cuando falla la auditoría', async () => {
  const originalFetch = window.fetch
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).includes('/differences') ? new Response('', { status: 503 }) : originalFetch(input)))
  openPage()
  await screen.findByRole('heading', { name: 'Planilla del día' })
  expect(screen.queryByRole('button', { name: /Diferencias del día/ })).toBeNull()
})
it('identifica nombres y OT históricos al quitar un tramo', async () => {
  const actor = userEvent.setup()
  const originalFetch = window.fetch
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).includes('/roster') ? json({ ...roster, personal: [roster.personal[1]], ots: roster.ots.slice(1) }) : originalFetch(input)))
  openPage()
  await screen.findByRole('heading', { name: 'Planilla del día' })
  await actor.click(screen.getByRole('button', { name: 'Ver jornada de Persona de ejemplo A' }))
  await actor.click(screen.getAllByRole('button', { name: 'Quitar' })[0])
  expect(screen.getByRole('dialog').textContent).toContain('Persona de ejemplo A')
  expect(screen.getByRole('dialog').textContent).toContain('la OT 101')
})
it('conserva el borrador al cancelar el cambio de día y lo reinicia solo después de descartarlo', async () => {
  const actor = userEvent.setup()
  openPage()
  await screen.findByRole('heading', { name: 'Planilla del día' })
  await actor.click(screen.getByRole('button', { name: 'Registrar horas de Persona de ejemplo A' }))
  fireEvent.change(screen.getByLabelText('Desde fila 1'), { target: { value: '07:00' } })
  expect(screen.queryByRole('button', { name: 'Día anterior' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Día siguiente' })).toBeNull()
  expect(document.querySelector('.labor-day__label')).toBeNull()
  await actor.click(screen.getByRole('button', { name: 'Cerrar' }))
  const originalDate = (screen.getByLabelText('Día del tareo', { selector: 'input' }) as HTMLInputElement).value
  fireEvent.input(screen.getByLabelText('Día del tareo', { selector: 'input' }), { target: { value: '2026-10-03' } })
  await screen.findByRole('dialog', { name: 'Tienes cambios sin guardar' })
  expect((screen.getByLabelText('Día del tareo', { selector: 'input' }) as HTMLInputElement).value).toBe(originalDate)
  await actor.click(screen.getByRole('button', { name: 'Continuar editando' }))
  await actor.click(screen.getByRole('button', { name: 'Registrar tareo' }))
  expect((screen.getByLabelText('Desde fila 1') as HTMLInputElement).value).toBe('07:00')
  await actor.click(screen.getByRole('button', { name: 'Cerrar' }))
  fireEvent.change(screen.getByLabelText('Día del tareo', { selector: 'input' }), { target: { value: '2026-10-03' } })
  await actor.click(screen.getByRole('button', { name: 'Descartar cambios y salir' }))
  await screen.findByRole('heading', { name: 'Planilla del día' })
  await actor.click(screen.getByRole('button', { name: 'Registrar tareo' }))
  await screen.findByLabelText('Desde fila 1')
  expect((screen.getByLabelText('Desde fila 1') as HTMLInputElement).value).toBe('')
  expect(screen.getByLabelText('Trabajador fila 1').textContent).toContain('Elegir trabajador')
  const clean = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(clean)
  expect(clean.defaultPrevented).toBe(false)
})

it('protege los registros por lotes al salir del módulo y recargar', async () => {
  const actor = userEvent.setup()
  render(<DataMemoryRouter initialEntries={['/labor']}><SessionProvider user={user}><Routes>
    <Route path="/labor" element={<><Link to="/orders">Abrir catálogo</Link><LaborPage /></>} />
    <Route path="/orders" element={<h1>Catálogo de OT</h1>} />
  </Routes></SessionProvider></DataMemoryRouter>)
  await screen.findByRole('heading', { name: 'Planilla del día' })
  await actor.click(screen.getByRole('button', { name: 'Registrar tareo' }))
  fireEvent.change(screen.getByLabelText('Desde fila 1'), { target: { value: '07:00' } })
  await actor.keyboard('{Escape}')
  const pending = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(pending)
  expect(pending.defaultPrevented).toBe(true)
  await actor.click(screen.getByRole('link', { name: 'Abrir catálogo' }))
  await screen.findByRole('dialog', { name: 'Tienes cambios sin guardar' })
  await actor.keyboard('{Escape}')
  await actor.click(screen.getByRole('button', { name: 'Registrar tareo' }))
  expect((screen.getByLabelText('Desde fila 1') as HTMLInputElement).value).toBe('07:00')
  await actor.keyboard('{Escape}')
  await actor.click(screen.getByRole('link', { name: 'Abrir catálogo' }))
  await actor.click(screen.getByRole('button', { name: 'Descartar cambios y salir' }))
  expect(await screen.findByRole('heading', { name: 'Catálogo de OT' })).toBeTruthy()
  const clean = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(clean)
  expect(clean.defaultPrevented).toBe(false)
})

it('protege una corrección de tramo sin marcar como cambios los valores inicialmente cargados', async () => {
  const actor = userEvent.setup()
  openPage()
  await screen.findByRole('heading', { name: 'Planilla del día' })
  await actor.click(screen.getByRole('button', { name: 'Ver jornada de Persona de ejemplo A' }))
  await actor.click(screen.getByRole('button', { name: 'Corregir' }))
  const clean = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(clean)
  expect(clean.defaultPrevented).toBe(false)
  fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '08:00' } })
  await actor.click(screen.getByRole('button', { name: 'Cancelar corrección' }))
  await screen.findByRole('dialog', { name: 'Tienes cambios sin guardar' })
  await actor.click(screen.getByRole('button', { name: 'Continuar editando' }))
  expect((screen.getByLabelText('Desde') as HTMLInputElement).value).toBe('08:00')
  await actor.click(screen.getByRole('button', { name: 'Cancelar corrección' }))
  await actor.click(screen.getByRole('button', { name: 'Descartar cambios y salir' }))
  expect(screen.queryByRole('heading', { name: 'Corregir tramo' })).toBeNull()
  const discarded = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(discarded)
  expect(discarded.defaultPrevented).toBe(false)
})

it('abre una ventana sobre la planilla, conserva el borrador con Escape y devuelve el foco', async () => {
  const actor = userEvent.setup()
  openPage()
  await screen.findByRole('heading', { name: 'Planilla del día' })
  const trigger = screen.getByRole('button', { name: 'Registrar tareo' })
  const sheet = screen.getByRole('table', { name: 'Planilla diaria por trabajador' })
  await actor.click(trigger)
  const dialog = screen.getByRole('dialog', { name: 'Registrar horas' })
  expect(dialog.contains(document.activeElement)).toBe(true)
  expect(sheet.isConnected).toBe(true)
  expect(screen.queryByText('Registro de horas')).toBeNull()
  fireEvent.change(within(dialog).getByLabelText('Desde fila 1'), { target: { value: '07:00' } })
  const save = within(dialog).getByRole('button', { name: 'Guardar tareo' })
  save.focus()
  await actor.tab()
  expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cerrar formulario' }))
  await actor.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
  await actor.click(trigger)
  expect((screen.getByLabelText('Desde fila 1') as HTMLInputElement).value).toBe('07:00')
  await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
  expect(screen.getByRole('alert').textContent).toContain('Completa trabajador')
  expect(screen.getByRole('dialog')).toBeTruthy()
})
