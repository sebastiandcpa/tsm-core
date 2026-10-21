import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { getJson } from '../../shared/api/client'


export interface OrderIdentity {
  id: number
  number: string
}

export function isOrderNumber(reference: string): boolean {
  return /-/.test(reference)
}

export function orderPath(reference: string | number): string {
  return `/orders/${encodeURIComponent(String(reference))}`
}

export function orderEditPath(reference: string | number): string {
  return `/orders/${encodeURIComponent(String(reference))}/edit`
}

export function photoReportPath(reference: string | number): string {
  return `/orders/${encodeURIComponent(String(reference))}/reporte-fotografico`
}

export function orderReportsPath(reference: string | number): string {
  return `${orderPath(reference)}/informes`
}

export function progressReportPath(reference: string | number): string {
  return `${orderReportsPath(reference)}/avance-fotografico`
}

export function productionReportPath(reference: string | number): string {
  return `${orderReportsPath(reference)}/produccion`
}

export const CONTROL_REPORT_PATHS = {
  weekly: (reference: string | number) => `${orderReportsPath(reference)}/control/semanal`,
  evidence: (reference: string | number) => `${orderReportsPath(reference)}/control/evidencia`,
  manufacturing: (reference: string | number) => `${orderReportsPath(reference)}/control/fabricacion`,
  logistics: (reference: string | number) => `${orderReportsPath(reference)}/control/logistica`,
}

export function productionOrderPath(reference: string | number): string {
  return `/production/orders/${encodeURIComponent(String(reference))}`
}

export function warehouseOrderPath(reference: string | number): string {
  return `/warehouse/orders/${encodeURIComponent(String(reference))}`
}

export async function resolveOrderRef(
  reference: string,
  signal?: AbortSignal,
): Promise<OrderIdentity> {
  const response = await getJson<{ data: OrderIdentity }>(
    `/api/v1/orders/${encodeURIComponent(reference)}/identity`,
    signal,
  )
  return response.data
}

interface OrderRefState {
  id: number | null
  loading: boolean
  error: Error | null
  reference: string
  retry: () => void
}

export function useOrderRef(canonicalPath: (number: string) => string): OrderRefState {
  const { orderId } = useParams()
  const navigate = useNavigate()
  const { state: navigationState } = useLocation()
  const reference = (orderId || '').trim()
  const legacyId = /^\d+$/.test(reference) ? Number(reference) : null
  const [identity, setIdentity] = useState<OrderIdentity | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    if (!reference) {
      setIdentity(null)
      setError(new Error('La OT solicitada no es válida.'))
      return
    }
    const controller = new AbortController()
    setError(null)
    resolveOrderRef(reference, controller.signal)
      .then((found) => {
        if (controller.signal.aborted) return
        if (!Number.isInteger(found?.id) || !isOrderNumber(String(found?.number || ''))) return
        setIdentity(found)
        if (found.number !== reference) navigate(canonicalPath(found.number), { replace: true, state: navigationState })
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setIdentity(null)
        if (legacyId === null) {
          setError(reason instanceof Error ? reason : new Error('No se pudo abrir la OT.'))
        }
      })
    return () => controller.abort()
  }, [reference, attempt, legacyId, navigate, canonicalPath, navigationState])

  const matches = identity !== null
    && (identity.number === reference || String(identity.id) === reference)
  const id = matches ? identity.id : legacyId
  return { id, loading: id === null && error === null, error, reference, retry }
}
