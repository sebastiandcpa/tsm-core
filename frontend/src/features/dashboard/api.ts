import { getJson } from '../../shared/api/client'

export interface DashboardDataQuality {
  tareo_available: boolean
  production_metadata_available: boolean
  required_revision: string | null
  orders_without_fabrication_dates: number
  orders_without_production_end: number
  notes: string[]
}

export interface DashboardProcessHours {
  process_id: number
  code: string
  name: string
  man_hours: string
}

export interface DashboardOrderHours {
  ot_id: number
  ot: string
  client: string | null
  man_hours: string
}

export interface DashboardOrderRow {
  ot_id: number
  ot: string
  client: string | null
  description: string | null
  status: string | null
  fabrication_start: string | null
  production_end: string | null
  calendar_days: number | null
  effective_days: number | null
  worker_days: number | null
  man_hours: string | null
  participating_workers: number | null
  physical_progress: number | null
  related_kg: number | null
  delayed: boolean
}

export interface DashboardAlert {
  code: string
  severity: string
  ot_id: number | null
  ot: string | null
  message: string
}

export interface DashboardConfidential {
  labor_cost_total: string | null
  labor_cost_by_order: Array<{
    ot_id: number
    ot: string
    labor_cost: string
  }>
  available?: boolean
}

export interface DashboardData {
  period: { from: string; to: string }
  kpis: {
    orders_in_fabrication: number
    man_hours: string
    participating_workers: number
    delayed_orders: number
  }
  charts: {
    man_hours_by_process: DashboardProcessHours[]
    man_hours_by_order: DashboardOrderHours[]
  }
  orders: DashboardOrderRow[]
  alerts: DashboardAlert[]
  data_quality: DashboardDataQuality
  confidential?: DashboardConfidential
  /** Transitional legacy fields still returned by the endpoint; V2 does not render them. */
  summary?: unknown
  operations?: unknown
}

export interface DashboardPeriodQuery {
  from: string
  to: string
}

export async function getDashboard(query: DashboardPeriodQuery, signal?: AbortSignal): Promise<DashboardData> {
  const params = new URLSearchParams({ from: query.from, to: query.to })
  const response = await getJson<{ data: DashboardData }>(`/api/v1/dashboard?${params.toString()}`, signal)
  return response.data
}
