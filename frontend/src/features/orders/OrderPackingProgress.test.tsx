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
  version: 2, initialized: true, exists_at_date: true, current_packing_version: 1, order: '2026-0161', packing_name: 'Lote 1',
  site: '', as_of: null, client: 'IFIT', rows: [row], packing_version: 1, summary: summarizeDraft([row]), reconciliation: [],
  history: [{ id: 1, version: 2, kind: 'save', date: '2026-12-01', registered_at: '2026-12-01T15:00:00Z', user: 'Admin', observation: '', before: null, after: null }],
} as unknown as PackingProgress
const lots = [{ id: 41, name: 'Lote 1', progress: 40, status: 'En Proceso', component_count: 1, unit_count: 20, completed_count: 0 }] as WorkspaceLot[]
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

function renderAvance(permissions: string[]) {
  const user = { id: 1, display_name: 'Admin', roles: ['administrador_sistema'], permissions }
  return render(<SessionProvider user={user}><OrderPackingProgress orderId={7} lots={lots} review={null} /></SessionProvider>)
}

describe('Avance · informe TSM-PR-FOR-01', () => {
  it('descarga el informe completo o la hoja a mano del lote y corte elegidos', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => String(input).endsWith('/avance/document')
      ? json({ data: { html_report: '<!doctype html><html><body><button data-photo-report-print>Imprimir</button>TSM-PR-FOR-01</body></html>' } })
      : json({ data: progress }))
    vi.stubGlobal('fetch', fetchMock)
    const target = { location: { href: '' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(target as unknown as Window)
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:informe'), revokeObjectURL: vi.fn() }))
    const actor = userEvent.setup()
    renderAvance(['reports.generate'])

    await actor.click(await screen.findByRole('button', { name: /Descargar PDF/ }))
    await waitFor(() => expect(target.location.href).toBe('blob:informe'))
    const [, init] = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/avance/document'))!
    expect(String(input(fetchMock))).toContain('/production/orders/7/packing-lists/41/avance/document')
    expect(JSON.parse(String(init?.body))).toEqual({ manual: false, as_of: null })

    await actor.click(screen.getByRole('button', { name: /Hoja a mano/ }))
    await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/avance/document'))).toHaveLength(2))
    const manual = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/avance/document'))[1][1]
    expect(JSON.parse(String(manual?.body))).toEqual({ manual: true, as_of: null })
  })

  it('no ofrece el informe a quien no genera reportes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: progress })))
    renderAvance([])
    expect(await screen.findByText('MA-01')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Descargar PDF/ })).toBeNull()
  })
})

function input(mock: ReturnType<typeof vi.fn>) {
  return mock.mock.calls.find(([url]) => String(url).endsWith('/avance/document'))![0]
}
