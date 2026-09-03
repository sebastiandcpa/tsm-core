import { getJson } from '../shared/api/client'
import type {
  ProductionTrackingAttention,
  ProductionTrackingData,
} from '../features/production/types'

export interface ProductionTrackingQuery {
  search?: string
  attention?: ProductionTrackingAttention
}

export async function getProductionTracking(
  query: ProductionTrackingQuery,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams()
  if (query.search) params.set('search', query.search)
  if (query.attention && query.attention !== 'all') {
    params.set('attention', query.attention)
  }
  const suffix = params.size ? `?${params.toString()}` : ''
  return getJson<{ data: ProductionTrackingData }>(
    `/api/v1/production/tracking${suffix}`,
    signal,
  )
}
