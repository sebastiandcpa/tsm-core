import { Navigate, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { OrdersPage } from '../../features/orders/OrdersPage'
import { OrderWorkspacePage } from '../../features/orders/OrderWorkspacePage'
import { NotFoundPage } from './NotFoundPage'
import { ProductionPage } from '../../features/production/ProductionPage'
import { DashboardPage } from '../../features/dashboard/DashboardPage'
import { WarehousePage } from '../../features/warehouse/WarehousePage'
import { ReportsPage } from '../../features/reports/ReportsPage'
import { ProfilePage } from '../../features/profile/ProfilePage'
import { SettingsPage } from '../../features/users/SettingsPage'
import { OrderDomainPage } from '../../features/orders/OrderDomainPage'
import { ProductionPersonnelPage } from '../../features/production-personnel/ProductionPersonnelPage'
import { RequirementsPage } from '../../features/requirements/RequirementsPage'
import { PlanningPage } from '../../features/planning/PlanningPage'
import { RequirementFormPage } from '../../features/requirements/RequirementFormPage'
import { RequirementDetailPage } from '../../features/requirements/RequirementDetailPage'
import { OrderFormPage } from '../../features/orders/OrderFormPage'
import { AttendancePage } from '../../features/attendance/AttendancePage'
import { ATTENDANCE_VIEW_PERMISSION } from '../../features/attendance/types'
import { LaborPage } from '../../features/labor/LaborPage'
import { PhotoInboxPage } from '../../features/labor/PhotoInboxPage'
import { ProductionWorkDemo } from '../../features/production/ProductionWorkDemo'
import { LABOR_VIEW_PERMISSION } from '../../features/labor/api'
import { HoursComparisonPage } from '../../features/hours-comparison/HoursComparisonPage'
import { HOURS_COMPARISON_PERMISSION } from '../../features/hours-comparison/api'
import { useCan, useSession } from '../../shared/session'
import { NAV_ITEMS, canAccessModule } from '../layouts/AppSidebar'
import { PhotoReportStudioPage } from '../../features/reports'

function RequirePermission({ permission, also = [], children }: { permission: string; also?: string[]; children: ReactNode }) {
  const allowed = useCan(permission)
  const user = useSession()
  return allowed && also.every((key) => user?.permissions.includes(key)) ? children : <Navigate to="/profile" replace />
}

/**
 * Destino de la raíz. Es el Dashboard para casi todo el mundo, pero Producción
 * Planta no tiene acceso al Dashboard: enviarlo allí lo rebotaba a su perfil.
 * Se resuelve al primer módulo que el usuario realmente tiene, igual que el
 * logo de la barra.
 */
function HomeRedirect() {
  const user = useSession()
  const home = NAV_ITEMS.find((item) => canAccessModule(user, item))
  return <Navigate to={home ? home.to : '/profile'} replace />
}

export function AppRoutes() {
  return <Routes>
    <Route path="/" element={<HomeRedirect />} />
    <Route path="/dashboard" element={<RequirePermission permission="dashboard.view"><DashboardPage /></RequirePermission>} />

    {/* One catalog, one per-OT workspace. `:orderId` es el NÚMERO de OT
        (AAAA-NNNN), no la clave interna: es el identificador que la planta
        reconoce. Un enlace antiguo por id se resuelve igual y se reemplaza
        por su forma canónica — ver features/orders/orderRef.ts. */}
    <Route path="/orders" element={<RequirePermission permission="ot.view"><OrdersPage /></RequirePermission>} />
    <Route path="/orders/new" element={<RequirePermission permission="ot.create"><OrderFormPage mode="create" /></RequirePermission>} />
    <Route path="/orders/:orderId/edit" element={<RequirePermission permission="ot.edit"><OrderFormPage mode="edit" /></RequirePermission>} />
    <Route path="/orders/:orderId" element={<RequirePermission permission="ot.view"><OrderWorkspacePage /></RequirePermission>} />
    <Route path="/orders/:orderId/reporte-fotografico" element={<RequirePermission permission="reports.generate"><PhotoReportStudioPage /></RequirePermission>} />

    <Route path="/production" element={<RequirePermission permission="production.tracking.view"><ProductionPage /></RequirePermission>} />
    <Route path="/production/tracking" element={<RequirePermission permission="production.tracking.view"><Navigate to="/production" replace /></RequirePermission>} />
    <Route path="/production/orders/:orderId" element={<RequirePermission permission="production.order.view"><OrderDomainPage domain="production" /></RequirePermission>} />
    <Route path="/production/local-demo" element={<RequirePermission permission="production.view"><ProductionWorkDemo /></RequirePermission>} />
    <Route path="/production-personnel" element={<RequirePermission permission="users.manage"><ProductionPersonnelPage /></RequirePermission>} />
    {/* Control de asistencia: módulo independiente del MES (sin OT ni procesos). */}
    <Route path="/attendance" element={<RequirePermission permission={ATTENDANCE_VIEW_PERMISSION}><AttendancePage /></RequirePermission>} />
    <Route path="/labor" element={<RequirePermission permission={LABOR_VIEW_PERMISSION}><LaborPage /></RequirePermission>} />
    <Route path="/labor/photos" element={<RequirePermission permission={LABOR_VIEW_PERMISSION} also={['photos.view']}><PhotoInboxPage /></RequirePermission>} />
    {/* Marcador frente a tareo por OT: sólo lee los dos módulos, no los une. */}
    <Route path="/hours-comparison" element={<RequirePermission permission={HOURS_COMPARISON_PERMISSION}><HoursComparisonPage /></RequirePermission>} />
    <Route path="/planning" element={<RequirePermission permission="planning.view"><PlanningPage /></RequirePermission>} />

    {/* Un solo módulo para Compra y Servicio: el tipo es un filtro, no una ruta. */}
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
  </Routes>
}
