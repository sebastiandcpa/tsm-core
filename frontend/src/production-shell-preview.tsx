// Vista local TEMPORAL: el encabezado real de la app (con Preferencias) sobre
// la pantalla real de Producción por OT. Datos ficticios; ninguna petición sale
// de la página y toda escritura se rechaza.
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import '@fontsource/figtree/latin-400.css'
import '@fontsource/figtree/latin-500.css'
import '@fontsource/figtree/latin-600.css'
import '@fontsource/figtree/latin-700.css'
import './styles/tokens.css'
import './styles/global.css'
import './styles/workspace.css'
import './styles/approved-design-base.css'
import './styles/shell.css'
import './styles/notifications.css'
import './styles/data.css'
import './features/orders/orders.css'
import './features/production/production.css'
import './features/production/production-order.css'
import './features/labor/labor.css'
import './features/warehouse/warehouse.css'
import './styles/approved-design.css'
import { SessionProvider } from './shared/session'
import { AppShell } from './app/layouts/AppShell'
import { OrderDomainPage } from './features/orders/OrderDomainPage'

const orderId = 901
const orderNumber = '2026-9001'

const processColumns = [
  ['hab', 'Habilitado', 15], ['arm', 'Armado', 20], ['sol', 'Soldadura', 20], ['lim', 'Limpieza', 10],
  ['lib', 'Liberación', 10], ['gal', 'Galvanizado', 15], ['pin', 'Pintura', 10],
] as const
const routeSteps = processColumns.map(([code, name, weight], index) => ({ process_id: index + 1, code, name, order: index, weight }))

// Avance por proceso de cada elemento: la planta avanza en cascada.
const elements: Array<[string, string, number, string, number, number, number[]]> = [
  ['T18-M1', 'Montante', 3, 'L 4x4x3/8', 5995, 114.5, [100, 100, 100, 100, 100, 60, 0]],
  ['T18-M2', 'Montante', 3, 'L 4x4x3/8', 5995, 114.5, [100, 100, 100, 80, 40, 0, 0]],
  ['T18-M3', 'Montante', 3, 'L 3x3x1/4', 5995, 54.2, [100, 100, 70, 0, 0, 0, 0]],
  ['T18-D1', 'Diagonal', 12, 'L 2x2x3/16', 1840, 6.4, [100, 100, 100, 100, 100, 100, 50]],
  ['T18-D2', 'Diagonal', 12, 'L 2x2x3/16', 2210, 7.7, [100, 100, 100, 100, 100, 100, 0]],
  ['T18-D3', 'Diagonal', 12, 'L 2x2x1/8', 2580, 6.1, [100, 100, 85, 30, 0, 0, 0]],
  ['T18-H1', 'Horizontal', 6, 'L 2x2x3/16', 1520, 5.3, [100, 100, 100, 100, 50, 0, 0]],
  ['T18-H2', 'Horizontal', 6, 'L 2x2x3/16', 1980, 6.9, [100, 80, 40, 0, 0, 0, 0]],
  ['T18-C1', 'Cartela', 24, 'PL 1/4', 220, 2.1, [100, 100, 100, 100, 100, 100, 100]],
  ['T18-C2', 'Cartela', 18, 'PL 5/16', 260, 3.0, [100, 100, 60, 0, 0, 0, 0]],
  ['T18-P1', 'Placa base', 3, 'PL 1"', 450, 40.4, [100, 100, 100, 100, 100, 100, 100]],
  ['T18-E1', 'Escalera de acceso', 1, 'L 2x2x3/16', 6000, 61.0, [100, 50, 0, 0, 0, 0, 0]],
  ['T18-S1', 'Soporte de antena', 2, 'Tubo 2" SCH40', 1500, 8.1, [60, 0, 0, 0, 0, 0, 0]],
  ['T18-S2', 'Soporte de antena', 2, 'Tubo 2" SCH40', 1200, 6.5, [0, 0, 0, 0, 0, 0, 0]],
  ['T18-B1', 'Brida de empalme', 6, 'PL 1/2', 300, 4.4, [100, 100, 100, 100, 0, 0, 0]],
  ['T18-B2', 'Brida de empalme', 6, 'PL 1/2', 300, 4.4, [100, 100, 100, 100, 100, 30, 0]],
]
const stateOf = (p: number) => (p >= 100 ? 'COMPLETADO' : p > 0 ? 'EN_EJECUCION' : 'PENDIENTE')
const components = elements.map(([code, description, quantity, profile, length, unitWeight, steps], i) => {
  const progress = steps.reduce((sum, value, index) => sum + value * routeSteps[index].weight, 0) / 100
  return {
    id: i + 1, code, description, quantity, unit: 'UND', profile, material: 'A36', length_mm: length,
    unit_weight_kg: unitWeight, total_weight_kg: Math.round(unitWeight * quantity * 10) / 10,
    route: { id: 4, code: 'R1', name: 'Ruta torre' }, dates: { start: '2026-09-03', end: null }, progress,
    processes: routeSteps.map((step, index) => ({
      progress_id: (i + 1) * 100 + index + 1, process_id: step.process_id, code: step.code, name: step.name,
      order: index, weight: step.weight, state: stateOf(steps[index]),
      completed_quantity: Math.round(quantity * steps[index] / 100), progress: steps[index], dates: { start: null, end: null },
    })),
  }
})
const totalWeight = components.reduce((sum, c) => sum + c.total_weight_kg, 0)
const advanced = components.reduce((sum, c) => sum + c.total_weight_kg * c.progress / 100, 0)
const overall = Math.round(advanced / totalWeight * 1000) / 10
const processSummaries = routeSteps.map((step, index) => ({
  code: step.code, name: step.name,
  progress: Math.round(components.reduce((sum, c) => sum + c.total_weight_kg * (c.processes[index].progress ?? 0), 0) / totalWeight * 10) / 10,
}))

const order = {
  id: orderId, number: orderNumber, client: 'Estructuras Andinas S.A.C.',
  description: 'Torres de celosía de 18 m, galvanizadas y pintadas',
  status: 'En Proceso', site: 'Taller principal',
  dates: { start: '2026-09-02', end: '2026-10-14', doc_start: '2026-09-02', doc_commitment: '2026-10-14' },
  progress: { production: overall, warehouse: 30 },
  summary: { packing_lists: 2, fabrication_items: components.length, supply_items: 0, total_weight_kg: Math.round(totalWeight * 10) / 10, advanced_weight_kg: Math.round(advanced * 10) / 10 },
  legacy_routes: { orders: '' },
}
const lifecycle = {
  version: 3, production_status: 'ACTIVE', ot_status: 'ACTIVE', stored_state: null, ready_to_complete: false,
  blocking_reason: 'Se requiere 100% de fabricación en todo el alcance y un avance físico calculable.',
  can_complete: false, can_close: false, production_completed_on: null, closed_on: null,
}
const packingLists = [
  { id: 41, name: 'PL Torre A', site: 'Taller principal', order: 0, version: 2, component_count: components.length },
  { id: 42, name: 'PL Torre B', site: 'Taller principal', order: 1, version: 1, component_count: components.length },
]
function productionWorkspace(packingListId: number) {
  const pl = packingLists.find((item) => item.id === packingListId) ?? packingLists[0]
  return {
    order: { id: orderId, number: orderNumber, client: order.client, description: order.description, status: order.status, dates: order.dates, site: order.site },
    summary: { progress: overall, total_weight_kg: order.summary.total_weight_kg, advanced_weight_kg: order.summary.advanced_weight_kg, unweighted_components: 0, integrity_issues: 0, packing_lists: 2, fabrication_items: components.length, supply_items: 0 },
    packing_lists: packingLists,
    selected_packing_list: { id: pl.id, name: pl.name, site: pl.site, progress: overall, total_weight_kg: order.summary.total_weight_kg, advanced_weight_kg: order.summary.advanced_weight_kg },
    routes: [{ id: 4, code: 'R1', name: 'Ruta torre', processes: routeSteps }],
    route_configuration: {
      mode: 'MANUAL', schema_ready: true, state: 'ACTIVE', route_id: 4, code: 'R1', name: 'Ruta torre', steps: routeSteps, total_weight: 100,
      active_version: { id: 8, number: 1, state: 'PUBLICADA', total_weight: 100, steps: routeSteps }, draft_version: null,
      active_route_code: 'R1', executable: true, locked: false, lock_reason: null,
      catalog: routeSteps.map((step) => ({ id: step.process_id, code: step.code, name: step.name })),
    },
    process_columns: routeSteps.map(({ code, name }) => ({ code, name })),
    process_summaries: processSummaries,
    components,
    progress_issues: [],
    legacy_routes: { workspace: '', tracking: '' },
    capabilities: { view: true, edit: true, execute: true, configure_route: true, view_tracking: true, view_reports: true },
  }
}

const reply = (data: unknown) => Promise.resolve(new Response(JSON.stringify({ data }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
const deny = () => Promise.resolve(new Response(JSON.stringify({ error: 'Vista local: no disponible' }), { status: 404, headers: { 'Content-Type': 'application/json' } }))
window.fetch = async (input, init) => {
  if (init?.method && init.method !== 'GET') return deny()
  const url = new URL(String(input), location.origin)
  const path = url.pathname
  if (path === `/api/v1/orders/${orderId}` || path === `/api/v1/orders/${orderNumber}`) return reply(order)
  if (path.endsWith(`/orders/${orderId}/identity`) || path.endsWith(`/orders/${orderNumber}/identity`)) return reply({ id: orderId, number: orderNumber })
  if (path === `/api/v1/orders/${orderId}/lifecycle`) return reply(lifecycle)
  if (path === `/api/v1/orders/${orderId}/workspace`) return reply({ tracking: { manual_messages: [], audit_events: [] } })
  if (path === `/api/v1/production/orders/${orderId}`) return reply(productionWorkspace(Number(url.searchParams.get('packing_list_id') || url.searchParams.get('packing_list') || 41)))
  console.warn('[vista local] petición sin datos:', path)
  return deny()
}

const user = {
  id: 1, display_name: 'Sebastian DC', roles: ['administrador_sistema'],
  permissions: ['dashboard.view', 'ot.view', 'production.tracking.view', 'production.order.view', 'production.view', 'production.edit', 'production.execute',
    'planning.view', 'users.manage', 'attendance.view', 'production.labor.view', 'attendance.labor.compare', 'warehouse.view', 'requirements.view',
    'reports.view', 'messages.view', 'support.manage'],
}

createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={[`/production/orders/${orderId}`]}>
    <SessionProvider user={user}>
      <AppShell user={user}>
        <Routes>
          <Route path="/production/orders/:orderId" element={<OrderDomainPage domain="production" />} />
          <Route path="*" element={<p style={{ padding: 24 }}>Vista local: sólo trae Producción por OT. Vuelve con Producción en el menú y elige la OT 2026-9001.</p>} />
        </Routes>
      </AppShell>
    </SessionProvider>
  </MemoryRouter>,
)
