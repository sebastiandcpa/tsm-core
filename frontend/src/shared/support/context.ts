import { createContext, useContext } from 'react'
import { ApiClientError } from '../api/client'

/**
 * Puente entre las pantallas de error (compartidas) y el buzón de soporte
 * (una feature). Las vistas sólo piden «abrir un reporte»; quién lo dibuja y
 * a dónde lo envía vive en `features/support`. Fuera de la sesión —el login,
 * la validación inicial— no hay proveedor y nada ofrece reportar.
 */

export type SupportReportType = 'PROBLEMA' | 'LENTITUD' | 'MEJORA' | 'DUDA'

export interface ReportedError {
  code?: string
  status?: number
  request_id?: string | null
  message?: string
}

export interface ReportPrefill {
  type?: SupportReportType
  error?: ReportedError
}

export interface SupportActions {
  openReport: (prefill?: ReportPrefill) => void
  startTour: () => void
}

export const SupportContext = createContext<SupportActions | null>(null)

export function useSupportActions(): SupportActions | null {
  return useContext(SupportContext)
}

/** Lo que se sabe de un error, listo para adjuntar. Una red caída cuenta como lentitud. */
export function reportPrefillFor(error: unknown, fallbackMessage?: string): ReportPrefill {
  if (error instanceof ApiClientError) {
    return {
      type: error.status === 0 ? 'LENTITUD' : 'PROBLEMA',
      error: { code: error.code, status: error.status, request_id: error.requestId, message: error.message },
    }
  }
  const message = error instanceof Error ? error.message : fallbackMessage
  return { type: 'PROBLEMA', error: message ? { message } : undefined }
}

/** Los primeros 8 caracteres del `X-Request-ID`: suficientes para dictarlos. */
export function shortReference(requestId: string | null | undefined): string | null {
  return requestId ? requestId.replace(/-/g, '').slice(0, 8) : null
}
