import { getJson, postJson, putJson } from '../../shared/api/client'
import type { OrderSummary } from '../orders/types'
import type { PageMeta } from '../../shared/types'

export interface PlanningPriority {
  nivel: number
  etiqueta: string
  tono: string
}

export type PlanningRisk = 'SIN_PLAN' | 'EN_PLAN' | 'EN_RIESGO' | 'ATRASADA' | 'STANDBY' | 'COMPLETADA'

export interface PlanningOrderRow {
  id: number
  number: string
  client: string | null
  description: string | null
  status: string | null
  progress: number
  version: number | null
  plan_inicio_fabricacion: string | null
  plan_termino_fabricacion: string | null
  plan_despacho: string | null
  comp_termino_original: string | null
  comp_termino_vigente: string | null
  fecha_inicio_real: string | null
  fecha_fin_real: string | null
  prioridad: PlanningPriority
  standby: boolean
  risk: PlanningRisk
}

export interface PlanningProcess {
  process_id: number
  code: string
  name: string
  order: number
  plan_inicio: string | null
  plan_fin: string | null
  kg: number
  kg_origen: 'PLANIFICADO' | 'ALCANCE'
  planned: boolean
}

export interface PlanningDetail {
  order: OrderSummary
  version: number
  plan: {
    plan_inicio_fabricacion: string | null
    plan_termino_fabricacion: string | null
    plan_despacho: string | null
    comp_termino_vigente: string | null
    prioridad_nivel: number
  }
  priorities: PlanningPriority[]
  process_plan: { order_id: number; items: PlanningProcess[]; complete: boolean }
}

export interface PlanningBoard {
  items: PlanningOrderRow[]
  meta: PageMeta
  priorities: PlanningPriority[]
  summary: { total: number; without_plan: number; at_risk: number; standby: number; planned_kg: number | null }
}

export interface PlanningLoad {
  from: string
  to: string
  bucket: 'week'
  processes: Array<{ id: number; code: string; name: string; order: number }>
  periods: Array<{ start: string; end: string; by_process: Record<string, number>; total_kg: number }>
  total_kg: number
  method: string
}

export async function getPlanningOrders(query: { page: number; pageSize: number; search?: string }, signal?: AbortSignal) {
  const params = new URLSearchParams({ page: String(query.page), page_size: String(query.pageSize) })
  if (query.search) params.set('search', query.search)
  return (await getJson<{ data: PlanningBoard }>(`/api/v1/planning/orders?${params}`, signal)).data
}

export async function getPlanningOrder(orderId: number, signal?: AbortSignal) {
  return (await getJson<{ data: PlanningDetail }>(`/api/v1/planning/orders/${orderId}`, signal)).data
}

export async function getPlanningLoad(dateFrom: string, dateTo: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ from: dateFrom, to: dateTo })
  return (await getJson<{ data: PlanningLoad }>(`/api/v1/planning/load?${params}`, signal)).data
}

export async function saveOrderPlan(orderId: number, payload: {
  expected_version: number
  plan_inicio_fabricacion: string | null
  plan_termino_fabricacion: string | null
  plan_despacho: string | null
  prioridad_nivel: number
  motivo?: string
}) {
  return (await putJson<{ data: PlanningDetail }>(`/api/v1/planning/orders/${orderId}`, payload)).data
}

export async function saveProcessPlan(orderId: number, expectedVersion: number, items: Array<{
  process_id: number
  plan_inicio: string | null
  plan_fin: string | null
  kg_planificados: number | null
}>) {
  return (await putJson<{ data: PlanningDetail }>(`/api/v1/planning/orders/${orderId}/processes`, {
    expected_version: expectedVersion, items,
  })).data
}

export async function reprogramOrder(orderId: number, expectedVersion: number, commitment: string, reason: string) {
  return (await postJson<{ data: PlanningDetail }>(`/api/v1/planning/orders/${orderId}/reprogram`, {
    expected_version: expectedVersion,
    comp_termino_vigente: commitment,
    motivo: reason,
  })).data
}
