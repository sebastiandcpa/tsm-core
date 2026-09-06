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
import { OrderFormPage } from '../../features/orders/OrderFormPage'
import { useCan } from '../../shared/session'

function RequirePermission({ permission, children }: { permission: string; children: ReactNode }) {
  return useCan(permission) ? children : <Navigate to="/profile" replace />
}

export function AppRoutes() {
  return <Routes>
    <Route path="/" element={<Navigate to="/dashboard" replace />} />
    <Route path="/dashboard" element={<RequirePermission permission="ot.view"><DashboardPage /></RequirePermission>} />

    {/* One catalog, one per-OT workspace. */}
    <Route path="/orders" element={<RequirePermission permission="ot.view"><OrdersPage /></RequirePermission>} />
    <Route path="/orders/new" element={<RequirePermission permission="ot.create"><OrderFormPage mode="create" /></RequirePermission>} />
    <Route path="/orders/:orderId/edit" element={<RequirePermission permission="ot.edit"><OrderFormPage mode="edit" /></RequirePermission>} />
    <Route path="/orders/:orderId" element={<RequirePermission permission="ot.view"><OrderWorkspacePage /></RequirePermission>} />

    <Route path="/production" element={<RequirePermission permission="production.view"><ProductionPage /></RequirePermission>} />
    <Route path="/production/tracking" element={<RequirePermission permission="production.view"><Navigate to="/production" replace /></RequirePermission>} />
    <Route path="/production/orders/:orderId" element={<RequirePermission permission="production.view"><OrderDomainPage domain="production" /></RequirePermission>} />
    <Route path="/production-personnel" element={<RequirePermission permission="users.manage"><ProductionPersonnelPage /></RequirePermission>} />

    <Route path="/warehouse" element={<RequirePermission permission="warehouse.view"><WarehousePage /></RequirePermission>} />
    <Route path="/warehouse/orders/:orderId" element={<RequirePermission permission="warehouse.view"><OrderDomainPage domain="warehouse" /></RequirePermission>} />
    <Route path="/reports" element={<RequirePermission permission="reports.view"><ReportsPage /></RequirePermission>} />
    <Route path="/profile" element={<ProfilePage />} />
    <Route path="/settings" element={<RequirePermission permission="users.manage"><SettingsPage /></RequirePermission>} />
    <Route path="*" element={<NotFoundPage />} />
  </Routes>
}
