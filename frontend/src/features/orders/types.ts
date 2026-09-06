/**
 * Orders (Catálogo OT) API contracts — mirrors utils/order_read_model.
 */

import type { OrderDates } from '../../shared/types'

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
  version?: number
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
