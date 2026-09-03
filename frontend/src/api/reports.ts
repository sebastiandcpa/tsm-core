import { getJson } from '../shared/api/client'

export interface ReportOrder {
  id: number
  number: string
  client: string
  description: string
  status: string
}

export interface ReportsOrdersResponse {
  data: ReportOrder[]
}

export async function getReportsOrders(signal?: AbortSignal) {
  return getJson<ReportsOrdersResponse>('/api/v1/reports/orders', signal)
}
