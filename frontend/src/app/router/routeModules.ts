/**
 * Código de cada pantalla del MES, en un solo lugar: lo usan las rutas (lazy) y el menú, que lo descarga al pasar el
 * mouse o el dedo por un módulo. Así, al hacer clic, la pantalla ya está en el navegador y solo falta pedir sus datos.
 * Cada import se hace una sola vez (el navegador y Vite lo recuerdan).
 */
export const loadDashboard = () => import('../../features/dashboard/DashboardPage')
export const loadOrders = () => import('../../features/orders/OrdersPage')
export const loadOrderWorkspace = () => import('../../features/orders/OrderWorkspacePage')
export const loadProduction = () => import('../../features/production/ProductionPage')
export const loadPlanning = () => import('../../features/planning/PlanningPage')
export const loadLabor = () => import('../../features/labor/LaborPage')
export const loadLaborHistory = () => import('../../features/labor/LaborHistoryPage')
export const loadPhotoInbox = () => import('../../features/labor/PhotoInboxPage')
export const loadReports = () => import('../../features/reports/ReportsPage')
export const loadWarehouse = () => import('../../features/warehouse/WarehousePage')
export const loadRequirements = () => import('../../features/requirements/RequirementsPage')
export const loadAttendance = () => import('../../features/attendance/AttendancePage')
export const loadHoursComparison = () => import('../../features/hours-comparison/HoursComparisonPage')
export const loadProductionPersonnel = () => import('../../features/production-personnel/ProductionPersonnelPage')
export const loadSettings = () => import('../../features/users/SettingsPage')
export const loadProfile = () => import('../../features/profile/ProfilePage')

const BY_PATH: Array<[string, () => Promise<unknown>]> = [
  ['/dashboard', loadDashboard],
  ['/orders/', loadOrderWorkspace],
  ['/orders', loadOrders],
  ['/production-personnel', loadProductionPersonnel],
  ['/production', loadProduction],
  ['/planning', loadPlanning],
  ['/labor/history', loadLaborHistory],
  ['/labor/photos', loadPhotoInbox],
  ['/labor', loadLabor],
  ['/reports', loadReports],
  ['/warehouse', loadWarehouse],
  ['/requirements', loadRequirements],
  ['/attendance', loadAttendance],
  ['/hours-comparison', loadHoursComparison],
  ['/settings', loadSettings],
  ['/profile', loadProfile],
]

/** Descarga el código de la pantalla de esa dirección, si se conoce; los errores se ignoran (el clic lo reintenta). */
export function preloadRoute(pathname: string) {
  const match = BY_PATH.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`) || (prefix.endsWith('/') && pathname.startsWith(prefix)))
  match?.[1]().catch(() => undefined)
}
