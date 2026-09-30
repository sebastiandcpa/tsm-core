/**
 * Formas de docs/NOTIFICATIONS_CONTRACT.md (v1). El servidor ya filtró todo
 * por permisos: aquí no se decide quién ve qué, sólo cómo se presenta.
 */

export type NotificationSeverity = 'info' | 'warning' | 'critical'

export interface NotificationLink {
  path: string
  section: string | null
}

export interface NotificationOrderRef {
  id: number
  number: string
}

export interface NotificationSource {
  source: string
  status: 'ok' | 'unavailable' | 'schema_required'
  code?: string
  message?: string
}

export interface NotificationSummary {
  contract_version: number
  unread_count: number
  alert_count: number
  unseen_alert_count: number
  badge_count: number
  complete: boolean
  unavailable_sources: NotificationSource[]
  server_time: string
}

export interface NotificationItem {
  id: number
  type: string
  category: string
  severity: NotificationSeverity
  title: string
  body: string | null
  order: NotificationOrderRef | null
  link: NotificationLink | null
  actor: { name: string } | null
  created_at: string
  read_at: string | null
  data: Record<string, unknown>
}

export interface NotificationPage {
  data: NotificationItem[]
  meta: { limit: number; next_before_id: number | null; unread_count: number }
}

export interface AlertItem {
  key: string
  category: string
  type: string
  severity: NotificationSeverity
  title: string
  body: string | null
  count: number
  order: NotificationOrderRef | null
  link: NotificationLink | null
  since: string | null
  fingerprint: string
  seen: boolean
  data: Record<string, unknown>
}

export interface AlertPage {
  data: AlertItem[]
  meta: { total: number; limit: number; complete: boolean; sources: NotificationSource[] }
}

export interface SubscriptionCategory {
  category: string
  label: string
  kind: 'event' | 'alert'
  scope: 'order' | 'global'
  mandatory: boolean
  default_enabled: boolean
  global_enabled: boolean
  global_override: boolean | null
  orders: { order: NotificationOrderRef; enabled: boolean }[]
}

export interface DueReminder {
  order_id: number
  fin_doc: string | null
  fin_doc_uncertain: boolean
  enabled: boolean
  days: number | null
  effective_days: number
  default_days: number
  source: string
  updated_at: string | null
  updated_by: string | null
}

export interface MessageReads {
  message_id: number
  recipients: number
  read: { name: string; read_at: string; active: boolean }[]
  pending: { name: string; active: boolean }[]
}
