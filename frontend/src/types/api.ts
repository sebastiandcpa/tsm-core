export interface ApiErrorBody {
  error: {
    code: string
    message: string
  }
}

export interface CurrentUser {
  id: number
  display_name: string
  roles: string[]
  permissions: string[]
}

export interface AuthContext {
  authenticated: boolean
  user: CurrentUser | null
}

export interface OrderDates {
  start: string | null
  end: string | null
}

export interface OrderProgress {
  production: number
  warehouse: number
}

export interface OrderListItem {
  id: number
  number: string
  client: string | null
  description: string | null
  status: string | null
  dates: OrderDates
  progress: OrderProgress
}

export interface OrderSummary extends OrderListItem {
  site: string | null
  summary: {
    packing_lists: number
    fabrication_items: number
    supply_items: number
    total_weight_kg: number
    advanced_weight_kg: number
  }
  legacy_routes: {
    orders: string
    production?: string
    tracking?: string
    warehouse?: string
  }
}

export interface PageMeta {
  page: number
  page_size: number
  total: number
  total_pages: number
}

export interface ProductionProcessSummary {
  code: string
  name: string
  progress: number
}

export interface ProductionOrderListItem {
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
