// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { DataMemoryRouter } from '../../test/DataMemoryRouter'
import { SimpleProductionPanel } from './components/SimpleProductionPanel'

const work = {
  version: 4, locked: false, status: 'En trabajo', responsible_id: 2, responsible_name: 'Responsable de prueba',
  started_on: '2026-10-15', finished_on: null, total: 2, done: 0, can_edit: true, can_assign: true, can_report: true,
  personnel: [{ id: 2, name: 'Responsable de prueba' }], history: [],
  items: [{ id: 11, description: 'Paneles', unit: 'UND', planned: '8.000', completed: '6.000' }, { id: 12, description: 'EEMM', unit: 'kg', planned: '10.500', completed: '0.000' }],
}
const json = (data: unknown, status = 200) => ({ ok: status < 400, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => data }) as Response
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

function mount(readOnly = false, onDirtyChange = vi.fn()) {
  render(<DataMemoryRouter initialEntries={['/']}><SimpleProductionPanel orderId={7} orderNumber="2026-SIMPLE" readOnly={readOnly} onDirtyChange={onDirtyChange} /></DataMemoryRouter>)
}

it('shows deliverables with their own units and no physical percentage or process inputs', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({ data: work })))
  mount()
  await screen.findByRole('heading', { name: 'Trabajo y entregables' })
  expect(screen.getByRole('spinbutton', { name: 'Total terminado: Paneles' })).toBeTruthy()
  expect(screen.getByRole('spinbutton', { name: 'Total terminado: EEMM' })).toBeTruthy()
  expect(screen.queryByText('Sin Packing List')).toBeNull()
  expect(screen.queryByText('Habilitado')).toBeNull()
  expect(screen.getByRole('link', { name: 'Ver reporte' }).getAttribute('href')).toContain('/7/simple-production/report')
})

it('preserves another deliverable draft when saving one result', async () => {
  const fetch = vi.fn(async (_url: string, options?: RequestInit) => json({ data: options?.method === 'POST' ? { ...work, version: 5, items: [{ ...work.items[0], completed: '7.000' }, work.items[1]] } : work }))
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  mount()
  const panel = await screen.findByRole('spinbutton', { name: 'Total terminado: Paneles' })
  const steel = screen.getByRole('spinbutton', { name: 'Total terminado: EEMM' })
  await user.clear(steel); await user.type(steel, '5.5')
  await user.clear(panel); await user.type(panel, '7')
  await user.click(screen.getByRole('button', { name: 'Guardar cantidad: Paneles' }))
  await screen.findByRole('status')
  expect((screen.getByRole('spinbutton', { name: 'Total terminado: EEMM' }) as HTMLInputElement).value).toBe('5.5')
  const post = fetch.mock.calls.find((call) => call[1]?.method === 'POST')
  expect(JSON.parse(post?.[1]?.body as string)).toMatchObject({ item_id: 11, completed: '7', expected_version: 4 })
})

it('reuses the same operation on a failed request retry', async () => {
  let attempt = 0
  const fetch = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === 'POST' && attempt++ === 0) throw new Error('Conexión interrumpida')
    return json({ data: work })
  })
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  mount()
  await screen.findByRole('heading', { name: 'Trabajo y entregables' })
  await user.click(screen.getAllByRole('button', { name: 'Completar pendiente' })[0])
  await screen.findByRole('alert')
  await user.click(screen.getAllByRole('button', { name: 'Completar pendiente' })[0])
  await waitFor(() => expect(fetch.mock.calls.filter((call) => call[1]?.method === 'POST')).toHaveLength(2))
  const calls = fetch.mock.calls.filter((call) => call[1]?.method === 'POST')
  expect(calls[0][1]?.body).toBe(calls[1][1]?.body)
})

it('prevents finishing while quantities or dates have unsaved changes', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({ data: work })))
  const changed = vi.fn()
  const user = userEvent.setup()
  mount(false, changed)
  const quantity = await screen.findByRole('spinbutton', { name: 'Total terminado: Paneles' })
  await user.clear(quantity); await user.type(quantity, '7')
  await waitFor(() => expect(changed).toHaveBeenLastCalledWith(true))
})

it('provides a read-only summary and report without mutation controls', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({ data: work })))
  mount(true)
  await screen.findByRole('heading', { name: 'Trabajo y entregables' })
  expect(screen.queryByRole('spinbutton')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Agregar entregable' })).toBeNull()
  expect(screen.getByText('Responsable de prueba')).toBeTruthy()
})

it('opens history in a floating dialog, traps focus and restores the trigger on Escape', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({ data: { ...work, history: [{
    id: 1, command: 'note', actor: 'Responsable de prueba', registered_at: '2026-10-17T12:00:00-05:00', reason: 'Revisar acabado antes de entregar.',
  }] } })))
  const user = userEvent.setup()
  mount()
  const trigger = await screen.findByRole('button', { name: 'Historial del trabajo' })
  expect(screen.queryByText('Revisar acabado antes de entregar.')).toBeNull()
  await user.click(trigger)
  const dialog = screen.getByRole('dialog', { name: 'Historial del trabajo' })
  expect(within(dialog).getByText('Revisar acabado antes de entregar.')).toBeTruthy()
  expect(dialog.parentElement?.parentElement).toBe(document.body)
  expect(document.body.style.overflow).toBe('hidden')
  await user.tab()
  const close = within(dialog).getByRole('button', { name: 'Cerrar historial del trabajo' })
  expect(document.activeElement).toBe(close)
  await user.tab()
  expect(document.activeElement).toBe(close)
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
  expect(document.body.style.overflow).not.toBe('hidden')
})

it('preserves the quantity draft when opening and closing history', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({ data: work })))
  const user = userEvent.setup()
  mount()
  const quantity = await screen.findByRole('spinbutton', { name: 'Total terminado: Paneles' })
  await user.clear(quantity); await user.type(quantity, '7')
  await user.click(screen.getByRole('button', { name: 'Historial del trabajo' }))
  expect(screen.getByText('Todavía no hay cambios registrados en este trabajo.')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Cerrar historial del trabajo' }))
  expect((quantity as HTMLInputElement).value).toBe('7')
  expect(screen.getByRole('button', { name: 'Guardar cantidad: Paneles' }).hasAttribute('disabled')).toBe(false)
})

it('treats equal decimal quantities as unchanged and only enables saving a changed amount', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({ data: work })))
  const changed = vi.fn()
  const user = userEvent.setup()
  mount(false, changed)
  const quantity = await screen.findByRole('spinbutton', { name: 'Total terminado: Paneles' })
  const save = screen.getByRole('button', { name: 'Guardar cantidad: Paneles' })
  expect((quantity as HTMLInputElement).value).toBe('6')
  expect(save.hasAttribute('disabled')).toBe(true)
  await user.clear(quantity); await user.type(quantity, '6.00')
  await waitFor(() => expect(changed).toHaveBeenLastCalledWith(false))
  expect(save.hasAttribute('disabled')).toBe(true)
  await user.clear(quantity); await user.type(quantity, '7')
  expect(save.hasAttribute('disabled')).toBe(false)
})

it('keeps saved details compact and allows opening and cancelling their editor', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({ data: work })))
  const user = userEvent.setup()
  mount()
  const edit = await screen.findByRole('button', { name: 'Editar responsable y fechas' })
  expect(screen.queryByRole('combobox', { name: 'Responsable' })).toBeNull()
  expect(screen.getByText('15/10/2026')).toBeTruthy()
  await user.click(edit)
  const responsible = screen.getByRole('combobox', { name: 'Responsable' })
  await user.selectOptions(responsible, '')
  expect(screen.getByRole('button', { name: 'Guardar responsable y fechas' }).hasAttribute('disabled')).toBe(false)
  await user.click(screen.getByRole('button', { name: 'Cancelar' }))
  expect(screen.queryByRole('combobox', { name: 'Responsable' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Editar responsable y fechas' }))
  expect((screen.getByRole('combobox', { name: 'Responsable' }) as HTMLSelectElement).value).toBe('2')
})

it('opens the setup fields immediately when the responsible or start is missing', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({ data: { ...work, responsible_id: null, responsible_name: null, started_on: null } })))
  mount()
  await screen.findByRole('combobox', { name: 'Responsable' })
  expect(screen.getByRole('button', { name: 'Usar hoy como inicio' })).toBeTruthy()
  expect(screen.getByRole('spinbutton', { name: 'Total terminado: Paneles' }).hasAttribute('disabled')).toBe(true)
  expect(screen.queryByRole('button', { name: 'Editar responsable y fechas' })).toBeNull()
})
