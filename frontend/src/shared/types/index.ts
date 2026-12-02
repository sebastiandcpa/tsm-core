
export interface ApiErrorBody {
  error: {
    code: string
    message: string
    remaining_attempts?: number
    retry_after_seconds?: number
  }
}

export interface CurrentUser {
  id: number
  display_name: string
  roles: string[]
  permissions: string[]
  onboarding?: Record<string, { pending: boolean; version: number }> | null
}

export interface AuthContext {
  authenticated: boolean
  credential_change_required?: boolean
  /** La contraseña fue correcta; falta el código del segundo factor. */
  mfa_required?: boolean
  /** Administrador sin segundo factor con MFA_REQUIRED_FOR_ADMINS activo. */
  mfa_enrollment_required?: boolean
  user: CurrentUser | null
}

export interface OrderDates {
  start: string | null
  end: string | null
}

export interface OrderDocumentDates extends OrderDates {
  start: string | null
  end: string | null
  doc_start: string | null
  doc_commitment: string | null
}

export interface PageMeta {
  page: number
  page_size: number
  total: number
  total_pages: number
}
