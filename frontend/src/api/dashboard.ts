import { getJson } from './client'

export interface DashboardData {
  summary: {
    active_orders: number
    delayed_orders: number
  }
  operations: {
    kpis: {
      physical_progress: number
      advanced_weight_kg: number
      pending_galvanizing_kg: number
      dispatched_kg: number
    }
    orders: Array<{
      ot: string
      cliente: string
      description: string
      state: string
      packing_lists: number
      progress: number
      advanced_kg: number
      weight_kg: number
      production_url: string
    }>
    processes: Array<{
      ot: string
      cliente: string
      progress: number
      processes: Array<{
        code: string
        name: string
        progress: number
      }>
      production_url: string
    }>
    supplies: Array<{
      ot_id: number
      ot: string
      cliente: string
      requirements: number
      pending: number
      purchased: number
      available: number
      warehouse_url: string
    }>
    alerts: Array<{
      level: string
      title: string
      detail: string
    }>
  }
}

export async function getDashboard(signal?: AbortSignal): Promise<DashboardData> {
  const response = await getJson<{ data: DashboardData }>('/api/v1/dashboard', signal)
  return response.data
}
