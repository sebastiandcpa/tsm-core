
import type { OrderDates } from '../../shared/types'

export interface ProductionProcessSummary {
  code: string
  name: string
  progress: number
}

export interface ProductionOrderListItem {
  production_mode?: 'SIMPLE' | 'DETAILED'
  simple_summary?: { total: number; done: number } | null
  id: number
  number: string
  client: string | null
  description: string | null
  status: string | null
  dates: OrderDates
  progress: {
    physical: number
    total_weight_kg: number
    advanced_weight_kg: number
  }
  preparation: {
    packing_lists: number
    fabrication_items: number
    supply_items: number
    sites: string[]
  }
  route: {
    names: string[]
    processes: ProductionProcessSummary[]
    completed_processes: number
    total_processes: number
  }
  attention_codes: Array<'DUE_DATE_PASSED' | 'PACKING_LIST_MISSING' | string>
  legacy_routes: { workspace: string }
  /** Avance por estados de todos los lotes vigentes (cantidad y peso). */
  packing?: ProductionPackingBreakdown | null
}

export type PackingGroupKey = 'pending' | 'fabrication' | 'ready' | 'galvanized' | 'complete'
export interface PackingGroupMeasure { quantity: number; weight: number | null; quantity_percent: number; weight_percent: number | null }
export interface ProductionPackingBreakdown {
  quantity: number
  weight: number | null
  coverage_complete: boolean
  groups: Record<PackingGroupKey, PackingGroupMeasure>
}

export interface ProductionQueueSummary {
  total: number
  in_progress: number
  prepared: number
  delayed: number
}

export type ProductionTrackingAttention = 'all' | 'attention' | 'delayed' | 'unprepared'

export interface ProductionTrackingSummary {
  active_orders: number
  physical_progress: number
  delayed_orders: number
  prepared_orders: number
  total_weight_kg: number
  advanced_weight_kg: number
}

export interface ProductionTrackingProcess extends ProductionProcessSummary {
  total_weight_kg: number
  advanced_weight_kg: number
}

export interface ProductionTrackingAlert {
  level: 'high' | 'medium' | 'low' | string
  title: string
  detail: string
}

export interface ProductionTrackingData {
  summary: ProductionTrackingSummary
  orders: ProductionOrderListItem[]
  processes: ProductionTrackingProcess[]
  alerts: ProductionTrackingAlert[]
  meta: {
    total_active: number
    filtered: number
    attention: ProductionTrackingAttention
  }
}

export interface ProductionOrderProcessCell {
  progress_id?: number | null
  process_id: number | null
  code: string
  name: string
  order: number
  weight: number | null
  state: string
  completed_quantity: number | null
  progress: number | null
  dates: OrderDates
}

export interface ProductionRouteStep {
  id?: number
  process_id: number | null
  code: string
  name: string
  order: number
  weight: number | null
}

export interface ProductionRouteVersion {
  id: number
  number: number
  state: string
  total_weight: number
  steps: ProductionRouteStep[]
}

export interface ProductionRouteConfiguration {
  mode: 'MANUAL' | 'LEGACY' | 'UNCONFIGURED'
  schema_ready: boolean
  state: 'ACTIVE' | 'DRAFT' | 'LEGACY' | 'UNCONFIGURED'
  route_id: number | null
  code: string | null
  name: string
  steps: ProductionRouteStep[]
  total_weight: number
  active_version: ProductionRouteVersion | null
  draft_version: ProductionRouteVersion | null
  active_route_code: string | null
  executable: boolean
  locked: boolean
  lock_reason: string | null
  catalog: Array<{ id: number; code: string; name: string }>
}

export interface ProductionOrderComponent {
  id: number
  code: string
  description: string | null
  quantity: number
  unit: string
  profile: string | null
  material: string | null
  length_mm: number | null
  unit_weight_kg: number | null
  total_weight_kg: number | null
  route: { id: number; code: string; name: string } | null
  dates: OrderDates
  progress: number
  processes: ProductionOrderProcessCell[]
}

export interface ProductionOrderWorkspace {
  order: {
    id: number
    number: string
    client: string | null
    description: string | null
    status: string | null
    dates: OrderDates
    site: string | null
  }
  summary: {
    progress: number
    total_weight_kg: number
    advanced_weight_kg: number
    unweighted_components: number
    integrity_issues: number
    packing_lists: number
    fabrication_items: number
    supply_items: number
  }
  packing_lists: Array<{
    id: number
    name: string
    site: string | null
    order: number
    version: number
    component_count: number
  }>
  selected_packing_list: {
    id: number
    name: string
    site: string | null
    progress: number
    total_weight_kg: number
    advanced_weight_kg: number
  } | null
  routes: Array<{
    id: number
    code: string
    name: string
    processes: Array<{
      process_id: number | null
      code: string
      name: string
      order: number
      weight?: number | null
    }>
  }>
  route_configuration: ProductionRouteConfiguration
  process_columns: Array<{ code: string; name: string }>
  process_summaries?: ProductionProcessSummary[]
  components: ProductionOrderComponent[]
  progress_issues: Array<{
    component_id: number
    component_code: string
    packing_list_id: number
    packing_list_name: string | null
    missing_weight: boolean
    missing_route: boolean
    missing_processes: string[]
  }>
  legacy_routes: {
    workspace: string
    tracking: string
    reports?: string
  }
  capabilities: {
    view: boolean
    edit: boolean
    /** Registrar el avance diario (planta). Ausente en respuestas antiguas: se usa `edit`. */
    record?: boolean
    /** Gestionar producción: lotes, Excel, personal y eliminar. Sólo administrador del sistema. */
    manage?: boolean
    execute: boolean
    configure_route: boolean
    view_tracking: boolean
    view_reports: boolean
    structure_batches?: boolean
  }
}
