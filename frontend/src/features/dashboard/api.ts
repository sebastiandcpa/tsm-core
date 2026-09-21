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

export interface DashboardOrderProcessHours {
  ot_id: number
  ot: string
  processes: Array<{
    code: string
    name: string
    man_hours: string
  }>
}

export type DashboardProcessState = 'not_started' | 'in_progress' | 'completed'

export interface DashboardCurrentProcess {
  process_id: number
  code: string
  name: string
  order: number
  status: DashboardProcessState
  progress: number
}

export interface DashboardCurrentOrder {
  ot_id: number
  ot: string
  client: string | null
  description: string | null
  status: string | null
  lifecycle_state: string | null
  active: boolean
  production_started: boolean
  production_completed: boolean
  closed: boolean
  fabrication_start: string | null
  production_end: string | null
  production_completed_at: string | null
  production_completion_source: 'lifecycle_event' | 'production_end_date' | null
  progress: number
  current_stage: string
  sites: string[]
  photo_count: number
  document_count: number
  tracking_count: number
  man_hours_period: string
  processes: DashboardCurrentProcess[]
}

export interface DashboardProcessStatus {
  process_id: number
  code: string
  name: string
  order: number
  not_started: number
  in_progress: number
  completed: number
  total: number
  average_progress: number
}

export interface DashboardCurrentData {
  kpis: {
    active_orders: number
    average_progress: number
    in_production: number
    production_completed: number
    pending_close: number
    with_tracking: number
    without_fabrication_start: number
  }
  process_status: DashboardProcessStatus[]
  progress_distribution: {
    not_started: number
    between_1_49: number
    between_50_99: number
    completed: number
    total: number
  }
  lowest_progress: DashboardCurrentOrder[]
  clients: Array<{ client: string; orders: number }>
  tracking: {
    photos_total: number
    documents_total: number
    orders_with_tracking: number
    by_process: Array<{ code: string; name: string; photos: number }>
    process_breakdown_available: boolean
    process_breakdown_note: string
  }
  orders: DashboardCurrentOrder[]
  filters: { clients: string[]; sites: string[] }
  truncated: boolean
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
  labor_cost_by_day: Array<{
    date: string
    ot_id: number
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
    man_hours_by_order_process: DashboardOrderProcessHours[]
  }
  /** Lo que el propio registro dice de su calidad. Sin dinero. */
  labor_quality: {
    overtime_hours: string | null
    unpriced_hours: string | null
    unpriced_records: number
    cost_center_hours: Array<{ code: string; name: string; man_hours: string }>
  }
  current: DashboardCurrentData
  temporal: {
    recent_activity: {
      available: boolean
      events: Array<{
        id: number
        ot_id: number
        ot: string
        client: string | null
        event_type: string
        occurred_at: string
        process_code: string
        process_name: string
        message: string
      }>
      truncated: boolean
      note: string | null
    }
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
