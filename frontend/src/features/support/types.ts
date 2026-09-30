import type { RequestDiagnostic } from '../../shared/diagnostics'
import type { ReportedError, SupportReportType } from '../../shared/support/context'

export type { SupportReportType }
export type SupportReportState = 'NUEVO' | 'EN_REVISION' | 'RESUELTO' | 'DESCARTADO'

/** Contexto técnico que adjunta el navegador; el backend lo vuelve a depurar. */
export interface SupportContextPayload {
  module?: string | null
  path?: string | null
  user_agent?: string
  language?: string
  theme?: 'light' | 'dark'
  online?: boolean
  viewport?: { width: number; height: number }
  app_build?: string | null
  recent_requests?: RequestDiagnostic[]
  error?: ReportedError
  server_request_id?: string
}

export interface SupportReport {
  id: number
  type: SupportReportType
  state: SupportReportState
  description: string
  module: string | null
  path: string | null
  created_at: string
  updated_at: string
  response: string | null
  responded_at: string | null
  responded_by: { name: string } | null
  /** Sólo en la bandeja de quien atiende. */
  author?: { id: number | null; name: string | null } | null
  context?: SupportContextPayload
}

export interface SupportInboxPage {
  data: SupportReport[]
  meta: { limit: number; next_before_id: number | null; counts: Record<SupportReportState, number> }
}
