import { Navigate, Route, Routes } from 'react-router-dom'
import { OrderSummaryPage } from '../../features/orders/OrderSummaryPage'
import { OrdersPage } from '../../features/orders/OrdersPage'
import { NotFoundPage } from './NotFoundPage'
import { ProductionExecutionPage } from '../../features/production/ProductionExecutionPage'
import { ProductionTrackingPage } from '../../features/production/ProductionTrackingPage'
import { ProductionOrderPage } from '../../features/production/ProductionOrderPage'
import { DashboardPage } from '../../pages/DashboardPage'
import { WarehousePage } from '../../features/warehouse/WarehousePage'
import { ReportsPage } from '../../features/reports/ReportsPage'
import { ProfilePage } from '../../pages/ProfilePage'
import { SettingsPage } from '../../pages/SettingsPage'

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
