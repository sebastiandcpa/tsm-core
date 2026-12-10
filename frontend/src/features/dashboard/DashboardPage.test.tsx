// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import type { DashboardCurrentOrder, DashboardData } from './api'
import { DashboardPage } from './DashboardPage'

const dashboardUser: CurrentUser = {
  id: 1,
  display_name: 'Supervisión de prueba',
  roles: ['administrador_sistema'],
  permissions: ['ot.view', 'dashboard.labor.view'],
}

function currentOrder(overrides: Partial<DashboardCurrentOrder>): DashboardCurrentOrder {
  return {
    ot_id: 41,
    ot: 'OT-2401',
    client: 'Minera Sur',
    description: 'Estructura nave principal',
    status: 'En Proceso',
    lifecycle_state: 'EN_EJECUCION',
    active: true,
    production_started: true,
    production_completed: false,
    closed: false,
    fabrication_start: '2026-08-25',
    production_end: null,
    production_completed_at: null,
    production_completion_source: null,
    progress: 42.5,
    current_stage: 'Armado',
    sites: ['Planta Lima'],
    photo_count: 4,
    document_count: 2,
    tracking_count: 6,
    man_hours_period: '88.500',
    processes: [
      { process_id: 1, code: 'hab', name: 'Habilitado', order: 0, status: 'completed', progress: 100 },
      { process_id: 2, code: 'arm', name: 'Armado', order: 1, status: 'in_progress', progress: 50 },
    ],
    ...overrides,
  }
}

const orders = [
  currentOrder({}),
  currentOrder({
    ot_id: 42,
    ot: 'OT-2402',
    client: 'Andes Steel',
    description: 'Plataforma',
    lifecycle_state: null,
    fabrication_start: null,
    progress: 0,
    production_started: false,
    current_stage: 'Habilitado',
    sites: ['Site Sur'],
    photo_count: 0,
    document_count: 0,
    tracking_count: 0,
    man_hours_period: '0.000',
    processes: [{ process_id: 1, code: 'hab', name: 'Habilitado', order: 0, status: 'not_started', progress: 0 }],
  }),
  currentOrder({
    ot_id: 43,
    ot: 'OT-2399',
    client: 'Minera Sur',
    lifecycle_state: 'CERRADA',
    active: false,
    production_started: true,
    production_completed: true,
    closed: true,
    production_end: '2026-09-02',
    production_completed_at: '2026-09-02T14:20:00Z',
    production_completion_source: 'lifecycle_event',
    progress: 100,
    current_stage: 'Producción completa',
    photo_count: 2,
    document_count: 0,
    tracking_count: 2,
    processes: [{ process_id: 1, code: 'hab', name: 'Habilitado', order: 0, status: 'completed', progress: 100 }],
  }),
]

const dashboardData: DashboardData = {
  period: { from: '2026-08-24', to: '2026-09-06' },
  kpis: { orders_in_fabrication: 3, man_hours: '126.500', participating_workers: 7, delayed_orders: 1 },
  labor_quality: {
    overtime_hours: '18.000',
    unpriced_hours: '6.000',
    unpriced_records: 2,
    cost_center_hours: [
      { code: 'CCO-002', name: 'Actividades generales de planta', man_hours: '9.000' },
    ],
  },
  charts: {
    man_hours_by_process: [],
    man_hours_by_order: [],
    man_hours_by_order_process: [{
      ot_id: 41,
      ot: 'OT-2401',
      processes: [
        { code: 'hab', name: 'Habilitado', man_hours: '50.000' },
        { code: 'arm', name: 'Armado', man_hours: '38.500' },
      ],
    }],
  },
  current: {
    kpis: { active_orders: 2, average_progress: 21.3, in_production: 1, production_completed: 0, pending_close: 0, with_tracking: 1, without_fabrication_start: 1 },
    process_status: [],
    progress_distribution: { not_started: 1, between_1_49: 1, between_50_99: 0, completed: 0, total: 2 },
    lowest_progress: [],
    clients: [],
    tracking: { photos_total: 4, documents_total: 2, orders_with_tracking: 1, by_process: [], process_breakdown_available: false, process_breakdown_note: 'Las fotos y documentos se registran por OT, sin detalle por proceso.' },
    orders,
    filters: { clients: ['Andes Steel', 'Minera Sur'], sites: ['Planta Lima', 'Site Sur'] },
    truncated: false,
  },
  temporal: {
    recent_activity: {
      available: true,
      events: [{ id: 501, ot_id: 41, ot: 'OT-2401', client: 'Minera Sur', event_type: 'PROCESS_STARTED', occurred_at: '2026-09-06T14:42:00Z', process_code: 'arm', process_name: 'Armado', message: 'Inició Armado' }],
      truncated: false,
      note: null,
    },
  },
  orders: [],
  alerts: [],
  data_quality: { tareo_available: true, production_metadata_available: true, required_revision: null, orders_without_fabrication_dates: 1, orders_without_production_end: 2, notes: [] },
}

function json(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body } as Response
}

function CurrentQuery() {
  return <output aria-label="URL query">{useLocation().search}</output>
}

function renderDashboard({ entry = '/dashboard', user = dashboardUser }: { entry?: string; user?: CurrentUser } = {}) {
  return render(<MemoryRouter initialEntries={[entry]}><SessionProvider user={user}><DashboardPage /><CurrentQuery /></SessionProvider></MemoryRouter>)
}

type Actor = ReturnType<typeof userEvent.setup>

async function openView(actor: Actor, name: 'Ahora' | 'Avance' | 'Período' | 'OTs') {
  await actor.click(await screen.findByRole('tab', { name: new RegExp(`^${name}`) }))
}

function successfulFetch(data = dashboardData) {
  const fetchMock = vi.fn().mockResolvedValue(json({ data }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function withOrders(nextOrders: DashboardCurrentOrder[]): DashboardData {
  return {
    ...dashboardData,
    current: {
      ...dashboardData.current,
      orders: nextOrders,
      filters: {
        clients: Array.from(new Set(nextOrders.map((order) => order.client).filter(Boolean) as string[])).sort(),
        sites: Array.from(new Set(nextOrders.flatMap((order) => order.sites))).sort(),
      },
    },
  }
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

describe('DashboardPage current-state analytics', () => {
  it('defaults to Estado actual while keeping a bounded range only for temporal activity', async () => {
    const fetchMock = successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()
    await screen.findByRole('heading', { name: 'Resumen de planta' })
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/dashboard?from=2026-08-24&to=2026-09-06', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    await waitFor(() => expect(screen.getByLabelText('URL query').textContent).toContain('period=current'))
    await openView(actor, 'Período')
    expect((screen.getByRole('combobox', { name: 'Período de actividad' }) as HTMLSelectElement).value).toBe('current')
  })

  it('renders six requested current KPIs and omits the old headline metrics', async () => {
    successfulFetch()
    const { container } = renderDashboard()
    await screen.findByRole('heading', { name: 'Resumen de planta' })
    const kpis = Array.from(container.querySelectorAll('.dashboard-kpi'))
    expect(kpis).toHaveLength(6)
    expect(kpis.map((card) => card.querySelector('span')?.textContent)).toEqual([
      'OTs activas', 'En producción', 'Avance promedio', 'Producción completa', 'Con seguimiento', 'Sin fecha de inicio',
    ])
    expect(container.textContent).not.toContain('Personal participante')
    expect(container.textContent).not.toContain('OTs con atraso')
  })

  it('keeps current totals when the temporal period changes', async () => {
    const fetchMock = successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()
    await screen.findByRole('heading', { name: 'Resumen de planta' })
    await openView(actor, 'Período')
    await actor.selectOptions(screen.getByRole('combobox', { name: 'Período de actividad' }), '7d')
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/v1/dashboard?from=2026-08-31&to=2026-09-06', expect.objectContaining({ signal: expect.any(AbortSignal) })))
    expect(screen.getByText('OTs activas').closest('.dashboard-kpi')?.textContent).toContain('2')
  })

  it('filters the complete surface by scope, client and site', async () => {
    successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()
    await screen.findByRole('heading', { name: 'Resumen de planta' })
    expect(screen.getByText('OTs en vista').parentElement?.textContent).toContain('2')
    await actor.click(screen.getByRole('combobox', { name: 'Estado de OT' }))
    await actor.click(within(screen.getByRole('listbox', { name: 'Opciones de Estado de OT' })).getByRole('option', { name: 'Producción completada' }))
    expect(screen.getByText('OTs en vista').parentElement?.textContent).toContain('1')
    await openView(actor, 'OTs')
    expect(screen.getByRole('link', { name: 'OT-2399' })).toBeTruthy()
    await actor.click(screen.getByRole('combobox', { name: 'Estado de OT' }))
    await actor.click(within(screen.getByRole('listbox', { name: 'Opciones de Estado de OT' })).getByRole('option', { name: 'Todas' }))
    await actor.click(screen.getByRole('combobox', { name: 'Cliente' }))
    await actor.click(within(screen.getByRole('listbox', { name: 'Opciones de Cliente' })).getByRole('option', { name: 'Andes Steel' }))
    await actor.click(screen.getByRole('combobox', { name: 'Site' }))
    await actor.click(within(screen.getByRole('listbox', { name: 'Opciones de Site' })).getByRole('option', { name: 'Site Sur' }))
    const summary = screen.getByRole('heading', { name: 'Resumen de OTs' }).closest('section') as HTMLElement
    expect(within(summary).getByRole('link', { name: 'OT-2402' })).toBeTruthy()
    expect(within(summary).queryByRole('link', { name: 'OT-2401' })).toBeNull()
  })

  it('keeps KPIs first in focus order and follows with direct production workspace access', async () => {
    successfulFetch()
    const { container } = renderDashboard()
    const heading = await screen.findByRole('heading', { name: 'OTs en producción ahora' })
    const section = heading.closest('section') as HTMLElement
    expect(within(section).getByRole('link', { name: /Abrir OT-2401, 42[.,]5 por ciento/ }).getAttribute('href')).toBe('/orders/OT-2401')
    expect(within(section).getByText('Armado')).toBeTruthy()
    expect(within(section).getByText('4 fotos · 2 documentos')).toBeTruthy()
    const kpis = container.querySelector('.dashboard-kpi-grid') as HTMLElement
    expect(kpis.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('renders real process states and links attention bars to the OT workspace', async () => {
    successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()
    await openView(actor, 'Avance')
    expect(await screen.findByRole('button', { name: /Habilitado · No iniciado: 1 OTs/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Habilitado · Completado: 1 OTs/ })).toBeTruthy()
    const attention = screen.getByRole('list', { name: 'OTs con menor avance' })
    expect(within(attention).getByRole('link', { name: /Abrir OT-2402/ }).getAttribute('href')).toBe('/orders/OT-2402')
  })

  it('uses chart segments as accessible local filters for the operational summary', async () => {
    successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()
    await openView(actor, 'Avance')
    await actor.click(await screen.findByRole('button', { name: /Habilitado · No iniciado: 1 OTs/ }))
    expect(screen.getByText('Exploración')).toBeTruthy()
    expect(screen.getByText('1 de 2 OTs')).toBeTruthy()
    await openView(actor, 'OTs')
    const summary = screen.getByRole('heading', { name: 'Resumen de OTs' }).closest('section') as HTMLElement
    expect(within(summary).getByRole('link', { name: 'OT-2402' })).toBeTruthy()
    expect(within(summary).queryByRole('link', { name: 'OT-2401' })).toBeNull()
    await actor.click(screen.getByRole('button', { name: 'Limpiar selección' }))
    expect(within(summary).getByRole('link', { name: 'OT-2401' })).toBeTruthy()
  })

  it('distinguishes production complete from OT closed and exposes pending close as an exploration axis', async () => {
    const pending = currentOrder({
      ot_id: 44,
      ot: 'OT-2404',
      production_completed: true,
      closed: false,
      progress: 100,
      production_end: '2026-09-05',
      production_completed_at: '2026-09-05T17:30:00Z',
      production_completion_source: 'lifecycle_event',
      current_stage: 'Producción completa',
    })
    successfulFetch(withOrders([...orders, pending]))
    const actor = userEvent.setup()
    renderDashboard()
    await screen.findByRole('heading', { name: 'Resumen de planta' })
    await actor.click(screen.getByRole('combobox', { name: 'Estado de OT' }))
    await actor.click(within(screen.getByRole('listbox', { name: 'Opciones de Estado de OT' })).getByRole('option', { name: 'Todas' }))
    const kpi = screen.getAllByText('Producción completa')[0].closest('.dashboard-kpi') as HTMLElement
    expect(kpi.textContent).toContain('2')
    expect(kpi.textContent).toContain('1 pendientes de cierre')
    await actor.click(kpi)
    expect(screen.getByRole('button', { name: 'Quitar filtro pendiente de cierre' })).toBeTruthy()
    const summary = screen.getByRole('heading', { name: 'Resumen de OTs' }).closest('section') as HTMLElement
    expect(within(summary).getByRole('link', { name: 'OT-2404' })).toBeTruthy()
    expect(within(summary).queryByRole('link', { name: 'OT-2399' })).toBeNull()
  })

  it('combines process and progress exploration filters without mutating headline KPIs', async () => {
    successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()
    const activeKpi = (await screen.findByText('OTs activas')).closest('.dashboard-kpi') as HTMLElement
    expect(activeKpi.textContent).toContain('2')
    await openView(actor, 'Avance')
    await actor.click(screen.getByRole('button', { name: /Habilitado · No iniciado: 1 OTs/ }))
    await actor.click(screen.getByRole('button', { name: /^Sin iniciar1$/ }))
    expect(screen.getAllByRole('button', { name: /^Quitar filtro/ })).toHaveLength(2)
    expect(screen.getByText('1 de 2 OTs')).toBeTruthy()
    expect(activeKpi.textContent).toContain('2')
  })

  it('synchronizes a client chart selection with the visible global client filter', async () => {
    successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()
    await openView(actor, 'Avance')
    await actor.click(await screen.findByRole('button', { name: /Minera Sur · 1 OTs .*Aplicar filtro global de cliente/ }))
    expect(screen.getByRole('combobox', { name: 'Cliente' }).textContent).toContain('Minera Sur')
    expect(screen.getByText('OTs en vista').parentElement?.textContent).toContain('1')
  })

  it('synchronizes the no-client chart row with a valid visible global option', async () => {
    const noClient = currentOrder({ ot_id: 46, ot: 'OT-2406', client: null })
    successfulFetch(withOrders([...orders, noClient]))
    const actor = userEvent.setup()
    renderDashboard()
    await openView(actor, 'Avance')
    await actor.click(await screen.findByRole('button', { name: /Sin cliente · 1 OTs .*Aplicar filtro global de cliente/ }))
    expect(screen.getByRole('combobox', { name: 'Cliente' }).textContent).toContain('Sin cliente')
    await openView(actor, 'OTs')
    const summary = screen.getByRole('heading', { name: 'Resumen de OTs' }).closest('section') as HTMLElement
    expect(within(summary).getByRole('link', { name: 'OT-2406' })).toBeTruthy()
    expect(within(summary).queryByRole('link', { name: 'OT-2401' })).toBeNull()
  })

  it('clears exploration filters when a global filter changes', async () => {
    successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()
    await openView(actor, 'Avance')
    await actor.click(await screen.findByRole('button', { name: /Habilitado · No iniciado: 1 OTs/ }))
    expect(screen.getByRole('button', { name: /^Quitar filtro/ })).toBeTruthy()
    await actor.click(screen.getByRole('combobox', { name: 'Cliente' }))
    await actor.click(within(screen.getByRole('listbox', { name: 'Opciones de Cliente' })).getByRole('option', { name: 'Andes Steel' }))
    expect(screen.queryByText('Exploración')).toBeNull()
  })

  it('shows recent completions only from a real completion timestamp inside the selected period', async () => {
    const pending = currentOrder({
      ot_id: 44,
      ot: 'OT-2404',
      production_completed: true,
      closed: false,
      progress: 100,
      production_end: '2026-09-05',
      production_completed_at: '2026-09-05T17:30:00Z',
      production_completion_source: 'lifecycle_event',
    })
    const noTimestamp = currentOrder({ ot_id: 45, ot: 'OT-2405', production_completed: true, progress: 100 })
    successfulFetch(withOrders([...orders, pending, noTimestamp]))
    const actor = userEvent.setup()
    renderDashboard()
    await openView(actor, 'Período')
    const recent = (await screen.findByRole('heading', { name: 'Completadas recientemente' })).closest('section') as HTMLElement
    expect(within(recent).getByRole('link', { name: /Abrir OT-2404, producción completada/ })).toBeTruthy()
    expect(within(recent).queryByText('OT-2405')).toBeNull()
    expect(within(recent).getByText('Pendiente de cierre')).toBeTruthy()
  })

  it('uses an honest empty state when combined exploration yields no OTs', async () => {
    const pending = currentOrder({
      ot_id: 44,
      ot: 'OT-2404',
      production_completed: true,
      closed: false,
      progress: 100,
      production_end: '2026-09-05',
      production_completed_at: '2026-09-05T17:30:00Z',
      production_completion_source: 'lifecycle_event',
    })
    successfulFetch(withOrders([...orders, pending]))
    const actor = userEvent.setup()
    renderDashboard()
    await openView(actor, 'Avance')
    await actor.click(await screen.findByRole('button', { name: /^Avance 1–49%1$/ }))
    await actor.click(screen.getAllByText('Producción completa')[0].closest('.dashboard-kpi') as HTMLElement)
    expect(screen.getByText('0 de 3 OTs')).toBeTruthy()
    await openView(actor, 'Avance')
    const processPanel = screen.getByRole('heading', { name: 'Estado por proceso' }).closest('section') as HTMLElement
    expect(within(processPanel).getByText('Sin OTs en esta vista')).toBeTruthy()
    expect(within(processPanel).queryByText('Sin ruta de fabricación')).toBeNull()
  })

  it('keeps both process charts quiet when the selection has no manufacturing route', async () => {
    successfulFetch(withOrders([currentOrder({ processes: [] })]))
    const actor = userEvent.setup()
    renderDashboard()
    await openView(actor, 'Avance')

    const statusPanel = (await screen.findByRole('heading', { name: 'Estado por proceso' })).closest('section') as HTMLElement
    const averagePanel = screen.getByRole('heading', { name: 'Avance promedio por proceso' }).closest('section') as HTMLElement

    expect(within(statusPanel).getByText('Sin ruta de fabricación')).toBeTruthy()
    expect(within(averagePanel).getByText('Sin avance por proceso')).toBeTruthy()
    expect(statusPanel.querySelector('.page-state__icon')).toBeNull()
    expect(averagePanel.querySelector('.page-state__icon')).toBeNull()
  })

  it('renders only persisted production activity from the API feed', async () => {
    successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()
    await openView(actor, 'Período')
    const activity = (await screen.findByRole('heading', { name: 'Actividad reciente' })).closest('section') as HTMLElement
    expect(within(activity).getByRole('link', { name: 'OT-2401' })).toBeTruthy()
    expect(within(activity).getByText('Inició Armado')).toBeTruthy()
  })

  it('supports keyboard activation and leaves zero-value donut ranges non-actionable', async () => {
    successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()
    await openView(actor, 'Avance')
    const segment = await screen.findByRole('button', { name: /Habilitado · No iniciado: 1 OTs/ })
    segment.focus()
    await actor.keyboard('{Enter}')
    expect(segment.getAttribute('aria-pressed')).toBe('true')
    expect((screen.getByRole('button', { name: /^Avance 50–99%0$/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: /Avance 50–99% · 0 OTs/ })).toBeNull()
  })

  it('explains the honest tracking limitation instead of inventing photos by process', async () => {
    successfulFetch()
    renderDashboard()
    expect(await screen.findByText(/sin detalle por proceso/)).toBeTruthy()
    const tracking = screen.getByRole('heading', { name: 'Seguimiento' }).closest('section') as HTMLElement
    expect(within(tracking).getByText('4')).toBeTruthy()
    expect(within(tracking).getByText('2')).toBeTruthy()
  })

  it('keeps labor compact when Tareo is unavailable', async () => {
    successfulFetch({ ...dashboardData, charts: { ...dashboardData.charts, man_hours_by_order_process: [] }, data_quality: { ...dashboardData.data_quality, tareo_available: false, notes: ['Tareo requiere una actualización de base.'] } })
    const actor = userEvent.setup()
    renderDashboard()
    await openView(actor, 'Período')
    expect(await screen.findByText('Sin HH validadas para el período.')).toBeTruthy()
    await openView(actor, 'Avance')
    expect(screen.getByRole('heading', { name: 'Estado por proceso' })).toBeTruthy()
  })

  it('opens on Ahora, keeps the chosen view in the URL and restores it from a link', async () => {
    successfulFetch()
    const actor = userEvent.setup()
    renderDashboard()
    expect((await screen.findByRole('tab', { name: /^Ahora/ })).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByRole('heading', { name: 'Resumen de OTs' })).toBeNull()
    await openView(actor, 'OTs')
    expect(screen.getByRole('heading', { name: 'Resumen de OTs' })).toBeTruthy()
    await waitFor(() => expect(screen.getByLabelText('URL query').textContent).toContain('view=orders'))
    cleanup()
    successfulFetch()
    renderDashboard({ entry: '/dashboard?period=current&from=2026-08-24&to=2026-09-06&view=period' })
    expect((await screen.findByRole('tab', { name: /^Período/ })).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('heading', { name: 'Actividad reciente' })).toBeTruthy()
  })

  it('lists real API alerts and pending work under Requiere atención', async () => {
    successfulFetch({
      ...dashboardData,
      alerts: [
        { code: 'ORDER_DELAYED', severity: 'alta', ot_id: 41, ot: 'OT-2401', message: 'La OT OT-2401 sigue en proceso después de su fecha de término programada (2026-09-01).' },
        { code: 'ORDER_DELAYED', severity: 'alta', ot_id: 999, ot: 'OT-9999', message: 'La OT OT-9999 no pertenece a la vista.' },
        { code: 'MISSING_FABRICATION_DATES', severity: 'media', ot_id: null, ot: null, message: '1 OT sin fecha de inicio de fabricación.' },
      ],
    })
    renderDashboard()
    const panel = (await screen.findByRole('heading', { name: 'Requiere atención' })).closest('section') as HTMLElement
    expect(within(panel).getByText(/OT-2401 sigue en proceso/)).toBeTruthy()
    expect(within(panel).getByRole('link', { name: 'Abrir OT-2401' }).getAttribute('href')).toBe('/orders/OT-2401')
    expect(within(panel).queryByText(/OT-9999/)).toBeNull()
    expect(within(panel).getByText('1 OT activa sin fecha de inicio de fabricación')).toBeTruthy()
    expect(within(panel).getByText('Falta el jornal en 2 registros de tareo')).toBeTruthy()
    expect(screen.getByRole('tab', { name: /^Ahora/ }).textContent).toContain('3')
  })

  it('says plainly when nothing needs attention', async () => {
    const quiet = withOrders([currentOrder({ fabrication_start: '2026-08-25' })])
    successfulFetch({ ...quiet, labor_quality: { ...quiet.labor_quality, unpriced_records: 0 } })
    renderDashboard()
    const panel = (await screen.findByRole('heading', { name: 'Requiere atención' })).closest('section') as HTMLElement
    expect(within(panel).getByText('Nada requiere atención')).toBeTruthy()
  })

  it('presents API failures as failures, never zero analytics', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ error: { code: 'INTERNAL_ERROR', message: 'Fallo temporal del dashboard.' } }, 500)))
    const { container } = renderDashboard()
    expect(await screen.findByRole('heading', { name: 'Servicio temporalmente no disponible' })).toBeTruthy()
    expect(container.querySelector('.dashboard-kpi')).toBeNull()
  })
})


it('Comercial consulta el dashboard sin HH ni costos y Costos sí los ve', async () => {
  successfulFetch(dashboardData)
  const actor = userEvent.setup()
  renderDashboard({ user: { id: 2, display_name: 'Comercial', roles: ['comercial'], permissions: ['ot.view', 'dashboard.view'] } })
  await openView(actor, 'Período')
  expect(screen.queryByRole('heading', { name: 'Mano de obra' })).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Costo de mano de obra' })).toBeNull()
  await openView(actor, 'OTs')
  expect(screen.queryByRole('columnheader', { name: 'HH período' })).toBeNull()
  cleanup()
  renderDashboard({ user: { id: 3, display_name: 'Costos', roles: ['costos_presupuestos'], permissions: ['ot.view', 'dashboard.view', 'production.labor_cost.view'] } })
  await openView(actor, 'Período')
  expect(screen.getByRole('heading', { name: 'Mano de obra' })).toBeTruthy()
  await openView(actor, 'OTs')
  expect(screen.getByRole('columnheader', { name: 'HH período' })).toBeTruthy()
})
