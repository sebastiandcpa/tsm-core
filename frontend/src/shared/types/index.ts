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
  }
}

export interface CurrentUser {
  id: number
  display_name: string
  roles: string[]
  permissions: string[]
}

export interface AuthContext {
  authenticated: boolean
  credential_change_required?: boolean
  user: CurrentUser | null
}

export interface OrderDates {
  start: string | null
  end: string | null
}

export interface PageMeta {
  page: number
  page_size: number
  total: number
  total_pages: number
}
