/**
 * Reports public boundary.
 *
 * The only sanctioned cross-feature edge in the frontend is
 * `production → reports`: ProductionOrderPage opens the photographic report
 * dialog. Consumers outside this feature must import from here, never from a
 * file inside `features/reports/`.
 * See docs/architecture/FRONTEND_STRUCTURE_MIGRATION.md §6.
 */
export { PhotoReportDialog, type PhotoReportTarget } from './components/PhotoReportDialog'
