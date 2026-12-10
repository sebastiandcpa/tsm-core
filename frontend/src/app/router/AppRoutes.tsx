import { Navigate, Route, Routes } from 'react-router-dom'
import { lazy, Suspense, type ReactNode } from 'react'
import { NotFoundPage } from './NotFoundPage'
import { ATTENDANCE_VIEW_PERMISSION } from '../../features/attendance/types'
import { LABOR_VIEW_PERMISSION } from '../../features/labor/api'
import { HOURS_COMPARISON_PERMISSION } from '../../features/hours-comparison/api'
import { useCan, useSession } from '../../shared/session'
import { ALL_MODULES, canAccessModule } from '../layouts/AppSidebar'

import { LoadingState } from '../../shared/ui/PageState'

const OrdersPage = lazy(() => import('../../features/orders/OrdersPage').then((module) => ({ default: module.OrdersPage })))
const OrderWorkspacePage = lazy(() => import('../../features/orders/OrderWorkspacePage').then((module) => ({ default: module.OrderWorkspacePage })))
const ProductionPage = lazy(() => import('../../features/production/ProductionPage').then((module) => ({ default: module.ProductionPage })))
const GeneralProductionReportsPage = lazy(() => import('../../features/reports/GeneralProductionReportsPage').then((module) => ({ default: module.GeneralProductionReportsPage })))
const DashboardPage = lazy(() => import('../../features/dashboard/DashboardPage').then((module) => ({ default: module.DashboardPage })))
const WarehousePage = lazy(() => import('../../features/warehouse/WarehousePage').then((module) => ({ default: module.WarehousePage })))
const ReportsPage = lazy(() => import('../../features/reports/ReportsPage').then((module) => ({ default: module.ReportsPage })))
const ProfilePage = lazy(() => import('../../features/profile/ProfilePage').then((module) => ({ default: module.ProfilePage })))
const SettingsPage = lazy(() => import('../../features/users/SettingsPage').then((module) => ({ default: module.SettingsPage })))
const OrderDomainPage = lazy(() => import('../../features/orders/OrderDomainPage').then((module) => ({ default: module.OrderDomainPage })))
const ProductionPersonnelPage = lazy(() => import('../../features/production-personnel/ProductionPersonnelPage').then((module) => ({ default: module.ProductionPersonnelPage })))
const RequirementsPage = lazy(() => import('../../features/requirements/RequirementsPage').then((module) => ({ default: module.RequirementsPage })))
const PlanningPage = lazy(() => import('../../features/planning/PlanningPage').then((module) => ({ default: module.PlanningPage })))
const RequirementFormPage = lazy(() => import('../../features/requirements/RequirementFormPage').then((module) => ({ default: module.RequirementFormPage })))
const RequirementDetailPage = lazy(() => import('../../features/requirements/RequirementDetailPage').then((module) => ({ default: module.RequirementDetailPage })))
const OrderFormPage = lazy(() => import('../../features/orders/OrderFormPage').then((module) => ({ default: module.OrderFormPage })))
const AttendancePage = lazy(() => import('../../features/attendance/AttendancePage').then((module) => ({ default: module.AttendancePage })))
const LaborPage = lazy(() => import('../../features/labor/LaborPage').then((module) => ({ default: module.LaborPage })))
const LaborHistoryPage = lazy(() => import('../../features/labor/LaborHistoryPage').then((module) => ({ default: module.LaborHistoryPage })))
const PhotoInboxPage = lazy(() => import('../../features/labor/PhotoInboxPage').then((module) => ({ default: module.PhotoInboxPage })))
const ProductionWorkDemo = lazy(() => import('../../features/production/ProductionWorkDemo').then((module) => ({ default: module.ProductionWorkDemo })))
const HoursComparisonPage = lazy(() => import('../../features/hours-comparison/HoursComparisonPage').then((module) => ({ default: module.HoursComparisonPage })))
const PhotoReportStudioPage = lazy(() => import('../../features/reports/PhotoReportStudio').then((module) => ({ default: module.PhotoReportStudioPage })))
const OrderReportsPage = lazy(() => import('../../features/reports/OrderReportsPage').then((module) => ({ default: module.OrderReportsPage })))
const WrittenReportPage = lazy(() => import('../../features/reports/OrderReportsPage').then((module) => ({ default: module.WrittenReportPage })))
const ControlReportPage = lazy(() => import('../../features/reports/OrderReportsPage').then((module) => ({ default: module.ControlReportPage })))

function RequirePermission({ permission, also = [], children }: { permission: string; also?: string[]; children: ReactNode }) {
  const allowed = useCan(permission)
  const user = useSession()
  return allowed && also.every((key) => user?.permissions.includes(key)) ? children : <Navigate to="/profile" replace />
}

function HomeRedirect() {
  const user = useSession()
  const home = ALL_MODULES.find((item) => canAccessModule(user, item))
  return <Navigate to={home ? home.to : '/profile'} replace />
}

export function AppRoutes() {
  return <Suspense fallback={<LoadingState label="Abriendo módulo" />}><Routes>
    <Route path="/" element={<HomeRedirect />} />
    <Route path="/dashboard" element={<RequirePermission permission="dashboard.view"><DashboardPage /></RequirePermission>} />

    {


}
    <Route path="/orders" element={<RequirePermission permission="ot.view"><OrdersPage /></RequirePermission>} />
    <Route path="/orders/new" element={<RequirePermission permission="ot.create"><OrderFormPage mode="create" /></RequirePermission>} />
    <Route path="/orders/:orderId/edit" element={<RequirePermission permission="ot.edit"><OrderFormPage mode="edit" /></RequirePermission>} />
    <Route path="/orders/:orderId" element={<RequirePermission permission="ot.view"><OrderWorkspacePage /></RequirePermission>} />
    <Route path="/orders/:orderId/reporte-fotografico" element={<RequirePermission permission="reports.generate"><PhotoReportStudioPage /></RequirePermission>} />
    <Route path="/orders/:orderId/informes" element={<RequirePermission permission="reports.generate"><OrderReportsPage /></RequirePermission>} />
    <Route path="/orders/:orderId/informes/avance-fotografico" element={<RequirePermission permission="reports.generate"><WrittenReportPage kind="progress" /></RequirePermission>} />
    <Route path="/orders/:orderId/informes/produccion" element={<RequirePermission permission="reports.generate"><WrittenReportPage kind="production" /></RequirePermission>} />
    <Route path="/orders/:orderId/informes/control/semanal" element={<RequirePermission permission="reports.generate"><ControlReportPage kind="weekly" /></RequirePermission>} />
    <Route path="/orders/:orderId/informes/control/evidencia" element={<RequirePermission permission="reports.generate"><ControlReportPage kind="evidence" /></RequirePermission>} />
    <Route path="/orders/:orderId/informes/control/fabricacion" element={<RequirePermission permission="reports.generate"><ControlReportPage kind="manufacturing" /></RequirePermission>} />
    <Route path="/orders/:orderId/informes/control/logistica" element={<RequirePermission permission="reports.generate"><ControlReportPage kind="logistics" /></RequirePermission>} />

    <Route path="/production" element={<RequirePermission permission="production.tracking.view"><ProductionPage /></RequirePermission>} />
    <Route path="/production/informes-generales" element={<RequirePermission permission="reports.generate"><GeneralProductionReportsPage /></RequirePermission>} />
    <Route path="/production/tracking" element={<RequirePermission permission="production.tracking.view"><Navigate to="/production" replace /></RequirePermission>} />
    <Route path="/production/orders/:orderId" element={<RequirePermission permission="production.order.view"><OrderDomainPage domain="production" /></RequirePermission>} />
    <Route path="/production/local-demo" element={<RequirePermission permission="production.view"><ProductionWorkDemo /></RequirePermission>} />
    <Route path="/production-personnel" element={<RequirePermission permission="users.manage"><ProductionPersonnelPage /></RequirePermission>} />
    { }
    <Route path="/attendance" element={<RequirePermission permission={ATTENDANCE_VIEW_PERMISSION}><AttendancePage /></RequirePermission>} />
    <Route path="/labor" element={<RequirePermission permission={LABOR_VIEW_PERMISSION}><LaborPage /></RequirePermission>} />
    <Route path="/labor/history" element={<RequirePermission permission={LABOR_VIEW_PERMISSION} also={['production.labor_cost.view']}><LaborHistoryPage /></RequirePermission>} />
    <Route path="/labor/photos" element={<RequirePermission permission={LABOR_VIEW_PERMISSION} also={['photos.view']}><PhotoInboxPage /></RequirePermission>} />
    { }
    <Route path="/hours-comparison" element={<RequirePermission permission={HOURS_COMPARISON_PERMISSION}><HoursComparisonPage /></RequirePermission>} />
    <Route path="/planning" element={<RequirePermission permission="planning.view"><PlanningPage /></RequirePermission>} />

    { }
    <Route path="/requirements" element={<RequirePermission permission="requirements.view"><RequirementsPage /></RequirePermission>} />
    <Route path="/requirements/new" element={<RequirePermission permission="requirements.create"><RequirementFormPage mode="create" /></RequirePermission>} />
    <Route path="/requirements/:requirementId/edit" element={<RequirePermission permission="requirements.edit"><RequirementFormPage mode="edit" /></RequirePermission>} />
    <Route path="/requirements/:requirementId" element={<RequirePermission permission="requirements.view"><RequirementDetailPage /></RequirePermission>} />

    <Route path="/warehouse" element={<RequirePermission permission="warehouse.view"><WarehousePage /></RequirePermission>} />
    <Route path="/warehouse/orders/:orderId" element={<RequirePermission permission="warehouse.view"><OrderDomainPage domain="warehouse" /></RequirePermission>} />
    <Route path="/reports" element={<RequirePermission permission="reports.view"><ReportsPage /></RequirePermission>} />
    <Route path="/profile" element={<ProfilePage />} />
    <Route path="/settings" element={<RequirePermission permission="users.manage"><SettingsPage /></RequirePermission>} />
    <Route path="*" element={<NotFoundPage />} />
  </Routes></Suspense>
}
