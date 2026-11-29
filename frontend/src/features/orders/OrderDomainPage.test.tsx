// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { OrderSummary } from './types'
import { OrderDomainPage } from './OrderDomainPage'

vi.mock('../production/components/ProductionPanel', () => ({
  ProductionPanel: ({ activityAction }: { activityAction: ReactNode }) => <section aria-label="Producción de la orden">{activityAction}</section>,
}))
vi.mock('../production/components/SimpleProductionPanel', () => ({
  SimpleProductionPanel: () => <div data-testid="simple-production-panel" />,
}))
vi.mock('../warehouse/components/SupplyPanel', () => ({
  SupplyPanel: () => <div data-testid="supply-panel" />,
}))

const order: OrderSummary = {
  id: 98,
  number: '2026-0098',
  client: 'CENS',
  description: 'SUMINISTRO DE TORRE AUTOSOPORTADA TRIANGULAR 48M',
  status: 'En Proceso',
  dates: {
    start: '2026-07-21', end: '2027-02-24',
    doc_start: '2026-07-21', doc_commitment: '2027-02-24',
  },
  progress: { production: 14.6, warehouse: 4.2 },
  site: null,
  summary: {
    packing_lists: 2,
    fabrication_items: 199,
    supply_items: 0,
    total_weight_kg: 7563.7,
    advanced_weight_kg: 1108.05,
  },
  legacy_routes: { orders: '/legacy/orders/98' },
}

const lifecycle = {
  version: 3,
  production_status: 'ACTIVE',
  ot_status: 'ACTIVE',
  stored_state: null as string | null,
  ready_to_complete: false,
  blocking_reason: 'Se requiere 100% de fabricación en todo el alcance y un avance físico calculable.',
  can_complete: true,
  can_close: false,
  production_completed_on: null as string | null,
  closed_on: null as string | null,
}

function json(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function stubOrderRequests(lifecycleOverride: typeof lifecycle = lifecycle, productionMode: OrderSummary['production_mode'] = 'SIMPLE') {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === '/api/v1/orders/98') return json({ data: { ...order, production_mode: productionMode } })
    if (url === '/api/v1/orders/98/lifecycle') return json({ data: lifecycleOverride })
    if (url === '/api/v1/orders/98/workspace') {
      return json({ data: { tracking: { manual_messages: [], audit_events: [] } } })
    }
    throw new Error(`Solicitud inesperada: ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderProductionPage() {
  return render(<MemoryRouter initialEntries={['/production/orders/98']}>
    <Routes>
      <Route path="/production/orders/:orderId" element={<OrderDomainPage domain="production" />} />
      <Route path="/production" element={<h1>Listado de producción</h1>} />
    </Routes>
  </MemoryRouter>)
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('producción simple', () => {
  it('groups OT identity with its non-action state and navigates back from the right-side control', async () => {
    const fetchMock = stubOrderRequests()
    const actor = userEvent.setup()
    renderProductionPage()

    const title = await screen.findByRole('heading', { name: '2026-0098' })
    const header = title.closest('.production-edit-header') as HTMLElement
    expect(header).toBeTruthy()
    const crumbs = within(header).getByRole('navigation', { name: 'Ubicación' })
    expect(Array.from(crumbs.children).map((node) => node.textContent))
      .toEqual(['Seguimiento / Producción', '›', 'Producción por OT', '›', '2026-0098'])
    expect(within(crumbs).getByRole('link', { name: 'Seguimiento / Producción' }).getAttribute('href'))
      .toBe('/production')
    const state = within(header).getByLabelText('Estado: En Proceso')
    expect(within(state).getByText('En Proceso').classList.contains('status-badge--progress')).toBe(true)
    expect(within(header).queryByText('Estado')).toBeNull()

    const back = within(header).getByRole('link', { name: 'Volver a Producción' })
    expect(back.classList.contains('button--secondary')).toBe(true)
    expect(back.getAttribute('href')).toBe('/production')
    await actor.click(back)
    expect(await screen.findByRole('heading', { name: 'Listado de producción' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/orders/98', expect.objectContaining({ method: 'GET' }))
  })

  it('renders lifecycle meaning as separate semantic messages without changing status logic', async () => {
    stubOrderRequests()
    renderProductionPage()

    const panel = await screen.findByRole('region', { name: 'Cierre de producción y OT' })
    expect(within(panel).getByText('Producción: En curso')).toBeTruthy()
    expect(within(panel).getByText('OT: Abierta')).toBeTruthy()
    const blockingReason = within(panel).getByText(lifecycle.blocking_reason)
    expect(panel.querySelector('.production-lifecycle-panel__summary')?.nextElementSibling).toBe(blockingReason)
    expect(within(panel).queryByRole('button', { name: 'Marcar producción como terminada' })).toBeNull()
    expect(within(panel).queryByRole('button', { name: 'Cerrar OT' })).toBeNull()
  })

  it('dice desde cuándo terminó la producción y desde cuándo está cerrada la OT', async () => {
    stubOrderRequests({
      ...lifecycle, production_status: 'COMPLETED', ot_status: 'CLOSED',
      stored_state: 'CERRADA', can_complete: false,
      production_completed_on: '2026-09-03', closed_on: '2026-09-05',
    })
    renderProductionPage()

    const panel = await screen.findByRole('region', { name: 'Cierre de producción y OT' })
    expect(within(panel).getByText('Producción: Terminada el 03/09/2026')).toBeTruthy()
    expect(within(panel).getByText('OT: Cerrada el 05/09/2026')).toBeTruthy()
  })

  it('abre el Centro de actividad en un cajón flotante desde la cabecera', async () => {
    stubOrderRequests()
    const actor = userEvent.setup()
    renderProductionPage()

    const title = await screen.findByRole('heading', { name: '2026-0098' })
    const header = title.closest('.production-edit-header') as HTMLElement
    const aside = within(header).getByRole('complementary', { name: 'Navegación de la OT' })
    const controls = Array.from(aside.children).map((node) => node.textContent?.trim())
    expect(controls).toEqual(['Volver a Producción', 'Centro de actividad'])

    expect(document.querySelector('.order-activity')).toBeNull()

    const trigger = within(aside).getByRole('button', { name: /Centro de actividad/ })
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
    await actor.click(trigger)

    const drawer = await screen.findByRole('dialog', { name: 'Centro de actividad' })
    expect(drawer.classList.contains('activity-drawer__panel')).toBe(true)
    expect(document.querySelectorAll('.order-activity')).toHaveLength(1)

    await actor.click(within(drawer).getByRole('button', { name: 'Cerrar centro de actividad' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('ya no deja el Centro de actividad al final de la página', async () => {
    stubOrderRequests()
    renderProductionPage()

    await screen.findByRole('heading', { name: '2026-0098' })
    const workspace = document.querySelector('.object-workspace') as HTMLElement
    expect(workspace).toBeTruthy()
    expect(workspace.querySelector('.order-activity')).toBeNull()
    expect(document.getElementById('order-activity-center')).toBeNull()
  })
})

it('omite el panel de estado y cierre de OT en producción detallada', async () => {
  const fetchMock = stubOrderRequests(lifecycle, 'DETAILED')
  renderProductionPage()

  const workspace = await screen.findByRole('region', { name: 'Producción de la orden' })
  expect(within(workspace).getByRole('button', { name: 'Centro de actividad' })).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Cierre de producción y OT' })).toBeNull()
  expect(fetchMock.mock.calls.map(([input]) => String(input))).not.toContain('/api/v1/orders/98/lifecycle')
})
