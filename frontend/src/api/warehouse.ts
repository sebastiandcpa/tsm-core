import { getJson, putJson } from './client'

export interface WarehouseOrder {
  ot_id: number
  ot: string
  cliente: string
  description: string
  requirements: string
  progress: number
  ot_state: string
}

export interface WarehouseOrdersResponse {
  data: WarehouseOrder[]
}

export interface SupplyItem {
  id: number
  codigo: string
  descripcion: string
  cantidad: number
  unidad: string
  peso: number
  pl: string
  estado: string
}

export interface WarehouseKPIs {
  total: number
  pendiente: number
  en_compra: number
  comprado: number
  en_almacen: number
  despachado: number
}

export interface WarehouseSuppliesResponse {
  data: {
    supplies: SupplyItem[]
    kpis: WarehouseKPIs
  }
}

export async function getWarehouseOrders(signal?: AbortSignal) {
  return getJson<WarehouseOrdersResponse>('/api/v1/warehouse/orders', signal)
}

export async function getWarehouseSupplies(otId: number, signal?: AbortSignal) {
  return getJson<WarehouseSuppliesResponse>(`/api/v1/warehouse/orders/${otId}/supplies`, signal)
}

export async function updateSupplyState(supplyId: number, estado: string, expectedVersion: number = 1, signal?: AbortSignal) {
  return putJson<{ success: boolean }>(`/api/mes/almacen/componentes/${supplyId}/estado`, { estado, expected_version: expectedVersion }, signal)
}
