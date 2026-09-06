/**
 * Reports public boundary.
 *
 * The operational photographic-report dialog is shared by the OT consultation
 * workspace and reports surfaces. Consumers import from this boundary, never
 * from a file inside `features/reports/`.
 * See docs/architecture/FRONTEND_STRUCTURE_MIGRATION.md §6.
 */
export { PhotoReportDialog, type PhotoReportTarget } from './components/PhotoReportDialog'
