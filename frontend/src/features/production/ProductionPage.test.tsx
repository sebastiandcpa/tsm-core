// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { ProductionPage } from './ProductionPage'
import { SessionProvider } from '../../shared/session'
import type { ProductionTrackingData } from './types'

const data: ProductionTrackingData = {
  summary: { active_orders: 1, physical_progress: 30, delayed_orders: 0, prepared_orders: 1, total_weight_kg: 100, advanced_weight_kg: 30 },
  orders: [{ id: 1, number: '2026-0010', client: 'Cliente', description: 'Estructura', status: 'En Proceso',
    dates: { start: null, end: null }, preparation: { packing_lists: 1, fabrication_items: 1, supply_items: 0, sites: [] },
    route: { names: [], processes: [], completed_processes: 0, total_processes: 0 },
    progress: { physical: 30, total_weight_kg: 100, advanced_weight_kg: 30 }, attention_codes: [], legacy_routes: { workspace: '' } }],
  processes: [{ code: 'arm', name: 'Armado', progress: 30, total_weight_kg: 100, advanced_weight_kg: 30 }],
  alerts: [], meta: { total_active: 1, filtered: 1, attention: 'all' },
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const failed = () => json({ error: { code: 'UNAVAILABLE', message: 'Servicio no disponible' } }, 503)
function setup() { render(<MemoryRouter><ProductionPage /></MemoryRouter>); return userEvent.setup({ delay: null }) }
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('no presenta ceros ni estados saludables durante la carga inicial o un fallo', async () => {
  let finish!: (response: Response) => void
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { finish = resolve })))
  setup()
  expect(screen.getByRole('status', { name: 'Cargando resumen de producción' })).toBeTruthy()
  expect(screen.queryByText('Al día')).toBeNull()
  await act(async () => finish(failed()))
  expect(await screen.findByText('Servicio no disponible')).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Resumen de producción' })).toBeNull()
  expect(screen.queryByText('Al día')).toBeNull()
  expect(screen.queryByText('Sin alertas activas')).toBeNull()
})

it('retira los indicadores anteriores si una nueva consulta falla', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(json({ data })).mockResolvedValueOnce(failed())
  vi.stubGlobal('fetch', fetchMock)
  const actor = setup()
  await screen.findByRole('link', { name: '2026-0010' })
  expect(screen.getByRole('region', { name: 'Resumen de producción' })).toBeTruthy()
  await actor.type(screen.getByRole('textbox', { name: 'Buscar en Seguimiento' }), 'Otro cliente')
  await actor.click(screen.getByRole('button', { name: 'Aplicar' }))
  expect(await screen.findByText('Servicio no disponible')).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Resumen de producción' })).toBeNull()
  expect(screen.queryByRole('complementary', { name: 'Indicadores complementarios' })).toBeNull()
})

it('permite restablecer una búsqueda sin resultados y recuperar las OT', async () => {
  const fetchMock = vi.fn(async (url: string) => json({ data: url.includes('search=') ? { ...data, orders: [], meta: { ...data.meta, filtered: 0 } } : data }))
  vi.stubGlobal('fetch', fetchMock)
  const actor = setup()
  await screen.findByRole('link', { name: '2026-0010' })
  await actor.type(screen.getByRole('textbox', { name: 'Buscar en Seguimiento' }), 'Inexistente')
  await actor.click(screen.getByRole('button', { name: 'Aplicar' }))
  await screen.findByRole('heading', { name: 'Sin resultados' })
  await actor.click(screen.getByRole('button', { name: 'Restablecer filtros' }))
  expect(await screen.findByRole('link', { name: '2026-0010' })).toBeTruthy()
  await waitFor(() => expect((screen.getByRole('textbox', { name: 'Buscar en Seguimiento' }) as HTMLInputElement).value).toBe(''))
})

it('Producción Planta ve sólo las OT para llenar: sin resumen, informes generales ni alertas', async () => {
  const withAlert = { ...data, alerts: [{ level: 'danger', title: 'OT fuera de fecha', detail: 'Revisar' }] }
  vi.stubGlobal('fetch', vi.fn(async () => json({ data: withAlert })))
  const plant = { id: 9, display_name: 'Planta', roles: ['produccion_planta'],
    permissions: ['production.view', 'production.tracking.view', 'production.order.view', 'production.progress.record'] }
  render(<SessionProvider user={plant}><MemoryRouter><ProductionPage /></MemoryRouter></SessionProvider>)
  expect(await screen.findByRole('link', { name: '2026-0010' })).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Resumen de producción' })).toBeNull()
  expect(screen.queryByText('OTs en proceso')).toBeNull()
  expect(screen.queryByRole('link', { name: 'Informes generales' })).toBeNull()
  expect(screen.queryByText('Alertas activas')).toBeNull()
})
