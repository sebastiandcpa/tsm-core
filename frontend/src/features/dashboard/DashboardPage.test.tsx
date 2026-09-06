// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import type { DashboardData } from './api'
import { DashboardPage } from './DashboardPage'

const dashboardUser: CurrentUser = {
  id: 1,
  display_name: 'Supervisión de prueba',
  roles: ['administrador_sistema'],
  permissions: ['ot.view'],
}

const dashboardData: DashboardData = {
  period: { from: '2026-08-24', to: '2026-09-06' },
  kpis: {
    orders_in_fabrication: 3,
    man_hours: '126.500',
    participating_workers: 7,
    delayed_orders: 1,
  },
  charts: {
    man_hours_by_process: [
      { process_id: 1, code: 'hab', name: 'Habilitado', man_hours: '80.000' },
      { process_id: 2, code: 'sol', name: 'Soldadura', man_hours: '40.000' },
      { process_id: 3, code: 'arm', name: 'Armado', man_hours: '6.500' },
    ],
    man_hours_by_order: [
      { ot_id: 42, ot: 'OT-2402', client: null, man_hours: '38.000' },
      { ot_id: 41, ot: 'OT-2401', client: 'Minera Sur', man_hours: '88.500' },
    ],
  },
  orders: [
    {
      ot_id: 41,
      ot: 'OT-2401',
      client: 'Minera Sur',
      description: 'Estructura nave principal',
      status: 'En fabricación',
      fabrication_start: '2026-08-25',
      production_end: '2026-09-05',
      calendar_days: 12,
      effective_days: 9,
      worker_days: 15,
      man_hours: '88.500',
      participating_workers: 5,
      physical_progress: 42.5,
      related_kg: 1234.5,
      delayed: true,
    },
    {
      ot_id: 42,
      ot: 'OT-2402',
      client: null,
      description: null,
      status: 'Programada',
      fabrication_start: null,
      production_end: null,
      calendar_days: null,
      effective_days: 0,
      worker_days: 0,
      man_hours: '0.000',
      participating_workers: 0,
      physical_progress: null,
      related_kg: null,
      delayed: false,
    },
  ],
  alerts: [{ code: 'DELAYED_ORDER', severity: 'alta', ot_id: 41, ot: 'OT-2401', message: 'Superó el término programado.' }],
  data_quality: {
    tareo_available: true,
    production_metadata_available: true,
    required_revision: null,
    orders_without_fabrication_dates: 1,
    orders_without_production_end: 1,
    notes: [],
  },
}

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function CurrentQuery() {
  return <output aria-label="URL query">{useLocation().search}</output>
}

function renderDashboard({
  entry = '/dashboard',
  user = dashboardUser,
}: { entry?: string; user?: CurrentUser } = {}) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <SessionProvider user={user}>
        <DashboardPage />
        <CurrentQuery />
      </SessionProvider>
    </MemoryRouter>,
  )
}

function successfulFetch(data = dashboardData) {
  const fetchMock = vi.fn().mockResolvedValue(json({ data }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function requestUrls(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.map(([input]) => String(input))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 6, 12, 0, 0))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('DashboardPage period filter', () => {
  it('defaults to the last 14 inclusive days and reflects the selection in the URL', async () => {
    const fetchMock = successfulFetch()
    renderDashboard()

    await screen.findByRole('heading', { name: 'Dashboard' })
    expect(requestUrls(fetchMock)).toContain('/api/v1/dashboard?from=2026-08-24&to=2026-09-06')
    await waitFor(() => expect(screen.getByLabelText('URL query').textContent).toBe('?period=14d&from=2026-08-24&to=2026-09-06'))
    expect((screen.getByRole('combobox', { name: 'Período global' }) as HTMLSelectElement).value).toBe('14d')
  })

  it.each([
    ['7d', '2026-08-31', '2026-09-06'],
    ['30d', '2026-08-08', '2026-09-06'],
    ['current-month', '2026-09-01', '2026-09-06'],
    ['previous-month', '2026-08-01', '2026-08-31'],
  ] as const)('loads preset %s through the single global range', async (preset, from, to) => {
    const fetchMock = successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()

    await screen.findByRole('heading', { name: 'Dashboard' })
    await actor.selectOptions(screen.getByRole('combobox', { name: 'Período global' }), preset)

    await waitFor(() => expect(requestUrls(fetchMock)).toContain(`/api/v1/dashboard?from=${from}&to=${to}`))
    expect(screen.getByLabelText('URL query').textContent).toContain(`period=${preset}&from=${from}&to=${to}`)
  })

  it('applies a valid custom range and prevents an inverted range', async () => {
    const fetchMock = successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()

    await screen.findByRole('heading', { name: 'Dashboard' })
    await actor.selectOptions(screen.getByRole('combobox', { name: 'Período global' }), 'custom')
    const callsBeforeInvalidApply = fetchMock.mock.calls.length
    await actor.clear(screen.getByLabelText('Desde'))
    await actor.type(screen.getByLabelText('Desde'), '2026-09-05')
    await actor.clear(screen.getByLabelText('Hasta'))
    await actor.type(screen.getByLabelText('Hasta'), '2026-09-01')
    await actor.click(screen.getByRole('button', { name: 'Aplicar' }))

    expect(screen.getByRole('alert').textContent).toContain('Desde no puede ser posterior a Hasta.')
    expect(fetchMock).toHaveBeenCalledTimes(callsBeforeInvalidApply)

    await actor.clear(screen.getByLabelText('Desde'))
    await actor.type(screen.getByLabelText('Desde'), '2026-08-10')
    await actor.click(screen.getByRole('button', { name: 'Aplicar' }))

    await waitFor(() => expect(requestUrls(fetchMock)).toContain('/api/v1/dashboard?from=2026-08-10&to=2026-09-01'))
    expect(screen.getByLabelText('URL query').textContent).toContain('period=custom&from=2026-08-10&to=2026-09-01')
  })

  it('does not poll date-range analytics in the background', async () => {
    const fetchMock = successfulFetch()
    renderDashboard()

    await screen.findByRole('heading', { name: 'Dashboard' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('DashboardPage production analytics', () => {
  it('renders exactly the four real KPI concepts from the DTO', async () => {
    successfulFetch()
    const { container } = renderDashboard()

    await screen.findByRole('heading', { name: 'Dashboard' })
    const kpis = Array.from(container.querySelectorAll('.dashboard-kpi'))
    expect(kpis).toHaveLength(4)
    expect(within(kpis[0] as HTMLElement).getByText('3')).toBeTruthy()
    expect(kpis[1]?.textContent).toMatch(/126[.,]5/)
    expect(within(kpis[2] as HTMLElement).getByText('7')).toBeTruthy()
    expect(within(kpis[3] as HTMLElement).getByText('1')).toBeTruthy()
    expect(container.textContent).not.toMatch(/Pendiente galvanizado|Peso despachado/)
  })

  it('derives donut percentages from real process hours and sorts real OT bars descending', async () => {
    successfulFetch()
    renderDashboard()

    expect(await screen.findByRole('img', { name: /Habilitado: 80[.,]0 horas-hombre, 63[.,]2 por ciento/ })).toBeTruthy()
    expect(screen.getByRole('img', { name: /Soldadura: 40[.,]0 horas-hombre, 31[.,]6 por ciento/ })).toBeTruthy()
    const bars = screen.getByRole('list', { name: 'Horas-hombre por OT' })
    expect(Array.from(bars.querySelectorAll('.dashboard-bars__label strong')).map((node) => node.textContent)).toEqual(['OT-2401', 'OT-2402'])
    expect(within(bars).getByRole('meter', { name: /OT-2401: 88[.,]5 horas-hombre/ })).toBeTruthy()
  })

  it('shows the real empty state instead of fake chart marks', async () => {
    successfulFetch({
      ...dashboardData,
      kpis: { ...dashboardData.kpis, man_hours: '0.000', participating_workers: 0 },
      charts: { man_hours_by_process: [], man_hours_by_order: [] },
    })
    renderDashboard()

    expect((await screen.findAllByRole('heading', { name: 'Sin tareo registrado para este período' }))).toHaveLength(2)
    expect(screen.queryByRole('meter')).toBeNull()
    expect(document.querySelector('.dashboard-donut__segment')).toBeNull()
  })

  it('renders OT facts, keeps unknown distinct from zero, links to React workspaces, and uses backend alerts only', async () => {
    successfulFetch()
    const { container } = renderDashboard()

    const orderLink = await screen.findByRole('link', { name: 'OT-2401' })
    expect(orderLink.getAttribute('href')).toBe('/orders/41')
    const firstRow = orderLink.closest('tr') as HTMLTableRowElement
    expect(firstRow.textContent).toContain('Minera Sur')
    expect(firstRow.textContent).toContain('Estructura nave principal')
    expect(firstRow.textContent).toContain('12')
    expect(firstRow.textContent).toMatch(/88[.,]5/)
    expect(firstRow.textContent).toMatch(/1[.,]234[.,]5/)
    expect(firstRow.textContent).toContain('Con atraso')

    const secondRow = (await screen.findByRole('link', { name: 'OT-2402' })).closest('tr') as HTMLTableRowElement
    expect(secondRow.textContent).toContain('Sin datos')
    expect(secondRow.textContent).toContain('En curso')
    expect(secondRow.textContent).toMatch(/0[.,]0 HH/)
    expect(screen.getByText('Superó el término programado.')).toBeTruthy()
    expect(container.textContent).not.toContain('Abastecimiento')
    expect(container.textContent).not.toMatch(/OEE|Eficiencia|Productividad/)
  })
})

describe('DashboardPage confidential and unavailable data', () => {
  const confidentialData: DashboardData = {
    ...dashboardData,
    confidential: {
      labor_cost_total: '7350.50',
      labor_cost_by_order: [{ ot_id: 41, ot: 'OT-2401', labor_cost: '5200.25' }],
    },
  }

  it('renders confidential labor cost only when the exact capability and field are both present', async () => {
    successfulFetch(confidentialData)
    renderDashboard({ user: { ...dashboardUser, roles: ['gerencia'], permissions: ['ot.view', 'production.labor_cost.view'] } })

    expect(await screen.findByRole('heading', { name: /Costo de mano de obra/ })).toBeTruthy()
    expect(screen.getByText(/7[.,]350[.,]50/)).toBeTruthy()
    expect(screen.getByText(/5[.,]200[.,]25/)).toBeTruthy()
  })

  it('does not infer confidential access from the administrator role', async () => {
    successfulFetch(confidentialData)
    renderDashboard()

    await screen.findByRole('heading', { name: 'Dashboard' })
    expect(screen.queryByRole('heading', { name: /Costo de mano de obra/ })).toBeNull()
    expect(screen.queryByText(/7[.,]350[.,]50/)).toBeNull()
  })

  it('keeps available sections working and never presents unavailable schema data as zero', async () => {
    successfulFetch({
      ...dashboardData,
      kpis: { orders_in_fabrication: 0, man_hours: '0.000', participating_workers: 0, delayed_orders: 0 },
      charts: { man_hours_by_process: [], man_hours_by_order: [] },
      orders: [],
      data_quality: {
        tareo_available: false,
        production_metadata_available: false,
        required_revision: '20260905_0027',
        orders_without_fabrication_dates: 0,
        orders_without_production_end: 0,
        notes: ['Datos de tareo no disponibles en esta base. Se requiere la revisión 20260905_0027.'],
      },
    })
    const { container } = renderDashboard()

    expect(await screen.findByText('Actualización de base de datos requerida')).toBeTruthy()
    expect(screen.getAllByRole('heading', { name: 'Datos de tareo no disponibles' })).toHaveLength(2)
    expect(screen.getByRole('heading', { name: 'Datos de fabricación no disponibles' })).toBeTruthy()
    for (const card of Array.from(container.querySelectorAll('.dashboard-kpi'))) {
      expect(within(card as HTMLElement).getByText('—')).toBeTruthy()
    }
    expect(screen.getByText('Superó el término programado.')).toBeTruthy()
  })

  it.each([
    [403, 'FORBIDDEN', 'No tiene acceso al dashboard.', 'Acceso denegado'],
    [500, 'INTERNAL_ERROR', 'Fallo temporal del dashboard.', 'Servicio temporalmente no disponible'],
  ])('presents an API %i as a failure, never as zero analytics', async (status, code, message, title) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ error: { code, message } }, status)))
    const { container } = renderDashboard()

    expect(await screen.findByRole('heading', { name: title })).toBeTruthy()
    expect(screen.getByText(message)).toBeTruthy()
    expect(container.querySelector('.dashboard-kpi')).toBeNull()
  })
})
