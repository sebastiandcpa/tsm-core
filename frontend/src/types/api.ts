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
