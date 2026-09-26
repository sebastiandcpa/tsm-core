/**
 * Cross-domain API contracts.
 *
 * Only shapes that more than one feature genuinely depends on live here:
 * the error envelope, the session, pagination and the OT date pair (used by
 * both Orders and Production). Domain-specific contracts belong to their
 * feature (see docs/architecture/FRONTEND_STRUCTURE_MIGRATION.md).
 */

export interface ApiErrorBody {
  error: {
    code: string
    message: string
    /** Login: intentos que quedan antes del bloqueo temporal. */
    remaining_attempts?: number
    /** Login bloqueado: segundos hasta poder intentar de nuevo. */
    retry_after_seconds?: number
  }
}

export interface CurrentUser {
  id: number
  display_name: string
  roles: string[]
  permissions: string[]
  /**
   * Recorridos guiados por clave (`bienvenida`). `pending` sólo es verdadero
   * para cuentas nuevas que todavía no lo terminaron ni omitieron. `null` si
   * el servidor aún no tiene la migración.
   */
  onboarding?: Record<string, { pending: boolean; version: number }> | null
}

export interface AuthContext {
  authenticated: boolean
  credential_change_required?: boolean
  user: CurrentUser | null
}

/**
 * Un par de fechas sin apellido.
 *
 * Lo usan los procesos de un elemento, donde `start` y `end` son las fechas
 * **reales** del trabajo. No sirve para la OT: ahí las mismas dos claves
 * significan otra cosa, y confundirlas es el origen de que el sistema tenga
 * seis columnas distintas capaces de afirmar que una OT «empezó».
 */
export interface OrderDates {
  start: string | null
  end: string | null
}

/**
 * Fechas de la OT, que son transcripción del documento que la originó: ni el
 * inicio real de fabricación ni un plan interno.
 */
export interface OrderDocumentDates extends OrderDates {
  /** @deprecated Sin apellido; dice «inicio» sin decir de qué. Usa `doc_start`. */
  start: string | null
  /** @deprecated Sin apellido. Usa `doc_commitment`. */
  end: string | null
  /** Fecha de inicio declarada en el documento de origen. */
  doc_start: string | null
  /** Fecha de término comprometida en el documento de origen. */
  doc_commitment: string | null
}

export interface PageMeta {
  page: number
  page_size: number
  total: number
  total_pages: number
}
