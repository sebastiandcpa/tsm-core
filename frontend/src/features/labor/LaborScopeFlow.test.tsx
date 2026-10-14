// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import { LaborPage } from './LaborPage'
import { DataMemoryRouter } from '../../test/DataMemoryRouter'
import type { LaborStructure } from './api'

const structures: LaborStructure[] = [1, 2].map((id) => ({ id, ot_id: 101, codigo: `M0${id}`, alcance_id: 7,
  sub_ot_id: 8, sub_ot: '2026-0130-1', descripcion: 'Dos mástiles', tipo_id: 9, tipo: 'A', tipo_nombre: 'Mástil', site_id: id, site: `Site ${id}` }))
const roster = { supports_intervals: true, supports_labor_scope: true, supports_labor_lots: true,
  personal: [{ id: 11, nombre: 'Juan Prueba', codigo_trabajador: null, linea: null, puesto_principal: null, puestos_secundarios: [] }],
  procesos: [{ id: 3, codigo: 'arm', nombre: 'Armado' }], ots: [{ id: 101, ot: '2026-0130', cliente: 'Prueba', descripcion: null, en_proceso: false }],
  centros_costo: [], estructuras: structures, packing_lists: [{ id: 41, ot_id: 101, nombre: 'PL M01 posterior', site: 'Site 1', estructura_ids: [1] }] }
function response(data: unknown) { return { ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ data }) } as Response }
beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, '', '/') })

async function choose(actor: ReturnType<typeof userEvent.setup>, control: HTMLElement, value: string) {
  await actor.click(control)
  const option = screen.getAllByRole('option').find((item) => (item as HTMLButtonElement).value === value)
  if (!option) throw new Error(`Missing picker option ${value}`)
  await actor.click(option)
}

it('prefills OT from Alcance, saves structure without PL and changes retry key for a different destination', async () => {
  window.history.replaceState({}, '', '/labor?ot=101')
  const writes: Record<string, unknown>[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes('/roster')) return response(roster)
    if (String(input).includes('/batch')) {
      writes.push(JSON.parse(String(init?.body)))
      if (writes.length <= 2) throw new TypeError('Respuesta perdida')
      return response({ registros: [] })
    }
    return response({ fecha: '2026-09-21', registros: [], totales_por_persona: [], tramos: [] })
  }))
  render(<DataMemoryRouter initialEntries={['/labor']}><SessionProvider user={{ id: 7, display_name: 'Planta', roles: [], permissions: ['production.labor.view', 'production.labor.manage'] }}><LaborPage /></SessionProvider></DataMemoryRouter>)
  const actor = userEvent.setup()
  await actor.click(await screen.findByRole('button', { name: 'Registrar tareo' }))
  expect((screen.getByLabelText('Destino fila 1') as HTMLSelectElement).value).toBe('101')
  expect(screen.queryByRole('heading', { name: 'Agregar horas' })).toBeNull()
  expect(screen.queryByText('Carga rápida de varios trabajadores')).toBeNull()
  await choose(actor, screen.getByLabelText('Trabajador fila 1'), '11')
  await choose(actor, screen.getByLabelText('Proceso fila 1'), '3')
  await actor.click(screen.getByRole('button', { name: 'Detalles fila 1' }))
  await actor.click(screen.getByRole('button', { name: 'Desde y hasta' }))
  fireEvent.change(screen.getByLabelText('Desde fila 1'), { target: { value: '08:00' } })
  fireEvent.change(screen.getByLabelText('Hasta fila 1'), { target: { value: '10:00' } })
  await actor.click(screen.getByText('Alcance fila 1 (opcional)'))
  const group = screen.getByRole('group', { name: 'Alcance fila 1 (opcional)' })
  await actor.click(within(group).getByRole('checkbox', { name: /M01/ }))
  expect((screen.getByLabelText('Trabajador fila 1') as HTMLSelectElement).value).toBe('11')
  expect((screen.getByLabelText('Proceso fila 1') as HTMLSelectElement).value).toBe('3')
  expect((screen.getByLabelText('Desde fila 1') as HTMLInputElement).value).toBe('08:00')
  expect((screen.getByLabelText('Hasta fila 1') as HTMLInputElement).value).toBe('10:00')
  await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
  await screen.findByRole('alert')
  expect(writes[0]).toMatchObject({ filas: [{ ot_id: 101, estructura_ids: [1], hora_inicio: '08:00', hora_fin: '10:00' }] })
  expect((writes[0].filas as Record<string, unknown>[])[0]).not.toHaveProperty('packing_list_id')
  await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
  await waitFor(() => expect(writes).toHaveLength(2))
  expect(writes[1].idempotency_key).toBe(writes[0].idempotency_key)
  await actor.click(within(group).getByRole('checkbox', { name: /M01/ }))
  await actor.click(within(group).getByRole('checkbox', { name: /M02/ }))
  await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
  await waitFor(() => expect(writes).toHaveLength(3))
  expect(writes[2].idempotency_key).not.toBe(writes[0].idempotency_key)
  expect(writes[2]).toMatchObject({ filas: [{ estructura_ids: [2] }] })
  await screen.findByText('Tareo guardado. Las horas se contabilizaron una sola vez.')
  expect(screen.getAllByText('Tareo guardado. Las horas se contabilizaron una sola vez.')).toHaveLength(1)
})

it('corrects an existing scope interval in the same page and returns to the main registration', async () => {
  const interval = { id: 71, personal_id: 11, fecha_trabajo: '2026-09-21', hora_inicio: '08:00', hora_fin: '10:00', fin_dia_siguiente: false, ot_id: 101, proceso_id: 3, centro_costo: null, horas: '2.000', tipo_hora: null, version: 1, estructura_ids: [1], estructuras: [structures[0]], imputaciones: [{ registro_id: 501, horas: '2.000' }] }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).includes('/roster')) return response(roster)
    return response({ fecha: '2026-09-21', registros: [{ id: 501, personal: { id: 11, nombre: 'Juan Prueba' }, ot_id: 101, proceso_id: 3, proceso_nombre: 'Armado', horas_trabajadas: '2.000', tipo_hora: 'JORNAL', pendiente_valorizar: false }], totales_por_persona: [{ personal_id: 11, nombre: 'Juan Prueba', horas: '2.000' }], tramos: [interval] })
  }))
  render(<DataMemoryRouter initialEntries={['/labor']}><SessionProvider user={{ id: 7, display_name: 'Planta', roles: [], permissions: ['production.labor.view', 'production.labor.manage'] }}><LaborPage /></SessionProvider></DataMemoryRouter>)
  const actor = userEvent.setup()
  await actor.click(await screen.findByRole('button', { name: 'Registrar tareo' }))
  await choose(actor, screen.getByLabelText('Trabajador fila 1'), '11')
  await choose(actor, screen.getByLabelText('Destino fila 1'), '101')
  await choose(actor, screen.getByLabelText('Proceso fila 1'), '3')
  await actor.type(screen.getByLabelText('Desde fila 1'), '07:00')
  await actor.type(screen.getByLabelText('Hasta fila 1'), '10:00')
  await actor.click(screen.getByRole('button', { name: 'Cerrar' }))
  await actor.click(screen.getByRole('button', { name: 'Ver jornada de Juan Prueba' }))
  await actor.click(screen.getByRole('button', { name: 'Corregir' }))
  expect(screen.queryByRole('heading', { name: 'Registrar tareo' })).toBeNull()
  expect(screen.getByRole('heading', { name: 'Corregir tramo' })).toBeTruthy()
  expect((screen.getByLabelText('Desde') as HTMLInputElement).value).toBe('08:00')
  await actor.click(screen.getByText('Estructuras de Alcance (opcional)'))
  expect((screen.getByRole('checkbox', { name: /M01/ }) as HTMLInputElement).checked).toBe(true)
  await actor.click(screen.getByRole('button', { name: 'Cancelar corrección' }))
  await actor.click(screen.getByRole('button', { name: 'Registrar tareo' }))
  expect(screen.getByRole('heading', { name: 'Registrar horas' })).toBeTruthy()
  expect(screen.queryByRole('heading', { name: 'Corregir tramo' })).toBeNull()
  expect((screen.getByLabelText('Trabajador fila 1') as HTMLSelectElement).value).toBe('11')
  expect((screen.getByLabelText('Destino fila 1') as HTMLSelectElement).value).toBe('101')
  expect((screen.getByLabelText('Proceso fila 1') as HTMLSelectElement).value).toBe('3')
  expect((screen.getByLabelText('Desde fila 1') as HTMLInputElement).value).toBe('07:00')
  expect((screen.getByLabelText('Hasta fila 1') as HTMLInputElement).value).toBe('10:00')
})
