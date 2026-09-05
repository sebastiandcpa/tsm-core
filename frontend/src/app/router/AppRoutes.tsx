import { Navigate, Route, Routes } from 'react-router-dom'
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

export function AppRoutes() {
  return <Routes>
    <Route path="/" element={<Navigate to="/dashboard" replace />} />
    <Route path="/dashboard" element={<DashboardPage />} />

    {/* One catalog, one per-OT workspace. */}
    <Route path="/orders" element={<OrdersPage />} />
    <Route path="/orders/:orderId" element={<OrderWorkspacePage />} />

    <Route path="/production" element={<ProductionPage />} />
    <Route path="/production/tracking" element={<Navigate to="/production" replace />} />
    <Route path="/production/orders/:orderId" element={<OrderDomainPage domain="production" />} />

    <Route path="/warehouse" element={<WarehousePage />} />
    <Route path="/warehouse/orders/:orderId" element={<OrderDomainPage domain="warehouse" />} />
    <Route path="/reports" element={<ReportsPage />} />
    <Route path="/profile" element={<ProfilePage />} />
    <Route path="/settings" element={<SettingsPage />} />
    <Route path="*" element={<NotFoundPage />} />
  </Routes>
}
