import { deleteJson, getJson, postJson, putJson } from '../../shared/api/client'
import type {
  AlertItem, AlertPage, DueReminder, MessageReads, NotificationPage, NotificationSummary, SubscriptionCategory,
} from './types'

const BASE = '/api/v1/notifications'

export async function getNotificationSummary(signal?: AbortSignal) {
  return (await getJson<{ data: NotificationSummary }>(`${BASE}/summary`, signal)).data
}

export function listNotifications(beforeId?: number | null, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: '20' })
  if (beforeId) query.set('before_id', String(beforeId))
  return getJson<NotificationPage>(`${BASE}?${query}`, signal)
}

export async function markNotificationsRead(ids: number[] | 'all') {
  const payload = ids === 'all' ? { all: true } : { ids }
  return (await postJson<{ data: { updated: number; unread_count: number } }>(`${BASE}/read`, payload)).data
}

export function listAlerts(signal?: AbortSignal) {
  return getJson<AlertPage>(`${BASE}/alerts`, signal)
}

export async function markAlertsSeen(alerts: Pick<AlertItem, 'key' | 'fingerprint'>[]) {
  const payload = { alerts: alerts.map(({ key, fingerprint }) => ({ key, fingerprint })) }
  return (await postJson<{ data: { updated: number; unseen_alert_count: number } }>(`${BASE}/alerts/seen`, payload)).data
}

export async function getSubscriptions(signal?: AbortSignal) {
  return (await getJson<{ data: SubscriptionCategory[] }>(`${BASE}/subscriptions`, signal)).data
}

export async function setSubscription(category: string, orderId: number | null, enabled: boolean) {
  const payload = { category, order_id: orderId, enabled }
  return (await putJson<{ data: SubscriptionCategory }>(`${BASE}/subscriptions`, payload)).data
}

/** Vuelve al valor por defecto (sin `orderId`, el ajuste general de la categoría). */
export function clearSubscription(category: string, orderId: number | null) {
  const query = new URLSearchParams({ category })
  if (orderId !== null) query.set('order_id', String(orderId))
  return deleteJson<null>(`${BASE}/subscriptions?${query}`)
}

export function getDueReminder(orderId: number, signal?: AbortSignal) {
  return getJson<{ data: DueReminder; capabilities: { edit: boolean } }>(`/api/v1/orders/${orderId}/due-reminder`, signal)
}

export async function saveDueReminder(orderId: number, enabled: boolean, days: number | null) {
  return (await putJson<{ data: DueReminder }>(`/api/v1/orders/${orderId}/due-reminder`, { enabled, days })).data
}

/** El contenido de estos mensajes importantes se acaba de mostrar en la conversación. */
export async function recordMessageReads(orderId: number, messageIds: number[]) {
  return (await postJson<{ data: { recorded: number[]; already_read: number[]; ignored: number[] } }>(
    `/api/v1/orders/${orderId}/messages/read`,
    { message_ids: messageIds },
  )).data
}

export async function getMessageReads(orderId: number, messageId: number, signal?: AbortSignal) {
  return (await getJson<{ data: MessageReads }>(`/api/v1/orders/${orderId}/messages/${messageId}/reads`, signal)).data
}
