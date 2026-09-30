/**
 * Reports public boundary.
 *
 * The photographic-report studio is opened from the OT workspace and from the
 * reports surface. Consumers import from this boundary, never
 * from a file inside `features/reports/`.
 * See docs/architecture/FRONTEND_STRUCTURE_MIGRATION.md §6.
 */
export { PhotoReportStudio, PhotoReportStudioPage } from './PhotoReportStudio'
export type { PhotoReportTarget } from './usePhotoReportDraft'
