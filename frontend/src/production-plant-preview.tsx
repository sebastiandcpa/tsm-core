// Vista local de Producción como la ve Producción Planta (con la barra superior), datos de ejemplo.
// ?rol=oficina muestra la misma página como Producción Oficina, para comparar.
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import '@fontsource/archivo/latin-700.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import './styles/tsm-core/tokens.css'
import './styles/tsm-core/componentes.css'
import './styles/tokens.css'
import './styles/global.css'
import './styles/workspace.css'
import './styles/approved-design-base.css'
import './styles/shell.css'
import './styles/data.css'
import './styles/notifications.css'
import './styles/approved-design.css'
import './styles/select-picker.css'
import './styles/field-focus.css'
import './styles/kpis-como-produccion.css'
import './styles/mobile-nav.css'
import './styles/appbar-looks.css'
import './styles/rail-looks.css'
import { SessionProvider } from './shared/session'
import { AppShell } from './app/layouts/AppShell'
import { ProductionPage } from './features/production/ProductionPage'
import type { PackingGroupKey } from './features/production/types'

const shares = (s: Partial<Record<PackingGroupKey, number>>, quantity: number, weight: number) => ({
  quantity, weight, coverage_complete: true,
  groups: Object.fromEntries((['pending', 'fabrication', 'ready', 'galvanized', 'complete'] as PackingGroupKey[]).map(k => [k, {
    quantity: Math.round(quantity * (s[k] ?? 0) / 100), weight: weight * (s[k] ?? 0) / 100, quantity_percent: s[k] ?? 0, weight_percent: s[k] ?? 0,
  }])),
})
const order = (id: number, number: string, client: string, description: string, pls: number, items: number, quantity: number, weight: number, s: Partial<Record<PackingGroupKey, number>>) => ({
  id, number, client, description, status: 'En Proceso', production_mode: 'DETAILED',
  dates: { start: null, end: null }, preparation: { packing_lists: pls, fabrication_items: items, supply_items: 0, sites: [] },
  route: { names: [], processes: [], completed_processes: 0, total_processes: 0 },
  progress: { physical: 40, total_weight_kg: weight, advanced_weight_kg: weight * 0.4 }, attention_codes: [], legacy_routes: { workspace: '' },
  packing: shares(s, quantity, weight),
})
const data = {
  summary: { active_orders: 4, physical_progress: 41.3, delayed_orders: 1, prepared_orders: 3, total_weight_kg: 45338, advanced_weight_kg: 18720 },
  orders: [
    order(161, '2026-0161', 'IFIT PERU SAC', 'Suministro de 20 mástiles arriostrado H=12 m + cerco de malla galvanizada 3x3x2 + eemm', 2, 72, 1500, 14416, { pending: 24, fabrication: 14, ready: 18, galvanized: 44 }),
    order(146, '2026-0146', 'TELRAD', 'Suministro de EEMM y cerco - SITE SOCORRO MATARA, DEBE SALIR JUNTO CON OT 2026-141', 1, 57, 120, 1469, { fabrication: 66, ready: 34 }),
    order(138, '2026-0138', 'HMF SMART SOLUTION GMBH', 'Suministro de 20 TAC 21 mts para proyecto GALVANIZADO Y PINTADO', 3, 201, 5250, 27032, { pending: 43, fabrication: 4, ready: 34, galvanized: 19 }),
    order(163, '2026-0163', 'CONSORCIO ANCASH', 'Suministro de estructuras metálicas galvanizadas - Portico S.E. - CHIMBOTE', 1, 97, 404, 3421, { fabrication: 18, ready: 82 }),
  ],
  processes: [],
  alerts: [{ level: 'danger', title: 'OT 2026-0103 sin packing list', detail: 'Registra el packing list para empezar el avance.' }],
  meta: { total_active: 4, filtered: 4, attention: 'all' },
}

window.fetch = async (input: RequestInfo | URL) => {
  const url = String(input instanceof Request ? input.url : input)
  const body = url.includes('/production/tracking') ? { data } : url.includes('/notifications') ? { data: { unread: 0, items: [] } } : { data: {} }
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

const office = new URLSearchParams(location.search).get('rol') === 'oficina'
const user = office
  ? { id: 2, display_name: 'Oficina', roles: ['produccion_oficina'], permissions: ['ot.view', 'production.view', 'production.tracking.view', 'production.summary.view', 'production.order.view', 'production.edit', 'production.progress.record', 'reports.generate', 'messages.view'] }
  : { id: 9, display_name: 'Planta', roles: ['produccion_planta'], permissions: ['production.view', 'production.tracking.view', 'production.order.view', 'production.progress.record', 'messages.view', 'messages.write'] }

createRoot(document.getElementById('root')!).render(<MemoryRouter initialEntries={['/production']}>
  <SessionProvider user={user}>
    <AppShell user={user}>
      <Routes><Route path="*" element={<ProductionPage />} /></Routes>
    </AppShell>
  </SessionProvider>
</MemoryRouter>)
