import { Navigate, Route, Routes } from 'react-router-dom'
import { OrderSummaryPage } from '../../features/orders/OrderSummaryPage'
import { OrdersPage } from '../../features/orders/OrdersPage'
import { NotFoundPage } from './NotFoundPage'
import { ProductionExecutionPage } from '../../features/production/ProductionExecutionPage'
import { ProductionTrackingPage } from '../../features/production/ProductionTrackingPage'
import { ProductionOrderPage } from '../../features/production/ProductionOrderPage'
import { DashboardPage } from '../../features/dashboard/DashboardPage'
import { WarehousePage } from '../../features/warehouse/WarehousePage'
import { ReportsPage } from '../../features/reports/ReportsPage'
import { ProfilePage } from '../../features/profile/ProfilePage'
import { SettingsPage } from '../../features/users/SettingsPage'

export function AppRoutes() {
  return <Routes>
    <Route path="/" element={<Navigate to="/dashboard" replace />} />
    <Route path="/dashboard" element={<DashboardPage />} />
    <Route path="/orders" element={<OrdersPage />} />
    <Route path="/orders/:orderId" element={<OrderSummaryPage />} />
    <Route path="/production" element={<ProductionExecutionPage />} />
    <Route path="/production/tracking" element={<ProductionTrackingPage />} />
    <Route path="/production/orders/:orderId" element={<ProductionOrderPage />} />
    <Route path="/warehouse" element={<WarehousePage />} />
    <Route path="/reports" element={<ReportsPage />} />
    <Route path="/profile" element={<ProfilePage />} />
    <Route path="/settings" element={<SettingsPage />} />
    <Route path="*" element={<NotFoundPage />} />
  </Routes>
}
