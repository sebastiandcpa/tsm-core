// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import { PackingProgressPanel } from './components/PackingProgressPanel'
import type { PackingProgress, ProgressRow } from './packingProgress'

function fixture(initialized = true): PackingProgress {
  const row: ProgressRow = { id: '1', code: '1ET-44', description: 'Montante', profile: 'L', material: 'A36', location: 'Torre', quantity: 10, weight: '162', unit_weight: '16.2', included: true, perneria: false, counts: { pending: 10, enabled: 0, process: 0, ready: 0, galvanized: 0, complete: 0 } }
  const measure = { quantity: 0, weight: 0, quantity_percent: 0, weight_percent: 0 }
  const pending = { quantity: 10, weight: 162, quantity_percent: 100, weight_percent: 100 }
  return { rows: [row], client: '', version: initialized ? 1 : 0, initialized, packing_version: 2, current_packing_version: 2,
    order: '2026-0146', packing_name: 'Lote 1', site: '', exists_at_date: initialized, as_of: null, reconciliation: [], history: [],
    summary: { codes: 1, quantity: 10, weight: 162, known_weight_codes: 1, missing_weight_codes: 0, coverage_complete: true, fabrication_finished_quantity: 0,
      states: { pending, enabled: measure, process: measure, ready: measure, galvanized: measure, complete: measure },
      groups: { pending, fabrication: measure, ready: measure, galvanized: measure, complete: measure } } }
}
function json(data: unknown, status = 200): Response {
  return { ok: status < 400, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => data } as Response
}
function mount(data: PackingProgress, canEdit = true, mutate?: (body: Record<string, unknown>) => Response | Promise<Response>) {
  const writes: Record<string, unknown>[] = []
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const payload = JSON.parse(init.body as string); writes.push(payload)
      return mutate ? mutate(payload) : json({ data: { ...data, version: data.version + 1, initialized: true, exists_at_date: true } })
    }
    return json({ data: path.endsWith('/sources') ? [] : data })
  })
  vi.stubGlobal('fetch', fetch)
  render(<SessionProvider user={{ id: 1, display_name: 'Producción', roles: [], permissions: ['production.order.view', ...(canEdit ? ['production.edit'] : [])] }}><PackingProgressPanel orderId={7} packingListId={41} canEdit={canEdit} refreshKey={0} onManage={() => undefined} /></SessionProvider>)
  return { writes, fetch }
}
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('Avance dentro del packing list', () => {
  it('requiere revisar el alcance antes de crear y conserva pernería excluida', async () => {
    const data = fixture(false)
    data.rows.push({ ...data.rows[0], id: '2', code: 'PERN-1', perneria: true, included: false })
    const { writes } = mount(data)
    const create = await screen.findByRole('button', { name: 'Crear control de avance' })
    expect((create as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByLabelText('Incluir PERN-1') as HTMLInputElement).checked).toBe(false)
    fireEvent.click(screen.getByLabelText(/Confirmo la distribución inicial/))
    fireEvent.click(create)
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({ action: 'initialize', confirmed: true, expected_version: 0, packing_version: 2,
      rows: [{ id: '1', included: true, counts: { pending: 10 } }, { id: '2', included: false }] })
  })
  it('guarda varias celdas y reutiliza la clave si se reintenta el mismo guardado', async () => {
    let calls = 0
    const data = fixture()
    const { writes } = mount(data, true, () => ++calls === 1 ? json({ error: { code: 'TIMEOUT', message: 'Reintenta el guardado' } }, 503) : json({ data: { ...data, version: 2 } }))
    fireEvent.change(await screen.findByLabelText('Listo 1ET-44'), { target: { value: '8' } })
    expect(screen.getByLabelText('Pendiente 1ET-44').textContent).toBe('2')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar 1 filas' }))
    await screen.findByText('Reintenta el guardado')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar 1 filas' }))
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(writes[0]).toEqual(writes[1])
    expect(writes[0]).toMatchObject({ action: 'save', rows: [{ id: '1', counts: { ready: 8, pending: 2 } }] })
  })
  it('envía un movimiento atómico de 8 piezas de proceso a listo', async () => {
    const data = fixture()
    data.rows[0].counts = { ...data.rows[0].counts, pending: 0, process: 10 }
    const { writes } = mount(data)
    fireEvent.click(await screen.findByRole('button', { name: 'Mover cantidad' }))
    fireEvent.change(screen.getByLabelText('Piezas a mover'), { target: { value: '8' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar movimiento' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({ action: 'move', move: { id: '1', from: 'process', to: 'ready', quantity: 8 } })
    expect(writes[0]).not.toHaveProperty('rows')
  })
  it('mantiene los cambios visibles ante un conflicto y permite recargar', async () => {
    const data = fixture()
    mount(data, true, () => json({ error: { code: 'CONFLICT', message: 'Otra persona modificó Avance' } }, 409))
    fireEvent.change(await screen.findByLabelText('Listo 1ET-44'), { target: { value: '8' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar 1 filas' }))
    await screen.findByText('Otra persona modificó Avance')
    expect((screen.getByLabelText('Listo 1ET-44') as HTMLInputElement).value).toBe('8')
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios y recargar' }))
    await waitFor(() => expect((screen.getByLabelText('Listo 1ET-44') as HTMLInputElement).value).toBe('0'))
  })
  it('respeta permisos de lectura y muestra S/D en pesos desconocidos', async () => {
    const data = fixture()
    data.rows[0].weight = null; data.summary.weight = null; data.summary.coverage_complete = false; data.summary.missing_weight_codes = 1
    mount(data, false)
    await screen.findByText('Sin datos de peso')
    expect((screen.getByLabelText('Listo 1ET-44') as HTMLInputElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Guardar 0 filas' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Informe PDF' })).toBeNull()
    expect(screen.getAllByText('S/D').length).toBeGreaterThan(0)
    expect(screen.getByText(/Cobertura de peso incompleta/)).toBeTruthy()
  })
  it('bloquea el guardado de piezas fraccionadas y los excedentes', async () => {
    mount(fixture())
    const ready = await screen.findByLabelText('Listo 1ET-44')
    fireEvent.change(ready, { target: { value: '11' } })
    expect((screen.getByRole('button', { name: 'Guardar 1 filas' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('10 piezas enteras')
    fireEvent.change(ready, { target: { value: '1.5' } })
    expect((screen.getByRole('button', { name: 'Guardar 1 filas' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
