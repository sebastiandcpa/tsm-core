import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getJson } from '../../shared/api/client'

/**
 * Identificador público de una OT en las URLs del navegador.
 *
 * El número de OT (AAAA-NNNN) es el identificador de negocio; el `item` de
 * `catalogo_ot` es una clave interna que no significa nada para quien trabaja
 * en planta. Las rutas del router usan el número; la API sigue trabajando con
 * la clave interna, y este módulo es el único puente entre las dos.
 */

export interface OrderIdentity {
  id: number
  number: string
}

/** Un número de OT siempre lleva guion; un valor sólo numérico es un id viejo. */
export function isOrderNumber(reference: string): boolean {
  return /-/.test(reference)
}

export function orderPath(reference: string | number): string {
  return `/orders/${encodeURIComponent(String(reference))}`
}

export function orderEditPath(reference: string | number): string {
  return `/orders/${encodeURIComponent(String(reference))}/edit`
}

/** El estudio del reporte fotográfico de una OT. */
export function photoReportPath(reference: string | number): string {
  return `/orders/${encodeURIComponent(String(reference))}/reporte-fotografico`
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
  /** Clave interna con la que hablar con la API; `null` mientras se resuelve. */
  id: number | null
  loading: boolean
  error: Error | null
  /** Lo que venía literalmente en la URL. */
  reference: string
  retry: () => void
}

/**
 * Resuelve el parámetro `:orderId` de la ruta a la identidad real de la OT.
 *
 * Un enlace antiguo por id (`/orders/90`) sigue funcionando: la clave interna
 * se usa tal cual, sin esperar a nada, y en paralelo se pide la identidad para
 * reemplazar la URL por la canónica. Se usa `replace` para no dejar la forma
 * antigua como entrada viva del historial: hay una sola URL oficial por OT.
 */
export function useOrderRef(canonicalPath: (number: string) => string): OrderRefState {
  const { orderId } = useParams()
  const navigate = useNavigate()
  const reference = (orderId || '').trim()
  // Enlace antiguo: la referencia ya es la clave interna y sirve de inmediato.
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
        if (found.number !== reference) navigate(canonicalPath(found.number), { replace: true })
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setIdentity(null)
        // Con un id antiguo la página funciona igual aunque no se resuelva el
        // número: sólo se queda sin reescribir la URL.
        if (legacyId === null) {
          setError(reason instanceof Error ? reason : new Error('No se pudo abrir la OT.'))
        }
      })
    return () => controller.abort()
  }, [reference, attempt, legacyId, navigate, canonicalPath])

  // Mientras la identidad resuelta no corresponda a esta referencia, la página
  // sigue cargando: nunca se pinta una OT con los datos de la anterior.
  const matches = identity !== null
    && (identity.number === reference || String(identity.id) === reference)
  const id = matches ? identity.id : legacyId
  return { id, loading: id === null && error === null, error, reference, retry }
}
