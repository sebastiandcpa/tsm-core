// Vista local de la lista de Producción en celular (datos de ejemplo, sin servidor).
import '@fontsource/archivo-narrow/latin-700.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import './styles/tsm-core/tokens.css'
import './styles/tsm-core/componentes.css'
import './styles/tokens.css'
import './styles/global.css'
import './styles/workspace.css'
import './styles/approved-design-base.css'
import './styles/data.css'
import './styles/approved-design.css'
import './features/production/production.css'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { ProductionQueueRow } from './features/production/components/ProductionQueueRow'
import type { PackingGroupKey, ProductionOrderListItem } from './features/production/types'

function packing(quantity: number, weight: number, shares: Partial<Record<PackingGroupKey, number>>) {
  const groups = Object.fromEntries((['pending', 'fabrication', 'ready', 'galvanized', 'complete'] as PackingGroupKey[]).map(key => {
    const share = shares[key] ?? 0
    return [key, { quantity: Math.round(quantity * share / 100), weight: weight * share / 100, quantity_percent: share, weight_percent: share }]
  })) as ProductionOrderListItem['packing'] extends infer P ? P extends { groups: infer G } ? G : never : never
  return { quantity, weight, coverage_complete: true, groups }
}

const order = (id: number, number: string, client: string, description: string, pls: number, items: number, quantity: number, weight: number, shares: Partial<Record<PackingGroupKey, number>>): ProductionOrderListItem => ({
  id, number, client, description, status: 'En Proceso', production_mode: 'DETAILED',
  dates: { start: null, end: null } as unknown as ProductionOrderListItem['dates'],
  progress: { physical: 0, total_weight_kg: weight, advanced_weight_kg: 0 },
  preparation: { packing_lists: pls, fabrication_items: items, supply_items: 0, sites: [] },
  route: { names: [], processes: [], completed_processes: 0, total_processes: 0 },
  attention_codes: [], legacy_routes: { workspace: '' },
  packing: packing(quantity, weight, shares),
})

const orders = [
  order(161, '2026-0161', 'IFIT PERU SAC', 'Suministro de 20 mástiles arriostrado H=12 m + cerco de malla galvanizada 3x3x2 + eemm, ref. OT 134, OC: 0046', 2, 72, 1500, 14416, { pending: 24, fabrication: 14, ready: 18, galvanized: 44 }),
  order(146, '2026-0146', 'TELRAD', 'Suministro de EEMM y cerco - SITE SOCORRO MATARA, DEBE SALIR JUNTO CON OT 2026-141', 1, 57, 120, 1469, { fabrication: 66, ready: 34 }),
  order(138, '2026-0138', 'HMF SMART SOLUTION GMBH', 'Suministro de 20 TAC 21 mts para proyecto GALVANIZADO Y PINTADO', 3, 201, 5250, 27032, { pending: 43, fabrication: 4, ready: 34, galvanized: 19 }),
]

createRoot(document.getElementById('root')!).render(<MemoryRouter>
  <main style={{ padding: 16 }}>
    <table className="data-table production-queue-table"><tbody>
      {orders.map(item => <ProductionQueueRow key={item.id} order={item} />)}
    </tbody></table>
  </main>
</MemoryRouter>)
