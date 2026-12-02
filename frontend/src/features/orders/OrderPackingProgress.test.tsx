// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import { OrderPackingProgress } from './components/OrderPackingProgress'
import { summarizeDraft, type PackingProgress, type SharedProgressRow } from '../production/packingProgress'
import type { WorkspaceLot } from './types'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const row = { id: '3', code: 'MA-01', description: 'Base de mástil', location: '', profile: 'Tubo 4', quantity: 20, weight: '100',
  included: true, counts: { pending: 12, enabled: 0, process: 0, ready: 8, galvanized: 0, complete: 0 } } as SharedProgressRow & { included: boolean }
const progress = {
  version: 2, initialized: true, exists_at_date: true, current_packing_version: 1, order: '2026-0146', packing_name: 'Lote 1',
  site: '', as_of: null, client: 'TELRAD', rows: [row], packing_version: 1, summary: summarizeDraft([row]), reconciliation: [],
  history: [{ id: 1, version: 2, kind: 'save', date: '2026-12-01', registered_at: '2026-12-01T15:00:00Z', user: 'Admin', observation: '', before: null, after: null }],
} as unknown as PackingProgress
const lots = [{ id: 41, name: 'Lote 1', progress: 40, status: 'En Proceso', component_count: 1, unit_count: 20, completed_count: 0 }] as WorkspaceLot[]
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
const pdf = () => new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
  status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename=Informe_Avance_OT_2026_0146.pdf' } })

function renderAvance(permissions: string[]) {
  const user = { id: 1, display_name: 'Admin', roles: ['administrador_sistema'], permissions }
  return render(<SessionProvider user={user}><OrderPackingProgress orderId={7} lots={lots} review={null} /></SessionProvider>)
}

describe('Avance · informe general de avance (TSM-PR-FOR-01)', () => {
  it('«Generar reporte» descarga el PDF del lote y corte elegidos, sin editar nada', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => String(input).includes('/avance/informe.pdf') ? pdf() : json({ data: progress }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:informe'), revokeObjectURL: vi.fn() }))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const actor = userEvent.setup()
    renderAvance(['reports.generate'])

    await actor.click(await screen.findByRole('button', { name: /Generar reporte/ }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    const url = String(fetchMock.mock.calls.find(([input]) => String(input).includes('/avance/informe.pdf'))![0])
    expect(url).toContain('/production/orders/7/packing-lists/41/avance/informe.pdf')
    const anchor = click.mock.contexts[0] as HTMLAnchorElement
    expect(anchor.download).toBe('Informe_Avance_OT_2026_0146.pdf')
  })

  it('«Hoja a mano» sigue abriendo la hoja con los estados en blanco', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => String(input).endsWith('/avance/document')
      ? json({ data: { html_report: '<!doctype html><html><body><button data-photo-report-print>Imprimir</button></body></html>' } })
      : json({ data: progress }))
    vi.stubGlobal('fetch', fetchMock)
    const target = { location: { href: '' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(target as unknown as Window)
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:hoja'), revokeObjectURL: vi.fn() }))
    const actor = userEvent.setup()
    renderAvance(['reports.generate'])
    await actor.click(await screen.findByRole('button', { name: /Hoja a mano/ }))
    await waitFor(() => expect(target.location.href).toBe('blob:hoja'))
    const init = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/avance/document'))![1]
    expect(JSON.parse(String(init?.body))).toEqual({ manual: true, as_of: null })
  })

  it('no ofrece el informe a quien no genera reportes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: progress })))
    renderAvance([])
    expect(await screen.findByText('MA-01')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Generar reporte/ })).toBeNull()
  })
})

describe('Avance · último guardado', () => {
  it('muestra la hora del avance del día publicado y del borrador abierto', async () => {
    const saved = { ...progress, last_saved: {
      published: { at: '2026-12-01T21:05:00Z', date: '2026-12-01', kind: 'save', user: 'Sebastian',
        change: { code: '1ET-5', from: 'enabled', to: 'process', quantity: 2, codes: 4 } },
      draft: { at: '2026-12-02T16:16:00Z', date: '2026-12-02', change: { code: 'X0-01', from: 'enabled', to: 'process', quantity: 3, codes: 1 } },
    } }
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: saved })))
    renderAvance([])

    const status = (await screen.findByRole('list', { name: 'Último guardado del avance' })).textContent!.replace(/\s+/g, ' ')
    expect(status).toContain('Avance del día 01/12/2026 guardado a las 16:05 por Sebastian · último cambio: 1ET-5 de Habilitado a En proceso (2 und.) y 3 códigos más')
    expect(status).toContain('Borrador del 02/12/2026 guardado a las 11:16 · último cambio: X0-01 de Habilitado a En proceso (3 und.) · aún sin cerrar la jornada')
  })

  it('indica el día en que se guardó si no coincide con el del avance', async () => {
    const late = { ...progress, last_saved: {
      published: { at: '2026-12-02T13:10:00Z', date: '2026-12-01', kind: 'save' }, draft: null,
    } }
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: late })))
    renderAvance([])

    const status = (await screen.findByRole('list', { name: 'Último guardado del avance' })).textContent!.replace(/\s+/g, ' ')
    expect(status).toContain('Avance del día 01/12/2026 guardado el 02/12/2026 a las 08:10')
    expect(status).not.toContain('Borrador')
  })
})
