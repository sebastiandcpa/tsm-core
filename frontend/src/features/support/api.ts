import { getJson, patchJson, postJson } from '../../shared/api/client'
import type {
  SupportContextPayload, SupportInboxPage, SupportReport, SupportReportState, SupportReportType,
} from './types'

const BASE = '/api/v1/support/reports'
export const SUPPORT_REPORTS_CHANGED = 'tsm:support-reports-changed'

export async function createSupportReport(payload: {
  type: SupportReportType
  description: string
  context: SupportContextPayload
  idempotency_key: string
}) {
  const report = (await postJson<{ data: SupportReport }>(BASE, payload)).data
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SUPPORT_REPORTS_CHANGED))
  return report
}

export async function listMySupportReports(signal?: AbortSignal) {
  return (await getJson<{ data: SupportReport[] }>(`${BASE}/mine`, signal)).data
}

export function listSupportInbox(
  filters: { state?: SupportReportState | null; type?: SupportReportType | null; beforeId?: number | null },
  signal?: AbortSignal,
) {
  const query = new URLSearchParams()
  if (filters.state) query.set('state', filters.state)
  if (filters.type) query.set('type', filters.type)
  if (filters.beforeId) query.set('before_id', String(filters.beforeId))
  const suffix = query.toString()
  return getJson<SupportInboxPage>(suffix ? `${BASE}?${suffix}` : BASE, signal)
}

export async function updateSupportReport(id: number, payload: { state: SupportReportState; response: string | null }) {
  return (await patchJson<{ data: SupportReport }>(`${BASE}/${id}`, payload)).data
}

/** Marca el recorrido como terminado u omitido. Es informativo: si falla, no se insiste. */
export async function finishTour(tour: string, outcome: 'completed' | 'skipped') {
  return (await postJson<{ data: Record<string, { pending: boolean; version: number }> }>(
    `/api/v1/onboarding/${encodeURIComponent(tour)}`,
    { outcome },
  )).data
}
